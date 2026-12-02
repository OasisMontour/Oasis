-- Caravan: a map game mode for class games. Players walk a desert map one tile at a time; each step costs
-- water. Standing on a well gets them a question from the game's set, and a right answer refills water. Relics
-- sit around the map: carry one back to your team's camp to score it. The team with the most relics wins.
--
-- Same rules as the other modes (20261203000000_games.sql):
-- - The server owns positions, water, relics and scores. Clients send the steps they took; this file checks
--   every step (on the map, not a rock or water, enough water, not faster than a person can walk).
-- - A question's answer key never reaches a student before they answer it.
-- - No Realtime: screens poll caravan_sync / caravan_host_state about once a second, like the other modes.
--
-- The map is fixed (caravan_map below). Tiles: '.' sand, ':' dune (both walkable), '#' rock, '~' water and
-- 'P' palm (all blocked), 'W' well, 'R' relic spot, '1'-'4' team camps (the 3x3 around a camp is that team's).

-- ---------------------------------------------------------------- games: new mode and status

alter table public.games drop constraint games_mode_check;
alter table public.games add constraint games_mode_check check (mode in ('race', 'teams', 'coins', 'caravan'));
alter table public.games drop constraint games_status_check;
-- 'play': a caravan game in progress (it has no question-by-question flow).
alter table public.games add constraint games_status_check check (status in ('lobby', 'question', 'reveal', 'play', 'done'));
alter table public.games drop constraint games_check;
alter table public.games add constraint games_teams_need_count check ((mode in ('teams', 'caravan')) = (team_count is not null));
alter table public.games add column play_ends_at timestamptz;
alter table public.games add column paused_at timestamptz;

-- ---------------------------------------------------------------- tables

create table public.caravan_players (
  game_id uuid not null,
  student_id uuid not null,
  x int not null,
  y int not null,
  water int not null,
  carrying boolean not null default false,
  relics int not null default 0,
  -- Walking speed limit: a token bucket refilled on the server clock.
  tokens numeric not null default 6,
  tokens_at timestamptz not null default clock_timestamp(),
  -- The well a player last drew from (y * width + x). They must visit a different well for the next question.
  last_well int,
  -- Each player goes through the set from a random starting point, so neighbours get different questions.
  q_offset int not null,
  q_next int not null default 0,
  pending_q int,
  pending_at timestamptz,
  primary key (game_id, student_id),
  foreign key (game_id, student_id) references public.game_players(game_id, student_id) on delete cascade
);

create table public.caravan_relics (
  game_id uuid not null references public.games(id) on delete cascade,
  spot int not null, -- y * width + x
  ready_at timestamptz not null, -- taken relics come back here after a short wait
  primary key (game_id, spot)
);

create table public.caravan_answers (
  game_id uuid not null,
  student_id uuid not null,
  q_index int not null,
  correct boolean not null,
  answered_at timestamptz not null default now(),
  foreign key (game_id, student_id) references public.game_players(game_id, student_id) on delete cascade
);
create index caravan_answers_game on public.caravan_answers (game_id, q_index);

alter table public.caravan_players enable row level security;
alter table public.caravan_relics enable row level security;
alter table public.caravan_answers enable row level security;
revoke all on public.caravan_players, public.caravan_relics, public.caravan_answers from public, anon, authenticated;

-- ---------------------------------------------------------------- map and rules

create function public.caravan_map() returns text[]
language sql immutable set search_path = public as $$
  select array[
    '................................',
    '.1....:....#.......#.....:....2.',
    '.......R..##...W...##..R........',
    '..W.......#.........#.......W...',
    '....##.........:.........##.....',
    '....#....:...R....R...:...#.....',
    '.R.......#............#......R..',
    '......W.....P~~~~~~P.....W......',
    '..:........~~~~~~~~~~...........',
    '.....R.....~~~~~~~~~~.....R..:..',
    '..:........~~~~~~~~~~...........',
    '......W.....P~~~~~~P.....W......',
    '.R.......#............#......R..',
    '....#....:...R....R...:...#.....',
    '....##.........:.........##.....',
    '..W.......#.........#.......W...',
    '.......R..##...W...##..R........',
    '.3....:....#.......#.....:....4.',
    '................................'
  ];
$$;

-- Rules, in one place so the tests and the client (src/lib/caravan.ts) can match them.
create function public.caravan_rule(k text) returns int
language sql immutable set search_path = public as $$
  select case k
    when 'width' then 32 when 'height' then 19
    when 'start_water' then 15 when 'max_water' then 40 when 'well_water' then 5
    when 'steps_per_s' then 5 when 'max_burst' then 10 -- the client walks at 4 steps a second
    when 'relic_respawn_s' then 20
  end;
$$;

-- '' outside the map.
create function public.caravan_tile(x int, y int) returns text
language sql immutable set search_path = public as $$
  select case when x between 0 and 31 and y between 0 and 18 then substr((public.caravan_map())[y + 1], x + 1, 1) else '' end;
$$;

create function public.caravan_walkable(x int, y int) returns boolean
language sql immutable set search_path = public as $$
  select public.caravan_tile(x, y) not in ('', '#', '~', 'P');
$$;

create function public.caravan_camp(team int) returns int[]
language sql immutable set search_path = public as $$
  select array[x, y] from generate_series(0, 18) y, generate_series(0, 31) x
  where public.caravan_tile(x, y) = team::text;
$$;

create function public.caravan_in_camp(team int, x int, y int) returns boolean
language sql immutable set search_path = public as $$
  select team is not null and abs(x - c[1]) <= 1 and abs(y - c[2]) <= 1 from (select public.caravan_camp(team) c) s;
$$;

-- Milliseconds left in a caravan game (frozen while paused).
create function public.caravan_ms_left(g games) returns int
language sql stable set search_path = public as $$
  select case when g.play_ends_at is null then 0
    else greatest(0, floor(extract(epoch from (g.play_ends_at - coalesce(g.paused_at, clock_timestamp()))) * 1000))::int end;
$$;

create function public.caravan_status(g games) returns text
language sql stable set search_path = public as $$
  select case when not public.game_is_open(g) then 'done'
              when g.status = 'play' and public.caravan_ms_left(g) <= 0 then 'done'
              else g.status end;
$$;

-- The caller's row, made on first use (players can join after the game starts). Locked for update.
create function public.caravan_me(g games) returns caravan_players
language plpgsql set search_path = public as $$
declare
  me caravan_players;
  t int;
  c int[];
begin
  select * into me from caravan_players where game_id = g.id and student_id = auth.uid() for update;
  if me.game_id is not null then return me; end if;
  select team into t from game_players where game_id = g.id and student_id = auth.uid();
  if t is null then raise exception 'not in this game'; end if;
  c := public.caravan_camp(t);
  insert into caravan_players (game_id, student_id, x, y, water, q_offset)
  values (g.id, auth.uid(), c[1], c[2], public.caravan_rule('start_water'),
          floor(random() * jsonb_array_length(g.questions))::int)
  on conflict do nothing;
  select * into me from caravan_players where game_id = g.id and student_id = auth.uid() for update;
  return me;
end $$;

-- A question left unanswered past its time counts as wrong and is cleared.
create function public.caravan_expire(g games, me caravan_players) returns caravan_players
language plpgsql set search_path = public as $$
begin
  if me.pending_q is not null and clock_timestamp() > me.pending_at
       + make_interval(secs => (g.questions -> me.pending_q ->> 'time_limit_s')::int + 1) then
    insert into caravan_answers (game_id, student_id, q_index, correct) values (g.id, me.student_id, me.pending_q, false);
    update caravan_players set pending_q = null, pending_at = null
    where game_id = g.id and student_id = me.student_id returning * into me;
  end if;
  return me;
end $$;

-- What everyone on the map sees. Teams score the relics their players brought home.
create function public.caravan_shared(g games) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'status', public.caravan_status(g), 'paused', g.paused_at is not null, 'ms_left', public.caravan_ms_left(g),
    'title', g.title, 'team_count', g.team_count,
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', p.student_id, 'name', p.name, 'team', p.team,
                  'x', c.x, 'y', c.y, 'carrying', c.carrying, 'relics', c.relics) order by p.joined_at)
                from game_players p join caravan_players c on c.game_id = p.game_id and c.student_id = p.student_id
                where p.game_id = g.id), '[]'::jsonb),
    'relics', coalesce((select jsonb_agg(spot order by spot) from caravan_relics
                where game_id = g.id and ready_at <= clock_timestamp()), '[]'::jsonb),
    'teams', (select jsonb_agg(jsonb_build_object('team', t, 'members', coalesce(m.n, 0), 'score', coalesce(m.relics, 0))
                order by coalesce(m.relics, 0) desc, t)
              from generate_series(1, g.team_count) t
              left join (select p.team, count(*) n, sum(coalesce(c.relics, 0))::int relics
                         from game_players p left join caravan_players c on c.game_id = p.game_id and c.student_id = p.student_id
                         where p.game_id = g.id group by p.team) m on m.team = t)
  );
$$;

-- ---------------------------------------------------------------- replaced from 20261203000000_games.sql
-- create_game and join_game learn the caravan mode (2 to 4 teams, one per camp). Otherwise unchanged.

create or replace function public.create_game(p_set uuid, p_class uuid, p_mode text, p_teams int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s game_sets;
  qs jsonb;
  c text;
  gid uuid;
  tries int := 0;
begin
  if not public.owns_game_set(p_set) then raise exception 'not your question set'; end if;
  if public.is_teacher() then
    if p_class is null or not public.teaches_class(p_class) then raise exception 'that class is not one of yours'; end if;
  else
    p_class := null;
    if (select count(*) from games where host_id = auth.uid() and created_at > now() - interval '1 hour') >= 20 then
      raise exception 'that is a lot of games! Wait a bit before hosting another';
    end if;
  end if;
  if p_mode not in ('race', 'teams', 'coins', 'caravan') then raise exception 'unknown game mode'; end if;
  if p_mode = 'teams' and (p_teams is null or p_teams not between 2 and 6) then raise exception 'pick 2 to 6 teams'; end if;
  if p_mode = 'caravan' and (p_teams is null or p_teams not between 2 and 4) then raise exception 'pick 2 to 4 teams'; end if;
  select * into s from game_sets where id = p_set;
  select jsonb_agg(jsonb_build_object('prompt', prompt, 'choices', choices, 'correct_index', correct_index,
                                      'time_limit_s', time_limit_s) order by position)
    into qs from game_questions where set_id = p_set;
  if qs is null then raise exception 'add at least one question first'; end if;
  -- One open game per host: starting a new one ends the old one.
  update games set status = 'done', ended_at = now() where host_id = auth.uid() and status <> 'done';
  loop
    tries := tries + 1;
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    begin
      insert into games (set_id, host_id, class_id, code, mode, team_count, title, questions)
      values (p_set, auth.uid(), p_class, c, p_mode, case when p_mode in ('teams', 'caravan') then p_teams end, s.title, qs)
      returning id into gid;
      exit;
    exception when unique_violation then
      if tries >= 20 then raise exception 'could not make a game code, try again'; end if;
    end;
  end loop;
  return jsonb_build_object('id', gid, 'code', c);
end $$;

create or replace function public.join_game(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  g games;
  nm text;
  tm int;
begin
  if (select role from profiles where id = auth.uid()) is distinct from 'student' then raise exception 'students only'; end if;
  select * into g from games where code = btrim(p_code) and status <> 'done' order by created_at desc limit 1;
  if g.id is null or not public.game_is_open(g) then raise exception 'no game with that code'; end if;
  if g.host_id = auth.uid() then raise exception 'you are hosting this game, so you can''t play in it'; end if;
  if g.class_id is not null and not public.enrolled_in(g.class_id) then raise exception 'this game is for another class'; end if;
  if exists (select 1 from game_players where game_id = g.id and student_id = auth.uid()) then return g.id; end if;
  if (select count(*) from game_players where game_id = g.id) >= 200 then raise exception 'this game is full'; end if;
  select public.game_display_name(name) into nm from profiles where id = auth.uid();
  if g.mode in ('teams', 'caravan') then
    -- Smallest team first, so teams stay even as people join.
    select t into tm from generate_series(1, g.team_count) t
    order by (select count(*) from game_players p where p.game_id = g.id and p.team = t), t limit 1;
  end if;
  insert into game_players (game_id, student_id, name, team) values (g.id, auth.uid(), nm, tm);
  return g.id;
end $$;

-- The question-by-question controls don't apply to caravan games.
create or replace function public.game_advance(p_game uuid, p_from_status text default null, p_from_index int default null) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  if not public.owns_game(p_game) then raise exception 'not your game'; end if;
  select * into g from games where id = p_game for update;
  if not public.game_is_open(g) then raise exception 'this game has ended'; end if;
  if g.mode = 'caravan' then raise exception 'caravan games start with caravan_start'; end if;
  if (p_from_status is not null and p_from_status <> g.status) or (p_from_index is not null and p_from_index <> g.current_index) then
    return;
  end if;
  if g.status = 'question' then
    update games set status = 'reveal' where id = g.id;
  elsif g.current_index + 1 >= jsonb_array_length(g.questions) then
    update games set status = 'done', ended_at = now() where id = g.id;
  else
    update games set status = 'question', current_index = g.current_index + 1, question_started_at = clock_timestamp()
    where id = g.id;
  end if;
end $$;

-- ---------------------------------------------------------------- host

create function public.caravan_start(p_game uuid, p_minutes int) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  if not public.owns_game(p_game) then raise exception 'not your game'; end if;
  select * into g from games where id = p_game for update;
  if g.mode <> 'caravan' then raise exception 'not a caravan game'; end if;
  if not public.game_is_open(g) or g.status <> 'lobby' then raise exception 'this game has already started'; end if;
  if p_minutes is null or p_minutes not between 2 and 30 then raise exception 'pick 2 to 30 minutes'; end if;
  update games set status = 'play', play_ends_at = clock_timestamp() + make_interval(mins => p_minutes) where id = g.id;
  -- Everyone in the lobby starts at their camp (later joiners get their row on first sync).
  insert into caravan_players (game_id, student_id, x, y, water, q_offset)
  select g.id, p.student_id, (public.caravan_camp(p.team))[1], (public.caravan_camp(p.team))[2], public.caravan_rule('start_water'),
         floor(random() * jsonb_array_length(g.questions))::int
  from game_players p where p.game_id = g.id;
  insert into caravan_relics (game_id, spot, ready_at)
  select g.id, y * 32 + x, clock_timestamp() from generate_series(0, 18) y, generate_series(0, 31) x
  where public.caravan_tile(x, y) = 'R';
end $$;

-- Pausing freezes the clock and everyone's movement; resuming adds the paused time back.
create function public.caravan_pause(p_game uuid, p_paused boolean) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  if not public.owns_game(p_game) then raise exception 'not your game'; end if;
  select * into g from games where id = p_game for update;
  if public.caravan_status(g) <> 'play' then raise exception 'this game is not running'; end if;
  if p_paused and g.paused_at is null then
    update games set paused_at = clock_timestamp() where id = g.id;
  elsif not p_paused and g.paused_at is not null then
    update games set play_ends_at = play_ends_at + (clock_timestamp() - paused_at), paused_at = null where id = g.id;
  end if;
end $$;

create function public.caravan_host_state(p_game uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g games;
  hard jsonb;
begin
  if not public.owns_game(p_game) then raise exception 'not your game'; end if;
  select * into g from games where id = p_game;
  if g.mode <> 'caravan' then raise exception 'not a caravan game'; end if;
  -- Time's up: close the game so its code is free again.
  if g.status = 'play' and public.caravan_status(g) = 'done' then
    update games set status = 'done', ended_at = coalesce(ended_at, now()) where id = g.id returning * into g;
  end if;
  -- The question the class finds hardest so far (once at least 3 answers are in).
  select jsonb_build_object('prompt', g.questions -> q_index ->> 'prompt', 'right', r, 'total', n) into hard
  from (select q_index, count(*) filter (where correct) r, count(*) n from caravan_answers where game_id = g.id group by q_index) a
  where n >= 3 order by r::numeric / n, n desc limit 1;
  return public.caravan_shared(g) || jsonb_build_object(
    'id', g.id, 'code', g.code, 'map', public.caravan_map(),
    'answers', (select jsonb_build_object('right', count(*) filter (where correct), 'total', count(*)) from caravan_answers where game_id = g.id),
    'hardest', hard
  );
end $$;

-- ---------------------------------------------------------------- players

-- Walk and/or ask for a question, then get the map's state back. Players call this about once a second.
-- p_path: the steps taken since the last call, as letters U D L R (up to 20). Steps that break the rules are
-- dropped from the first bad one on; the reply has the true position, so the client snaps back to it.
-- p_ask: ask for a question here (on a well they didn't just use, or anywhere when out of water).
-- p_map: include the map (first call only).
create function public.caravan_sync(p_game uuid, p_path text default '', p_ask boolean default false, p_map boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g games;
  me caravan_players;
  st text;
  i int;
  d text;
  nx int;
  ny int;
  now_ timestamptz := clock_timestamp();
  tile text;
  q jsonb;
  w int := public.caravan_rule('width');
begin
  if not exists (select 1 from game_players where game_id = p_game and student_id = auth.uid()) then raise exception 'not in this game'; end if;
  select * into g from games where id = p_game;
  if g.mode <> 'caravan' then raise exception 'not a caravan game'; end if;
  st := public.caravan_status(g);

  if st = 'play' then
    me := public.caravan_expire(g, public.caravan_me(g));

    if g.paused_at is null and coalesce(p_path, '') <> '' and me.pending_q is null then
      if length(p_path) > 20 or p_path !~ '^[UDLR]+$' then raise exception 'bad path'; end if;
      me.tokens := least(public.caravan_rule('max_burst'),
                         me.tokens + public.caravan_rule('steps_per_s') * extract(epoch from (now_ - me.tokens_at)));
      for i in 1 .. length(p_path) loop
        exit when me.tokens < 1 or me.water < 1;
        d := substr(p_path, i, 1);
        nx := me.x + case d when 'L' then -1 when 'R' then 1 else 0 end;
        ny := me.y + case d when 'U' then -1 when 'D' then 1 else 0 end;
        exit when not public.caravan_walkable(nx, ny);
        me.x := nx; me.y := ny; me.tokens := me.tokens - 1; me.water := me.water - 1;
        tile := public.caravan_tile(nx, ny);
        if not me.carrying and tile = 'R' then
          update caravan_relics set ready_at = now_ + make_interval(secs => public.caravan_rule('relic_respawn_s'))
          where game_id = g.id and spot = ny * w + nx and ready_at <= now_;
          me.carrying := found;
        elsif me.carrying and public.caravan_in_camp((select team from game_players where game_id = g.id and student_id = auth.uid()), nx, ny) then
          me.carrying := false;
          me.relics := me.relics + 1;
          update game_players set score = score + 1 where game_id = g.id and student_id = auth.uid();
        end if;
      end loop;
      update caravan_players set x = me.x, y = me.y, water = me.water, carrying = me.carrying, relics = me.relics,
        tokens = me.tokens, tokens_at = now_
      where game_id = g.id and student_id = auth.uid();
    end if;

    if p_ask and g.paused_at is null and me.pending_q is null then
      tile := public.caravan_tile(me.x, me.y);
      if (tile = 'W' and me.last_well is distinct from me.y * w + me.x) or me.water < 1 then
        update caravan_players set
          pending_q = (q_offset + q_next) % jsonb_array_length(g.questions), pending_at = now_, q_next = q_next + 1,
          last_well = case when tile = 'W' then me.y * w + me.x else last_well end
        where game_id = g.id and student_id = auth.uid() returning * into me;
      end if;
    end if;
  else
    select * into me from caravan_players where game_id = g.id and student_id = auth.uid();
  end if;

  q := case when me.pending_q is not null then g.questions -> me.pending_q end;
  return public.caravan_shared(g) || jsonb_build_object(
    'map', case when p_map then to_jsonb(public.caravan_map()) end,
    'me', jsonb_build_object(
      'id', auth.uid(),
      'team', (select team from game_players where game_id = g.id and student_id = auth.uid()),
      'x', me.x, 'y', me.y, 'water', me.water, 'carrying', me.carrying, 'relics', coalesce(me.relics, 0),
      'last_well', me.last_well,
      -- The question without its key.
      'question', case when q is not null then jsonb_build_object('prompt', q ->> 'prompt', 'choices', q -> 'choices',
        'time_limit_s', (q ->> 'time_limit_s')::int,
        'ms_left', greatest(0, floor(extract(epoch from (me.pending_at + make_interval(secs => (q ->> 'time_limit_s')::int) - now_)) * 1000))::int) end
    )
  );
end $$;

create function public.caravan_answer(p_game uuid, p_choice int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g games;
  me caravan_players;
  q jsonb;
  ok boolean;
begin
  if not exists (select 1 from game_players where game_id = p_game and student_id = auth.uid()) then raise exception 'not in this game'; end if;
  select * into g from games where id = p_game;
  if g.mode <> 'caravan' or public.caravan_status(g) <> 'play' then raise exception 'this game has ended'; end if;
  me := public.caravan_expire(g, public.caravan_me(g));
  if me.pending_q is null then raise exception 'time is up for that question'; end if;
  q := g.questions -> me.pending_q;
  if p_choice is null or p_choice < 0 or p_choice >= jsonb_array_length(q -> 'choices') then raise exception 'pick one of the choices'; end if;
  ok := p_choice = (q ->> 'correct_index')::int;
  insert into caravan_answers (game_id, student_id, q_index, correct) values (g.id, auth.uid(), me.pending_q, ok);
  update caravan_players set pending_q = null, pending_at = null,
    water = case when ok then least(public.caravan_rule('max_water'), water + public.caravan_rule('well_water')) else water end
  where game_id = g.id and student_id = auth.uid() returning * into me;
  return jsonb_build_object('correct', ok, 'correct_index', (q ->> 'correct_index')::int, 'water', me.water);
end $$;

-- ---------------------------------------------------------------- privileges

revoke all on function public.caravan_map(), public.caravan_rule(text), public.caravan_tile(int, int), public.caravan_walkable(int, int),
  public.caravan_camp(int), public.caravan_in_camp(int, int, int), public.caravan_ms_left(games), public.caravan_status(games),
  public.caravan_me(games), public.caravan_expire(games, caravan_players), public.caravan_shared(games),
  public.caravan_start(uuid, int), public.caravan_pause(uuid, boolean), public.caravan_host_state(uuid),
  public.caravan_sync(uuid, text, boolean, boolean), public.caravan_answer(uuid, int)
  from public, anon;
grant execute on function public.caravan_start(uuid, int), public.caravan_pause(uuid, boolean), public.caravan_host_state(uuid),
  public.caravan_sync(uuid, text, boolean, boolean), public.caravan_answer(uuid, int)
  to authenticated;
revoke all on function public.caravan_map(), public.caravan_rule(text), public.caravan_tile(int, int), public.caravan_walkable(int, int),
  public.caravan_camp(int), public.caravan_in_camp(int, int, int), public.caravan_ms_left(games), public.caravan_status(games),
  public.caravan_me(games), public.caravan_expire(games, caravan_players), public.caravan_shared(games)
  from authenticated;

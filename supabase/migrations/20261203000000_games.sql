-- Class games: teachers build question sets (from a lesson's multiple-choice questions, or by hand) and either
-- host a live game that students in one of their classes join with a 6-digit code, or open the set for solo
-- practice. Students can also write their own sets and host games: those are open to any signed-in student
-- with the code (a school decision, see docs/legal), and their text passes a basic word filter. Modes: race (fastest right answers score most), teams (team averages), coins (earn coins, buy
-- power-ups between questions).
--
-- Rules, same as the rest of Oasis:
-- - Everything goes through the functions below; tables have no direct client writes.
-- - Teacher-hosted games: only students enrolled in the game's class can join. Student-hosted games: any
--   signed-in student with the code. Hosts can't join their own game. Names on leaderboards are "First L.".
-- - Scoring and timing happen here, on the server clock. A question's answer key reaches students only
--   once the question is over (live) or after they lock in their answer (practice).
-- - A live game copies its questions when it starts, so editing the set later never changes a game or its results.

-- ---------------------------------------------------------------- tables

create table public.game_sets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  source_lesson_id uuid references public.lessons(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.game_questions (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.game_sets(id) on delete cascade,
  position int not null,
  prompt text not null check (length(btrim(prompt)) between 1 and 500),
  choices jsonb not null,
  correct_index int not null,
  time_limit_s int not null default 20 check (time_limit_s between 5 and 120)
);
create index game_questions_set on public.game_questions (set_id, position);

-- Sets a teacher has opened for solo practice in one of their classes.
create table public.game_practice (
  set_id uuid not null references public.game_sets(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  primary key (set_id, class_id)
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  set_id uuid references public.game_sets(id) on delete set null,
  host_id uuid not null references public.profiles(id) on delete cascade,
  -- The class whose students may join (teacher-hosted games). Null: any signed-in student with the code
  -- (student-hosted games).
  class_id uuid references public.classes(id) on delete cascade,
  code text not null check (code ~ '^[0-9]{6}$'),
  mode text not null check (mode in ('race', 'teams', 'coins')),
  team_count int check (team_count between 2 and 6),
  title text not null,
  questions jsonb not null,
  status text not null default 'lobby' check (status in ('lobby', 'question', 'reveal', 'done')),
  current_index int not null default -1,
  question_started_at timestamptz,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  check ((mode = 'teams') = (team_count is not null))
);
-- A code is only in use while its game is open.
create unique index games_open_code on public.games (code) where status <> 'done';
create index games_host on public.games (host_id, created_at desc);

create table public.game_players (
  game_id uuid not null references public.games(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  team int,
  score int not null default 0,
  streak int not null default 0,
  double_next boolean not null default false,
  shield_next boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (game_id, student_id)
);

create table public.game_answers (
  game_id uuid not null,
  student_id uuid not null,
  q_index int not null,
  choice int not null,
  correct boolean not null,
  points int not null,
  answered_at timestamptz not null default now(),
  primary key (game_id, student_id, q_index),
  foreign key (game_id, student_id) references public.game_players(game_id, student_id) on delete cascade
);

create table public.solo_runs (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.game_sets(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  questions jsonb not null,
  current_index int not null default 0,
  score int not null default 0,
  correct int not null default 0,
  question_shown_at timestamptz not null default now(),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index solo_runs_student on public.solo_runs (student_id, set_id);

alter table public.game_sets enable row level security;
alter table public.game_questions enable row level security;
alter table public.game_practice enable row level security;
alter table public.games enable row level security;
alter table public.game_players enable row level security;
alter table public.game_answers enable row level security;
alter table public.solo_runs enable row level security;
revoke all on public.game_sets, public.game_questions, public.game_practice, public.games, public.game_players,
  public.game_answers, public.solo_runs from public, anon, authenticated;

-- The set editor reads its owner's sets directly (teachers' and students'). Everything else goes through the functions.
grant select on public.game_sets, public.game_questions, public.game_practice to authenticated;
create policy game_sets_owner on public.game_sets for select using (owner_id = auth.uid());
create policy game_questions_owner on public.game_questions for select using (
  exists (select 1 from game_sets s where s.id = set_id and s.owner_id = auth.uid()));
create policy game_practice_owner on public.game_practice for select using (
  public.is_teacher() and exists (select 1 from game_sets s where s.id = set_id and s.owner_id = auth.uid()));

-- ---------------------------------------------------------------- helpers

create function public.owns_game_set(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from game_sets where id = s and owner_id = auth.uid());
$$;

create function public.owns_game(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from games where id = g and host_id = auth.uid());
$$;

-- "Maria Lopez" -> "Maria L." Leaderboards show on the classroom screen, so no full names or emails.
create function public.game_display_name(full_name text) returns text
language plpgsql immutable set search_path = public as $$
declare parts text[] := regexp_split_to_array(btrim(coalesce(full_name, '')), '\s+');
begin
  if parts[1] is null or parts[1] = '' then return 'Player'; end if;
  if array_length(parts, 1) = 1 then return left(parts[1], 20); end if;
  return left(parts[1], 20) || ' ' || upper(left(parts[array_length(parts, 1)], 1)) || '.';
end $$;

-- Points for a live answer: 500 for being right, plus up to 500 more for speed.
create function public.game_points(correct boolean, elapsed_ms numeric, limit_s int) returns int
language sql immutable set search_path = public as $$
  select case when not correct then 0
    else 500 + greatest(0, floor(500 * (1 - least(greatest(elapsed_ms, 0), limit_s * 1000) / (limit_s * 1000.0))))::int
  end;
$$;

-- An open game: not ended, and not left running for more than 12 hours.
create function public.game_is_open(g games) returns boolean
language sql stable set search_path = public as $$
  select g.status <> 'done' and g.created_at > now() - interval '12 hours';
$$;

create function public.game_ms_left(g games) returns int
language sql stable set search_path = public as $$
  select case when g.status = 'question' and g.question_started_at is not null then
    greatest(0, floor(extract(epoch from (g.question_started_at
      + make_interval(secs => (g.questions -> g.current_index ->> 'time_limit_s')::int) - clock_timestamp())) * 1000))::int
  else 0 end;
$$;

-- Validates and normalises one question from the editor or a lesson. Raises on anything wrong.
create function public.game_check_question(q jsonb, n int) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  prompt text := btrim(coalesce(q ->> 'prompt', ''));
  choices jsonb := q -> 'choices';
  ci int := (q ->> 'correct_index')::int;
  lim int := coalesce((q ->> 'time_limit_s')::int, 20);
  c jsonb;
  clean jsonb := '[]'::jsonb;
begin
  if prompt = '' or length(prompt) > 500 then raise exception 'question %: write the question (up to 500 characters)', n; end if;
  if jsonb_typeof(choices) is distinct from 'array' or jsonb_array_length(choices) not between 2 and 6 then
    raise exception 'question %: needs 2 to 6 choices', n;
  end if;
  for c in select * from jsonb_array_elements(choices) loop
    if jsonb_typeof(c) <> 'string' or btrim(c #>> '{}') = '' or length(c #>> '{}') > 200 then
      raise exception 'question %: fill in every choice (up to 200 characters)', n;
    end if;
    clean := clean || to_jsonb(btrim(c #>> '{}'));
  end loop;
  if ci is null or ci < 0 or ci >= jsonb_array_length(clean) then raise exception 'question %: pick the right answer', n; end if;
  if lim not between 5 and 120 then raise exception 'question %: time limit must be 5 to 120 seconds', n; end if;
  return jsonb_build_object('prompt', prompt, 'choices', clean, 'correct_index', ci, 'time_limit_s', lim);
end $$;

-- A basic word filter for what students write (shown on other students' screens). It catches common
-- English, Spanish and Russian swear words as whole words; it is not a substitute for supervision.
create function public.game_text_ok(t text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(lower(t), '') !~* ('(^|[^[:alpha:]])(' ||
    'fuck\w*|shit\w*|shitty|bitch\w*|cunt\w*|asshole\w*|dickhead\w*|slut\w*|whore\w*|motherfuck\w*|' ||
    'n[i1]gg(a|er|ers|as|az)|f[a4]gg?ots?|retards?|retarded|' ||
    'puta|putas|puto|putos|pendej\w*|cabr[oó]n|cabrones|mierda|chinga\w*|verga|joder|coño|' ||
    'бля\w*|хуй\w*|хуе\w*|пизд\w*|ебат\w*|ебан\w*|сука|суки|мудак\w*|пидор\w*|залуп\w*' ||
    ')($|[^[:alpha:]])');
$$;

-- ---------------------------------------------------------------- question sets (teachers and students)

create function public.save_game_set(p_set jsonb, p_questions jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sid uuid := nullif(p_set ->> 'id', '')::uuid;
  t text := btrim(coalesce(p_set ->> 'title', ''));
  q jsonb;
  n int := 0;
  student boolean;
begin
  if (select role from profiles where id = auth.uid()) is null then raise exception 'sign in first'; end if;
  if t = '' or length(t) > 120 then raise exception 'give the set a title (up to 120 characters)'; end if;
  if jsonb_typeof(p_questions) is distinct from 'array' then raise exception 'questions must be an array'; end if;
  if jsonb_array_length(p_questions) > 100 then raise exception 'too many questions (max 100)'; end if;
  student := not public.is_teacher();
  if student and not (public.game_text_ok(t) and public.game_text_ok(p_questions::text)) then
    raise exception 'please keep it school-appropriate: remove the bad language and try again';
  end if;
  if sid is null then
    if student and (select count(*) from game_sets where owner_id = auth.uid()) >= 50 then
      raise exception 'you have 50 question sets already. Delete one to make a new one';
    end if;
    insert into game_sets (owner_id, title) values (auth.uid(), t) returning id into sid;
  else
    if not public.owns_game_set(sid) then raise exception 'not your question set'; end if;
    update game_sets set title = t, updated_at = now() where id = sid;
    delete from game_questions where set_id = sid;
  end if;
  for q in select * from jsonb_array_elements(p_questions) loop
    n := n + 1;
    q := public.game_check_question(q, n);
    insert into game_questions (set_id, position, prompt, choices, correct_index, time_limit_s)
    values (sid, n, q ->> 'prompt', q -> 'choices', (q ->> 'correct_index')::int, (q ->> 'time_limit_s')::int);
  end loop;
  return sid;
end $$;

-- A new set from a lesson's multiple-choice questions (the teacher's own, or one shared in the library).
create function public.game_set_from_lesson(p_lesson uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l lessons;
  sid uuid;
begin
  if not public.is_teacher() then raise exception 'teachers only'; end if;
  select * into l from lessons where id = p_lesson;
  if l.id is null or not (public.owns_lesson(l.id) or l.shared) then raise exception 'lesson not found'; end if;
  insert into game_sets (owner_id, title, source_lesson_id) values (auth.uid(), left(l.title, 120), l.id) returning id into sid;
  insert into game_questions (set_id, position, prompt, choices, correct_index)
  select sid, row_number() over (order by q.at_s, q.position), left(q.prompt, 500), q.choices, q.correct_index
  from questions q
  where q.lesson_id = l.id and q.kind = 'mc' and q.correct_index is not null
    and jsonb_array_length(q.choices) between 2 and 6;
  return sid;
end $$;

create function public.delete_game_set(p_set uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_game_set(p_set) then raise exception 'not your question set'; end if;
  delete from game_sets where id = p_set; -- past games keep their copy of the questions
end $$;

create function public.set_game_practice(p_set uuid, p_class uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception 'teachers only'; end if;
  if not public.owns_game_set(p_set) then raise exception 'not your question set'; end if;
  if not public.teaches_class(p_class) then raise exception 'that class is not one of yours'; end if;
  if p_on then
    insert into game_practice (set_id, class_id) values (p_set, p_class) on conflict do nothing;
  else
    delete from game_practice where set_id = p_set and class_id = p_class;
  end if;
end $$;

-- ---------------------------------------------------------------- hosting (teachers and students)

-- Teachers host for one of their classes. Students host with no class (p_class is ignored): anyone signed in
-- with the code can join.
create function public.create_game(p_set uuid, p_class uuid, p_mode text, p_teams int default null) returns jsonb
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
  if p_mode not in ('race', 'teams', 'coins') then raise exception 'unknown game mode'; end if;
  if p_mode = 'teams' and (p_teams is null or p_teams not between 2 and 6) then raise exception 'pick 2 to 6 teams'; end if;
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
      values (p_set, auth.uid(), p_class, c, p_mode, case when p_mode = 'teams' then p_teams end, s.title, qs)
      returning id into gid;
      exit;
    exception when unique_violation then
      if tries >= 20 then raise exception 'could not make a game code, try again'; end if;
    end;
  end loop;
  return jsonb_build_object('id', gid, 'code', c);
end $$;

-- Lobby or reveal -> next question (or the end); question -> reveal.
-- p_from_status / p_from_index: only move on if the game is still where the host's screen saw it, so a double
-- click or the timer and a click landing together can't skip a question.
create function public.game_advance(p_game uuid, p_from_status text default null, p_from_index int default null) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  if not public.owns_game(p_game) then raise exception 'not your game'; end if;
  select * into g from games where id = p_game for update;
  if not public.game_is_open(g) then raise exception 'this game has ended'; end if;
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

create function public.game_end(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_game(p_game) then raise exception 'not your game'; end if;
  update games set status = 'done', ended_at = coalesce(ended_at, now()) where id = p_game;
end $$;

create function public.game_remove_player(p_game uuid, p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_game(p_game) then raise exception 'not your game'; end if;
  delete from game_players where game_id = p_game and student_id = p_student;
end $$;

-- Rankings: individual for race and coins; for teams, each team's average score (fair to smaller teams).
create function public.game_board(g games, lim int) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'score', t.score, 'team', t.team,
                                               'student_id', t.student_id, 'rank', t.rnk) order by t.rnk, t.name), '[]'::jsonb)
  from (select p.*, rank() over (order by p.score desc) as rnk from game_players p where p.game_id = g.id
        order by p.score desc, p.name limit lim) t;
$$;

create function public.game_teams(g games) returns jsonb
language sql stable set search_path = public as $$
  select case when g.mode <> 'teams' then null else coalesce((
    select jsonb_agg(jsonb_build_object('team', t, 'members', coalesce(m.n, 0), 'score', coalesce(m.avg, 0)) order by coalesce(m.avg, 0) desc, t)
    from generate_series(1, g.team_count) t
    left join (select team, count(*) n, round(avg(score))::int avg from game_players where game_id = g.id group by team) m on m.team = t
  ), '[]'::jsonb) end;
$$;

create function public.game_host_state(p_game uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g games;
  q jsonb;
begin
  if not public.owns_game(p_game) then raise exception 'not your game'; end if;
  select * into g from games where id = p_game;
  q := case when g.current_index >= 0 then g.questions -> g.current_index end;
  return jsonb_build_object(
    'id', g.id, 'code', g.code, 'mode', g.mode, 'title', g.title, 'class_id', g.class_id,
    'status', case when public.game_is_open(g) then g.status else 'done' end,
    'index', g.current_index, 'total', jsonb_array_length(g.questions), 'team_count', g.team_count,
    'ms_left', public.game_ms_left(g),
    'question', q,
    'answered', (select count(*) from game_answers where game_id = g.id and q_index = g.current_index),
    'counts', case when g.status in ('reveal', 'done') and q is not null then (
      select jsonb_agg(coalesce((select count(*) from game_answers a where a.game_id = g.id and a.q_index = g.current_index and a.choice = i), 0) order by i)
      from generate_series(0, jsonb_array_length(q -> 'choices') - 1) i) end,
    'players', (select coalesce(jsonb_agg(jsonb_build_object('student_id', student_id, 'name', name, 'team', team, 'score', score) order by joined_at), '[]'::jsonb)
                from game_players where game_id = g.id),
    'board', public.game_board(g, 1000),
    'teams', public.game_teams(g)
  );
end $$;

-- ---------------------------------------------------------------- students: live play

create function public.join_game(p_code text) returns uuid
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
  if g.mode = 'teams' then
    -- Smallest team first, so teams stay even as people join.
    select t into tm from generate_series(1, g.team_count) t
    order by (select count(*) from game_players p where p.game_id = g.id and p.team = t), t limit 1;
  end if;
  insert into game_players (game_id, student_id, name, team) values (g.id, auth.uid(), nm, tm);
  return g.id;
end $$;

create function public.game_state(p_game uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g games;
  p game_players;
  q jsonb;
  a game_answers;
  over boolean;
  st text;
begin
  select * into p from game_players where game_id = p_game and student_id = auth.uid();
  if p.game_id is null then raise exception 'not in this game'; end if;
  select * into g from games where id = p_game;
  st := case when public.game_is_open(g) then g.status else 'done' end;
  q := case when g.current_index >= 0 then g.questions -> g.current_index end;
  over := st in ('reveal', 'done');
  select * into a from game_answers where game_id = g.id and student_id = auth.uid() and q_index = g.current_index;
  return jsonb_build_object(
    'status', st, 'mode', g.mode, 'title', g.title, 'index', g.current_index, 'total', jsonb_array_length(g.questions),
    'ms_left', public.game_ms_left(g),
    -- The prompt and choices only while the question is up or being revealed; the key only once it's over.
    'question', case when q is not null and st in ('question', 'reveal') then jsonb_build_object(
      'prompt', q ->> 'prompt', 'choices', q -> 'choices', 'time_limit_s', (q ->> 'time_limit_s')::int,
      'correct_index', case when over then (q ->> 'correct_index')::int end) end,
    'my_answer', case when a.game_id is not null then jsonb_build_object(
      'choice', a.choice, 'correct', case when over then a.correct end, 'points', case when over then a.points end) end,
    'me', jsonb_build_object('name', p.name, 'team', p.team, 'score', p.score, 'streak', p.streak,
      'double_next', p.double_next, 'shield_next', p.shield_next,
      'rank', (select count(*) + 1 from game_players o where o.game_id = g.id and o.score > p.score)),
    'players', (select count(*) from game_players where game_id = g.id),
    'board', case when over or st = 'lobby' then public.game_board(g, 5) end,
    'teams', case when over then public.game_teams(g) end
  );
end $$;

create function public.game_answer(p_game uuid, p_index int, p_choice int) returns void
language plpgsql security definer set search_path = public as $$
declare
  g games;
  p game_players;
  q jsonb;
  ok boolean;
  pts int;
  elapsed numeric;
begin
  select * into p from game_players where game_id = p_game and student_id = auth.uid() for update;
  if p.game_id is null then raise exception 'not in this game'; end if;
  select * into g from games where id = p_game;
  if not public.game_is_open(g) or g.status <> 'question' or g.current_index <> p_index then raise exception 'time is up for that question'; end if;
  q := g.questions -> g.current_index;
  elapsed := extract(epoch from (clock_timestamp() - g.question_started_at)) * 1000;
  -- One second of grace for the network.
  if elapsed > ((q ->> 'time_limit_s')::int + 1) * 1000 then raise exception 'time is up for that question'; end if;
  if p_choice is null or p_choice < 0 or p_choice >= jsonb_array_length(q -> 'choices') then raise exception 'pick one of the choices'; end if;
  if exists (select 1 from game_answers where game_id = g.id and student_id = auth.uid() and q_index = p_index) then
    raise exception 'you already answered';
  end if;
  ok := p_choice = (q ->> 'correct_index')::int;
  pts := public.game_points(ok, elapsed, (q ->> 'time_limit_s')::int);
  if g.mode = 'coins' then
    if ok then pts := pts + 100 * least(p.streak, 5); end if; -- streak bonus
    if ok and p.double_next then pts := pts * 2; end if;
  end if;
  insert into game_answers (game_id, student_id, q_index, choice, correct, points) values (g.id, auth.uid(), p_index, p_choice, ok, pts);
  update game_players set
    score = score + pts,
    streak = case when ok then streak + 1 when g.mode = 'coins' and shield_next then streak else 0 end,
    double_next = case when g.mode = 'coins' then false else double_next end,
    shield_next = case when g.mode = 'coins' then false else shield_next end
  where game_id = g.id and student_id = auth.uid();
end $$;

-- Coins mode: spend coins between questions. Double: your next right answer is worth twice as much.
-- Shield: if your next answer is wrong, you keep your streak.
create function public.game_buy(p_game uuid, p_item text) returns void
language plpgsql security definer set search_path = public as $$
declare
  g games;
  p game_players;
  cost int := case p_item when 'double' then 300 when 'shield' then 200 end;
begin
  if cost is null then raise exception 'unknown power-up'; end if;
  select * into p from game_players where game_id = p_game and student_id = auth.uid() for update;
  if p.game_id is null then raise exception 'not in this game'; end if;
  select * into g from games where id = p_game;
  if g.mode <> 'coins' then raise exception 'power-ups are only in coins games'; end if;
  if not public.game_is_open(g) or g.status not in ('lobby', 'reveal') then raise exception 'you can buy between questions'; end if;
  if (p_item = 'double' and p.double_next) or (p_item = 'shield' and p.shield_next) then raise exception 'you already have that'; end if;
  if p.score < cost then raise exception 'not enough coins'; end if;
  update game_players set score = score - cost,
    double_next = double_next or p_item = 'double', shield_next = shield_next or p_item = 'shield'
  where game_id = g.id and student_id = auth.uid();
end $$;

-- ---------------------------------------------------------------- students: solo practice

create function public.practice_sets() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('set_id', s.id, 'title', s.title, 'class_name', c.name,
    'questions', (select count(*) from game_questions q where q.set_id = s.id),
    'best', (select max(r.score) from solo_runs r where r.set_id = s.id and r.student_id = auth.uid() and r.finished_at is not null))
    order by s.updated_at desc), '[]'::jsonb)
  from game_practice gp
  join game_sets s on s.id = gp.set_id
  join classes c on c.id = gp.class_id
  where public.enrolled_in(gp.class_id);
$$;

create function public.solo_question(r solo_runs) returns jsonb
language sql stable set search_path = public as $$
  select case when r.current_index < jsonb_array_length(r.questions) then jsonb_build_object(
    'index', r.current_index,
    'prompt', r.questions -> r.current_index ->> 'prompt',
    'choices', r.questions -> r.current_index -> 'choices',
    'time_limit_s', (r.questions -> r.current_index ->> 'time_limit_s')::int) end;
$$;

create function public.solo_start(p_set uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  qs jsonb;
  r solo_runs;
begin
  if not exists (select 1 from game_practice gp where gp.set_id = p_set and public.enrolled_in(gp.class_id)) then
    raise exception 'this practice set is not open for you';
  end if;
  if (select count(*) from solo_runs where student_id = auth.uid() and started_at > now() - interval '1 hour') >= 60 then
    raise exception 'that is a lot of practice! Take a break and try again later';
  end if;
  select jsonb_agg(jsonb_build_object('prompt', prompt, 'choices', choices, 'correct_index', correct_index,
                                      'time_limit_s', time_limit_s) order by position)
    into qs from game_questions where set_id = p_set;
  if qs is null then raise exception 'this practice set has no questions yet'; end if;
  insert into solo_runs (set_id, student_id, title, questions)
  values (p_set, auth.uid(), (select title from game_sets where id = p_set), qs)
  returning * into r;
  return jsonb_build_object('run_id', r.id, 'title', r.title, 'total', jsonb_array_length(qs), 'score', 0,
                            'question', public.solo_question(r));
end $$;

-- Practice answers get feedback right away (the student has locked in), with points for speed.
create function public.solo_answer(p_run uuid, p_index int, p_choice int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r solo_runs;
  q jsonb;
  ok boolean;
  pts int;
begin
  select * into r from solo_runs where id = p_run and student_id = auth.uid() for update;
  if r.id is null then raise exception 'practice run not found'; end if;
  if r.finished_at is not null then raise exception 'this practice run is finished'; end if;
  if p_index <> r.current_index then raise exception 'that question was already answered'; end if;
  q := r.questions -> r.current_index;
  if p_choice is null or p_choice < 0 or p_choice >= jsonb_array_length(q -> 'choices') then raise exception 'pick one of the choices'; end if;
  ok := p_choice = (q ->> 'correct_index')::int;
  pts := public.game_points(ok, extract(epoch from (clock_timestamp() - r.question_shown_at)) * 1000, (q ->> 'time_limit_s')::int);
  update solo_runs set
    score = score + pts, correct = correct + ok::int, current_index = current_index + 1,
    question_shown_at = clock_timestamp(),
    finished_at = case when current_index + 1 >= jsonb_array_length(questions) then clock_timestamp() end
  where id = r.id returning * into r;
  return jsonb_build_object('correct', ok, 'correct_index', (q ->> 'correct_index')::int, 'points', pts,
    'score', r.score, 'right', r.correct, 'total', jsonb_array_length(r.questions),
    'done', r.finished_at is not null, 'question', public.solo_question(r));
end $$;

-- Teacher: how practice is going on one of their sets.
create function public.practice_results(p_set uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() or not public.owns_game_set(p_set) then raise exception 'not your question set'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('name', pr.name, 'email', pr.email, 'runs', x.runs, 'best', x.best,
                                        'best_right', x.best_right, 'last', x.last) order by pr.name)
    from (select student_id, count(*) runs, max(score) best, max(correct) best_right, max(finished_at) last
          from solo_runs where set_id = p_set and finished_at is not null group by student_id) x
    join profiles pr on pr.id = x.student_id
    -- Only students the teacher still teaches.
    where exists (select 1 from enrollments e join classes c on c.id = e.class_id
                  where e.student_id = x.student_id and c.teacher_id = auth.uid())
  ), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- privileges

revoke all on function public.owns_game_set(uuid), public.owns_game(uuid), public.game_text_ok(text), public.game_display_name(text),
  public.game_points(boolean, numeric, int), public.game_is_open(games), public.game_ms_left(games),
  public.game_check_question(jsonb, int), public.game_board(games, int), public.game_teams(games),
  public.solo_question(solo_runs),
  public.save_game_set(jsonb, jsonb), public.game_set_from_lesson(uuid), public.delete_game_set(uuid),
  public.set_game_practice(uuid, uuid, boolean), public.create_game(uuid, uuid, text, int), public.game_advance(uuid, text, int),
  public.game_end(uuid), public.game_remove_player(uuid, uuid), public.game_host_state(uuid), public.join_game(text),
  public.game_state(uuid), public.game_answer(uuid, int, int), public.game_buy(uuid, text), public.practice_sets(),
  public.solo_start(uuid), public.solo_answer(uuid, int, int), public.practice_results(uuid)
  from public, anon;
grant execute on function
  public.save_game_set(jsonb, jsonb), public.game_set_from_lesson(uuid), public.delete_game_set(uuid),
  public.set_game_practice(uuid, uuid, boolean), public.create_game(uuid, uuid, text, int), public.game_advance(uuid, text, int),
  public.game_end(uuid), public.game_remove_player(uuid, uuid), public.game_host_state(uuid), public.join_game(text),
  public.game_state(uuid), public.game_answer(uuid, int, int), public.game_buy(uuid, text), public.practice_sets(),
  public.solo_start(uuid), public.solo_answer(uuid, int, int), public.practice_results(uuid)
  to authenticated;
-- Internal helpers: callable only from the functions above.
revoke all on function public.owns_game_set(uuid), public.owns_game(uuid), public.game_text_ok(text), public.game_display_name(text),
  public.game_points(boolean, numeric, int), public.game_is_open(games), public.game_ms_left(games),
  public.game_check_question(jsonb, int), public.game_board(games, int), public.game_teams(games),
  public.solo_question(solo_runs)
  from authenticated;

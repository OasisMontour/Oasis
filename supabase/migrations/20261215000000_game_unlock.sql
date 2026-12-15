-- Learn first, then play. A student's games unlock once they score high enough (95% by default) on the
-- latest assignment their teacher gave them. When the teacher gives a new one, games lock again until that
-- one is done too. Decided with Ty.
--
-- What's locked: hosting a game, joining a game another student hosts, and the arcade games (football).
-- What isn't: live games a teacher runs for their own class (the teacher decided the class plays now) and
-- solo practice (that's studying).
--
-- "Latest assignment": the newest assignment in any class the student is enrolled in, among classes whose
-- teacher has the rule on. Assignments still sitting as an unpublished (or deleted) Google Classroom draft
-- don't count, because students may not have been told about them yet.
-- Each class has its own score (classes.game_unlock_score): 95 by default, 0 turns the rule off.
-- Scores come from attempts.score, which only the server writes, so this can't be faked from the browser.

alter table public.classes
  add column game_unlock_score int not null default 95 check (game_unlock_score between 0 and 100);

-- ---------------------------------------------------------------- the rule

create function public.game_unlock_state(s uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with latest as (
    select a.id, a.created_at, a.due_at, l.title, c.name as class_name, c.game_unlock_score as need
    from assignments a
    join classes c on c.id = a.class_id
    join enrollments e on e.class_id = c.id and e.student_id = s
    join lessons l on l.id = a.lesson_id
    where c.game_unlock_score > 0
      and (a.google_coursework_state is null or a.google_coursework_state = 'PUBLISHED')
    order by a.created_at desc, a.id
    limit 1
  )
  select case
    when not exists (select 1 from latest) then jsonb_build_object('unlocked', true)
    else (
      select jsonb_build_object(
        'unlocked', t.finished_at is not null and t.score is not null and t.score >= l.need,
        'need', l.need,
        'assignment_id', l.id,
        'title', l.title,
        'class_name', l.class_name,
        'due_at', l.due_at,
        'started', t.id is not null,
        'finished', t.finished_at is not null,
        -- Null while a short answer waits for the teacher to grade it.
        'score', case when t.finished_at is not null then round(t.score) end)
      from latest l
      left join attempts t on t.assignment_id = l.id and t.student_id = s)
  end
$$;

create function public.games_unlocked() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_teacher() or coalesce((public.game_unlock_state(auth.uid()) ->> 'unlocked')::boolean, false)
$$;

-- What the student's games page shows: unlocked, or which assignment to finish and the score it needs.
create function public.my_game_unlock() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if public.is_teacher() then return jsonb_build_object('unlocked', true); end if;
  return public.game_unlock_state(auth.uid());
end $$;

-- Teachers set it per class: 0 turns it off, 1-100 is the score needed.
create function public.set_game_unlock_score(p_class uuid, p_score int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.teaches_class(p_class) then raise exception 'that class is not one of yours'; end if;
  if p_score is null or p_score not between 0 and 100 then raise exception 'pick a score from 0 to 100'; end if;
  update classes set game_unlock_score = p_score where id = p_class;
end $$;

-- ---------------------------------------------------------------- replaced from 20261204000000_caravan.sql
-- create_game and join_game check the rule for student-hosted games. Otherwise unchanged.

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
    if not public.games_unlocked() then raise exception 'finish your latest assignment to unlock games'; end if;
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
  -- A teacher's live game for this class is always open; another student's game needs games unlocked.
  if g.class_id is null and not public.games_unlocked() then raise exception 'finish your latest assignment to unlock games'; end if;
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

-- ---------------------------------------------------------------- privileges

revoke all on function public.game_unlock_state(uuid), public.games_unlocked() from public, anon, authenticated;
revoke all on function public.my_game_unlock(), public.set_game_unlock_score(uuid, int) from public, anon;
grant execute on function public.my_game_unlock(), public.set_game_unlock_score(uuid, int) to authenticated;

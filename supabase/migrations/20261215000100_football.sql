-- Dune League Football: an original arcade football game, unlocked by the learn-first rule
-- (20261215000000_game_unlock.sql). The game runs in the browser (src/lib/football.ts, footballEngine.ts);
-- the student's team, season, upgrades and any game in progress are saved here after every play, so nothing
-- is lost when they close the tab or switch Chromebooks.
--
-- It's a single-player game with no leaderboard, so a student editing their own save only changes their own
-- game. The server still checks the shape and the limits, so a save can't grow without bound or hold junk.
-- Saving needs games unlocked: a locked student can see their team but can't play.

create table public.football_saves (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.football_saves enable row level security;
revoke all on public.football_saves from public, anon, authenticated;

-- Mirrors parseSave in src/lib/football.ts.
create function public.football_save_ok(d jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  k text;
  g jsonb := d -> 'game';
  isint constant text := '^\d+$';
begin
  if jsonb_typeof(d) <> 'object' or octet_length(d::text) > 8000 then return false; end if;
  if (d ->> 'v') is distinct from '1' then return false; end if;
  if jsonb_typeof(d -> 'team' -> 'name') <> 'string' or length(d -> 'team' ->> 'name') not between 1 and 24
     or not public.game_text_ok(d -> 'team' ->> 'name') then return false; end if;
  if (d -> 'team' ->> 'color') !~ '^#[0-9a-fA-F]{6}$' then return false; end if;
  if coalesce(d ->> 'year', '') !~ isint or (d ->> 'year')::int not between 1 and 999 then return false; end if;
  if coalesce(d ->> 'week', '') !~ isint or (d ->> 'week')::int not between 0 and 9 then return false; end if;
  if coalesce(d ->> 'coins', '') !~ isint or (d ->> 'coins')::bigint > 1000000 then return false; end if;
  if coalesce(d ->> 'cups', '') !~ isint or (d ->> 'cups')::int > 999 then return false; end if;
  foreach k in array array['arm', 'hands', 'speed', 'line', 'defense', 'kick'] loop
    if coalesce(d -> 'upgrades' ->> k, '') !~ '^[0-5]$' then return false; end if;
  end loop;
  if jsonb_typeof(d -> 'results') <> 'array' or jsonb_array_length(d -> 'results') > 9 then return false; end if;
  if jsonb_typeof(d -> 'stats') <> 'object' then return false; end if;
  if jsonb_typeof(g) not in ('null', 'object') then return false; end if;
  if jsonb_typeof(g) = 'object' then
    if coalesce(g ->> 'me', '') !~ isint or coalesce(g ->> 'them', '') !~ isint or coalesce(g ->> 'drivesDone', '') !~ isint then return false; end if;
    if coalesce(g -> 'drive' ->> 'los', '') !~ isint or (g -> 'drive' ->> 'los')::int not between 1 and 99 then return false; end if;
    if coalesce(g -> 'drive' ->> 'down', '') !~ '^[1-4]$' then return false; end if;
    if jsonb_typeof(g -> 'log') <> 'array' or jsonb_array_length(g -> 'log') > 12 then return false; end if;
  end if;
  return true;
end $$;

-- The page's first call: is football unlocked, and the saved game (null for a new player).
create function public.football_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if (select role from profiles where id = auth.uid()) is distinct from 'student' then raise exception 'students only'; end if;
  return jsonb_build_object(
    'unlock', public.game_unlock_state(auth.uid()),
    'save', (select data from football_saves where student_id = auth.uid()));
end $$;

create function public.football_save(p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select role from profiles where id = auth.uid()) is distinct from 'student' then raise exception 'students only'; end if;
  if not public.games_unlocked() then raise exception 'finish your latest assignment to unlock games'; end if;
  if not public.football_save_ok(p_data) then raise exception 'that save doesn''t look right'; end if;
  insert into football_saves (student_id, data) values (auth.uid(), p_data)
  on conflict (student_id) do update set data = excluded.data, updated_at = now();
end $$;

-- Start over with a new team. Allowed even while locked.
create function public.football_reset() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from football_saves where student_id = auth.uid();
end $$;

revoke all on function public.football_save_ok(jsonb) from public, anon, authenticated;
revoke all on function public.football_state(), public.football_save(jsonb), public.football_reset() from public, anon;
grant execute on function public.football_state(), public.football_save(jsonb), public.football_reset() to authenticated;

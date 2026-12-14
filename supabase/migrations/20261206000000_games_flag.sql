-- Games switch (Dec 14, Wyatt): the pilot is video lessons only. Class games (#42), Caravan (#43) and
-- characters (#44) stay in the code and the database, but are hidden and refused until an admin turns
-- them on from /admin. No deploy needed to flip it. Default: OFF.
--
-- How the server gate works: every way INTO a game (make a set, host, join, solo practice, make or pick a
-- character) is renamed to <name>_ungated and replaced by a thin wrapper that checks the switch first.
-- Once nobody can start or join, the rest (answer, advance, sync) has nothing to act on.
-- If a later migration does `create or replace function public.join_game ...` it replaces the wrapper and
-- drops the gate: 47_games_flag_test.sql fails if that happens.

create table public.app_settings (
  id boolean primary key default true check (id),
  games_enabled boolean not null default false
);
insert into public.app_settings default values;
alter table public.app_settings enable row level security;  -- no policies: read through app_flags()
revoke all on public.app_settings from public, anon, authenticated;

create function public.games_enabled() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select games_enabled from app_settings), false)
$$;

create function public.require_games() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not games_enabled() then raise exception 'games are turned off' using errcode = 'insufficient_privilege'; end if;
end $$;

-- What the app reads on load to decide which menus and pages to show. Same answer for everyone signed in.
create function public.app_flags() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('games', games_enabled())
$$;

alter table public.admin_audit drop constraint admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check check (action in (
  'add_teacher', 'remove_teacher', 'approve_teacher', 'deny_teacher', 'unblock_teacher', 'add_domain', 'remove_domain',
  'ai_on', 'ai_off', 'games_on', 'games_off'));

create function public.admin_set_games_enabled(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare me text := public.admin_email();
begin
  if me is null then raise exception 'admins only' using errcode = 'insufficient_privilege'; end if;
  if p_enabled is null then raise exception 'enabled must be true or false'; end if;
  update app_settings set games_enabled = p_enabled where id;  -- one row; Supabase rejects UPDATE without WHERE
  insert into admin_audit (actor_email, action, target) values (me, case when p_enabled then 'games_on' else 'games_off' end, 'Games');
  return p_enabled;
end $$;

-- ---------------------------------------------------------------- gated entry points
alter function public.save_game_set(jsonb, jsonb) rename to save_game_set_ungated;
alter function public.game_set_from_lesson(uuid) rename to game_set_from_lesson_ungated;
alter function public.set_game_practice(uuid, uuid, boolean) rename to set_game_practice_ungated;
alter function public.create_game(uuid, uuid, text, int) rename to create_game_ungated;
alter function public.join_game(text) rename to join_game_ungated;
alter function public.solo_start(uuid) rename to solo_start_ungated;
alter function public.caravan_start(uuid, int) rename to caravan_start_ungated;
alter function public.save_character(text, text, jsonb) rename to save_character_ungated;
alter function public.choose_character(uuid) rename to choose_character_ungated;

create function public.save_game_set(p_set jsonb, p_questions jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
begin perform require_games(); return save_game_set_ungated(p_set, p_questions); end $$;

create function public.game_set_from_lesson(p_lesson uuid) returns uuid
language plpgsql security definer set search_path = public as $$
begin perform require_games(); return game_set_from_lesson_ungated(p_lesson); end $$;

create function public.set_game_practice(p_set uuid, p_class uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin perform require_games(); perform set_game_practice_ungated(p_set, p_class, p_on); end $$;

create function public.create_game(p_set uuid, p_class uuid, p_mode text, p_teams int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin perform require_games(); return create_game_ungated(p_set, p_class, p_mode, p_teams); end $$;

create function public.join_game(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
begin perform require_games(); return join_game_ungated(p_code); end $$;

create function public.solo_start(p_set uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin perform require_games(); return solo_start_ungated(p_set); end $$;

create function public.caravan_start(p_game uuid, p_minutes int) returns void
language plpgsql security definer set search_path = public as $$
begin perform require_games(); perform caravan_start_ungated(p_game, p_minutes); end $$;

create function public.save_character(p_nickname text, p_kind text, p_look jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
begin perform require_games(); return save_character_ungated(p_nickname, p_kind, p_look); end $$;

create function public.choose_character(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin perform require_games(); perform choose_character_ungated(p_id); end $$;

-- ---------------------------------------------------------------- privileges
revoke all on function
  public.save_game_set_ungated(jsonb, jsonb), public.game_set_from_lesson_ungated(uuid),
  public.set_game_practice_ungated(uuid, uuid, boolean), public.create_game_ungated(uuid, uuid, text, int),
  public.join_game_ungated(text), public.solo_start_ungated(uuid), public.caravan_start_ungated(uuid, int),
  public.save_character_ungated(text, text, jsonb), public.choose_character_ungated(uuid),
  public.games_enabled(), public.require_games()
  from public, anon, authenticated;
revoke all on function
  public.save_game_set(jsonb, jsonb), public.game_set_from_lesson(uuid), public.set_game_practice(uuid, uuid, boolean),
  public.create_game(uuid, uuid, text, int), public.join_game(text), public.solo_start(uuid), public.caravan_start(uuid, int),
  public.save_character(text, text, jsonb), public.choose_character(uuid),
  public.app_flags(), public.admin_set_games_enabled(boolean)
  from public, anon;
grant execute on function
  public.save_game_set(jsonb, jsonb), public.game_set_from_lesson(uuid), public.set_game_practice(uuid, uuid, boolean),
  public.create_game(uuid, uuid, text, int), public.join_game(text), public.solo_start(uuid), public.caravan_start(uuid, int),
  public.save_character(text, text, jsonb), public.choose_character(uuid),
  public.app_flags(), public.admin_set_games_enabled(boolean)
  to authenticated;

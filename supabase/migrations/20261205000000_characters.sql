-- Characters ("Choose your character"): a student picks one of 50 animals or builds a person (skin, hair, hair
-- colour, hat, glasses, shirt, shorts, shoes) and gives it a nickname. They can keep up to 10 and play as one at a
-- time. Their teachers see every character of the students in their classes and can remove any of them.
--
-- Rules, same as the rest of Oasis:
-- - Everything goes through the functions below; the tables have no direct client reads or writes.
-- - Students add characters and pick which one they play as. They cannot remove characters, not even their own:
--   removing is for teachers only (a school decision).
-- - A teacher sees and removes characters only for students enrolled in one of their classes.
-- - Nicknames pass a word filter (game_text_ok plus extra checks for spelling tricks); the art itself is a set of
--   numbers checked against the catalogue in src/lib/characters.ts, so no student-written markup is stored.

-- ---------------------------------------------------------------- tables

create table public.characters (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  nickname text not null check (length(btrim(nickname)) between 1 and 16),
  kind text not null check (kind in ('animal', 'person')),
  look jsonb not null,
  created_at timestamptz not null default clock_timestamp()
);
create index characters_student on public.characters (student_id, created_at);

-- The character a student plays as. No row (or its character was removed): their newest character.
create table public.character_choice (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade
);

alter table public.characters enable row level security;
alter table public.character_choice enable row level security;
revoke all on public.characters, public.character_choice from public, anon, authenticated;

-- ---------------------------------------------------------------- helpers

-- Nickname filter. game_text_ok catches whole swear words; this also undoes l33t spellings ("sh1t", "@ss"),
-- squeezes out spaces and dots ("f u c k") and checks a few short words that are only bad on their own.
-- The page runs a stricter check first (src/lib/characters.ts isBadName); this is the server's backstop.
create function public.character_name_ok(t text) returns boolean
language sql immutable set search_path = public as $$
  with s as (select translate(lower(coalesce(t, '')), '0134578@$!|+', 'oieastbasiit') as v)
  select public.game_text_ok(t) and public.game_text_ok(v)
    and regexp_replace(regexp_replace(v, '[^[:alpha:]]', '', 'g'), '(.)\1+', '\1', 'g')
      !~ '(fuck|shit|bitch|cunt|niger|niga|fagot|whore|slut|pusy|ashole|motherf|retard|penis|vagina|porn|nazi|hitler|wank|twat|jiz|dildo)'
    and v !~* ('(^|[^[:alpha:]])(' ||
      'ass|arse|dick|dicks|cock|cocks|cum|sex|sexy|rape|raped|fag|fags|tits|titty|damn|hell|crap|hoe|hoes|thot|' ||
      'spic|chink|dyke|coon|negro|kys|wtf|fck|homo|tard|butt|anal|anus' ||
      ')($|[^[:alpha:]])')
  from s;
$$;

-- How many of each part the builder offers (src/lib/characters.ts). Keep the two in step.
create function public.character_parts() returns jsonb
language sql immutable set search_path = public as $$
  select '{"skin":5,"hair":10,"hairColor":7,"hat":6,"glasses":6,"shirt":10,"shorts":10,"shoes":10}'::jsonb;
$$;

-- Checks a look against the catalogue and returns it with only the known keys, as whole numbers.
create function public.character_check_look(k text, l jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  key text;
  v numeric;
  out jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(l) is distinct from 'object' then raise exception 'pick a character first'; end if;
  if k = 'animal' then
    if jsonb_typeof(l -> 'animal') is distinct from 'number' then raise exception 'pick a character first'; end if;
    v := (l ->> 'animal')::numeric;
    if v <> trunc(v) or v < 0 or v > 49 then raise exception 'pick a character first'; end if;
    return jsonb_build_object('animal', v::int);
  elsif k = 'person' then
    for key in select jsonb_object_keys(public.character_parts()) loop
      if jsonb_typeof(l -> key) is distinct from 'number' then raise exception 'pick a character first'; end if;
      v := (l ->> key)::numeric;
      if v <> trunc(v) or v < 0 or v >= (public.character_parts() ->> key)::int then raise exception 'pick a character first'; end if;
      out := out || jsonb_build_object(key, v::int);
    end loop;
    return out;
  end if;
  raise exception 'pick a character first';
end $$;

create function public.character_active(s uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select ch.character_id from character_choice ch where ch.student_id = s),
    (select c.id from characters c where c.student_id = s order by c.created_at desc, c.id desc limit 1));
$$;

create function public.character_json(c characters) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', c.id, 'nickname', c.nickname, 'kind', c.kind, 'look', c.look, 'created_at', c.created_at);
$$;

-- ---------------------------------------------------------------- students

-- Adds a character and makes it the one the student plays as.
create function public.save_character(p_nickname text, p_kind text, p_look jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nick text := btrim(coalesce(p_nickname, ''));
  look jsonb;
  cid uuid;
begin
  if (select role from profiles where id = auth.uid()) is distinct from 'student' then
    raise exception 'only students make characters';
  end if;
  if nick = '' or length(nick) > 16 then raise exception 'type a name for your character (up to 16 characters)'; end if;
  if not public.character_name_ok(nick) then raise exception 'that name isn''t allowed. Please choose a different one'; end if;
  look := public.character_check_look(p_kind, p_look);
  -- One save at a time per student, so two quick taps can't both slip under the limit.
  perform 1 from profiles where id = auth.uid() for update;
  if (select count(*) from characters where student_id = auth.uid()) >= 10 then
    raise exception 'you have 10 characters already, the most allowed. Ask your teacher to remove one';
  end if;
  insert into characters (student_id, nickname, kind, look) values (auth.uid(), nick, p_kind, look) returning id into cid;
  insert into character_choice (student_id, character_id) values (auth.uid(), cid)
    on conflict (student_id) do update set character_id = excluded.character_id;
  return cid;
end $$;

-- Play as one of your own characters.
create function public.choose_character(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from characters where id = p_id and student_id = auth.uid()) then
    raise exception 'that character isn''t yours';
  end if;
  insert into character_choice (student_id, character_id) values (auth.uid(), p_id)
    on conflict (student_id) do update set character_id = excluded.character_id;
end $$;

-- The signed-in student's characters, oldest first, and which one they play as.
create function public.my_characters() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'characters', coalesce((select jsonb_agg(public.character_json(c) order by c.created_at, c.id)
                            from characters c where c.student_id = auth.uid()), '[]'::jsonb),
    'active', public.character_active(auth.uid()));
$$;

-- ---------------------------------------------------------------- teachers

-- Everyone enrolled in one of your classes, with their characters (newest first) and the one they play as.
create function public.class_characters(p_class uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_teacher() and public.teaches_class(p_class)) then raise exception 'not your class'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'student_id', p.id,
      'name', p.name,
      'email', p.email,
      'active', public.character_active(p.id),
      'characters', coalesce((select jsonb_agg(public.character_json(c) order by c.created_at desc, c.id desc)
                              from characters c where c.student_id = p.id), '[]'::jsonb))
      order by lower(p.name), p.email)
    from enrollments e join profiles p on p.id = e.student_id
    where e.class_id = p_class), '[]'::jsonb);
end $$;

-- Removes one character of a student in one of your classes. If it was the one they played as, they play as
-- their newest remaining character.
create function public.remove_character(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  select student_id into owner from characters where id = p_id;
  if owner is null or not public.is_teacher() or not exists (
    select 1 from enrollments e join classes c on c.id = e.class_id
    where e.student_id = owner and c.teacher_id = auth.uid()) then
    raise exception 'only a teacher of this student''s class can remove characters';
  end if;
  delete from characters where id = p_id;
end $$;

-- ---------------------------------------------------------------- privileges

revoke all on function public.character_name_ok(text), public.character_parts(), public.character_check_look(text, jsonb),
  public.character_active(uuid), public.character_json(characters),
  public.save_character(text, text, jsonb), public.choose_character(uuid), public.my_characters(),
  public.class_characters(uuid), public.remove_character(uuid)
  from public, anon, authenticated;
grant execute on function public.save_character(text, text, jsonb), public.choose_character(uuid), public.my_characters(),
  public.class_characters(uuid), public.remove_character(uuid)
  to authenticated;

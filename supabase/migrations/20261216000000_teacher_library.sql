-- Teacher library: teachers publish lessons and question sets for other teachers to see. Another teacher can
-- copy one into their own account, or, if the owner allows it, join it as a co-editor.
--
-- Co-editors edit the lesson or set itself and can assign/host it with their OWN classes. They never see
-- the owner's classes or students, and the owner never sees theirs: results stay tied to teaches_class().
-- Only the owner publishes, removes co-editors, changes the lesson's class, or deletes.

alter table public.lessons add column allow_join boolean not null default false;
alter table public.game_sets add column shared boolean not null default false;
alter table public.game_sets add column allow_join boolean not null default false;

create table public.lesson_editors (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (lesson_id, teacher_id)
);
create index lesson_editors_teacher on public.lesson_editors (teacher_id);

create table public.game_set_editors (
  set_id uuid not null references public.game_sets(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (set_id, teacher_id)
);
create index game_set_editors_teacher on public.game_set_editors (teacher_id);

alter table public.lesson_editors enable row level security;
alter table public.game_set_editors enable row level security;
revoke all on public.lesson_editors, public.game_set_editors from public, anon, authenticated;
-- No direct access: everything goes through the functions below.

-- ---------------------------------------------------------------- helpers

create function public.is_lesson_editor(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_teacher() and exists (select 1 from lesson_editors where lesson_id = l and teacher_id = auth.uid());
$$;

create function public.is_game_set_editor(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_teacher() and exists (select 1 from game_set_editors where set_id = s and teacher_id = auth.uid());
$$;

-- "Owns" now means "may edit": the owner (a teacher) or a co-editor. Its callers are save_lesson, the
-- questions/notes policies, assigning to one's own classes, and making a game set from the lesson.
create or replace function public.owns_lesson(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from lessons le join profiles p on p.id = le.teacher_id
                 where le.id = l and le.teacher_id = auth.uid() and p.role = 'teacher')
      or public.is_lesson_editor(l);
$$;

-- Same for sets: edit, host, open for practice (own classes) and see practice results (own students).
create or replace function public.owns_game_set(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from game_sets where id = s and owner_id = auth.uid()) or public.is_game_set_editor(s);
$$;

-- Deleting stays with the owner.
create or replace function public.delete_game_set(p_set uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from game_sets where id = p_set and owner_id = auth.uid()) then
    raise exception 'not your question set';
  end if;
  delete from game_sets where id = p_set; -- past games keep their copy of the questions
end $$;

-- A co-editor saving a lesson can't move it to their class, publish it, or take it over.
create function public.lessons_owner_fields() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from old.teacher_id then
    new.teacher_id := old.teacher_id;
    new.class_id := old.class_id;
    new.shared := old.shared;
    new.allow_join := old.allow_join;
  end if;
  return new;
end $$;
create trigger lessons_owner_fields before update on public.lessons
  for each row execute function public.lessons_owner_fields();

-- A lesson that a co-editor assigned to their class can't be deleted out from under their students.
create function public.lessons_keep_others_assignments() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Only for signed-in API calls (role authenticated); database maintenance and account deletion aren't blocked.
  if current_setting('role', true) = 'authenticated' and auth.uid() is not null and exists (
    select 1 from assignments a join classes c on c.id = a.class_id
    where a.lesson_id = old.id and c.teacher_id is distinct from auth.uid()) then
    raise exception 'another teacher has assigned this lesson to their class, so it cannot be deleted';
  end if;
  return old;
end $$;
create trigger lessons_keep_others_assignments before delete on public.lessons
  for each row execute function public.lessons_keep_others_assignments();

-- ---------------------------------------------------------------- read access

create policy lessons_editor on public.lessons for select using (public.is_lesson_editor(id));
-- questions_owner and lesson_notes_owner already use owns_lesson(), which now covers co-editors.

create policy game_sets_library on public.game_sets for select using (shared and public.is_teacher());
create policy game_sets_editor on public.game_sets for select using (public.is_game_set_editor(id));
create policy game_questions_library on public.game_questions for select using (
  public.is_teacher() and exists (select 1 from game_sets s where s.id = set_id and s.shared));
create policy game_questions_editor on public.game_questions for select using (public.is_game_set_editor(set_id));
-- A co-editor sees which of THEIR classes have the set open for practice.
create policy game_practice_editor on public.game_practice for select using (
  public.is_game_set_editor(set_id) and public.teaches_class(class_id));

-- ---------------------------------------------------------------- the library

-- Display name for the library: "Maria Lopez". Teachers only, and only teachers who published something.
create function public.library_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not public.is_teacher() then raise exception 'teachers only'; end if;
  return jsonb_build_object(
    -- Everyone else's published work.
    'shared', coalesce((
      select jsonb_agg(x order by x ->> 'updated_at' desc) from (
        select jsonb_build_object('kind', 'lesson', 'id', l.id, 'title', l.title, 'subject', l.subject,
          'owner', p.name, 'count', (select count(*) from questions q where q.lesson_id = l.id),
          'youtube_id', l.youtube_id, 'allow_join', l.allow_join,
          'joined', exists (select 1 from lesson_editors e where e.lesson_id = l.id and e.teacher_id = me),
          'editors', (select count(*) from lesson_editors e where e.lesson_id = l.id),
          'updated_at', l.created_at) x
        from lessons l join profiles p on p.id = l.teacher_id
        where l.shared and l.teacher_id <> me and p.role = 'teacher'
        union all
        select jsonb_build_object('kind', 'set', 'id', s.id, 'title', s.title, 'subject', '',
          'owner', p.name, 'count', (select count(*) from game_questions q where q.set_id = s.id),
          'youtube_id', null, 'allow_join', s.allow_join,
          'joined', exists (select 1 from game_set_editors e where e.set_id = s.id and e.teacher_id = me),
          'editors', (select count(*) from game_set_editors e where e.set_id = s.id),
          'updated_at', s.updated_at) x
        from game_sets s join profiles p on p.id = s.owner_id
        where s.shared and s.owner_id <> me and p.role = 'teacher'
      ) t), '[]'::jsonb),
    -- My lessons and sets, with how they're shared and who has joined.
    'mine', coalesce((
      select jsonb_agg(x order by x ->> 'title') from (
        select jsonb_build_object('kind', 'lesson', 'id', l.id, 'title', l.title, 'shared', l.shared, 'allow_join', l.allow_join,
          'count', (select count(*) from questions q where q.lesson_id = l.id),
          'editors', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
                               from lesson_editors e join profiles p on p.id = e.teacher_id where e.lesson_id = l.id), '[]')) x
        from lessons l where l.teacher_id = me
        union all
        select jsonb_build_object('kind', 'set', 'id', s.id, 'title', s.title, 'shared', s.shared, 'allow_join', s.allow_join,
          'count', (select count(*) from game_questions q where q.set_id = s.id),
          'editors', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
                               from game_set_editors e join profiles p on p.id = e.teacher_id where e.set_id = s.id), '[]')) x
        from game_sets s where s.owner_id = me
      ) t), '[]'::jsonb),
    -- What I've joined as a co-editor (still listed if the owner stopped sharing it).
    'joined', coalesce((
      select jsonb_agg(x order by x ->> 'title') from (
        select jsonb_build_object('kind', 'lesson', 'id', l.id, 'title', l.title, 'owner', p.name,
          'count', (select count(*) from questions q where q.lesson_id = l.id)) x
        from lesson_editors e join lessons l on l.id = e.lesson_id join profiles p on p.id = l.teacher_id
        where e.teacher_id = me
        union all
        select jsonb_build_object('kind', 'set', 'id', s.id, 'title', s.title, 'owner', p.name,
          'count', (select count(*) from game_questions q where q.set_id = s.id)) x
        from game_set_editors e join game_sets s on s.id = e.set_id join profiles p on p.id = s.owner_id
        where e.teacher_id = me
      ) t), '[]'::jsonb));
end $$;

-- Owner: publish / unpublish, and whether other teachers may join as co-editors.
create function public.library_publish(p_kind text, p_id uuid, p_shared boolean, p_allow_join boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception 'teachers only'; end if;
  if p_kind = 'lesson' then
    update lessons set shared = p_shared, allow_join = p_shared and p_allow_join where id = p_id and teacher_id = auth.uid();
  elsif p_kind = 'set' then
    update game_sets set shared = p_shared, allow_join = p_shared and p_allow_join where id = p_id and owner_id = auth.uid();
  else
    raise exception 'unknown kind';
  end if;
  if not found then raise exception 'not yours'; end if;
end $$;

-- Another teacher presses Join.
create function public.library_join(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception 'teachers only'; end if;
  if p_kind = 'lesson' then
    if not exists (select 1 from lessons where id = p_id and shared and allow_join and teacher_id <> auth.uid()) then
      raise exception 'this lesson is not open to co-editors';
    end if;
    if (select count(*) from lesson_editors where lesson_id = p_id) >= 20 then raise exception 'this already has 20 co-editors'; end if;
    insert into lesson_editors (lesson_id, teacher_id) values (p_id, auth.uid()) on conflict do nothing;
  elsif p_kind = 'set' then
    if not exists (select 1 from game_sets where id = p_id and shared and allow_join and owner_id <> auth.uid()) then
      raise exception 'this question set is not open to co-editors';
    end if;
    if (select count(*) from game_set_editors where set_id = p_id) >= 20 then raise exception 'this already has 20 co-editors'; end if;
    insert into game_set_editors (set_id, teacher_id) values (p_id, auth.uid()) on conflict do nothing;
  else
    raise exception 'unknown kind';
  end if;
end $$;

-- A co-editor leaves (p_teacher null), or the owner removes one.
create function public.library_remove_editor(p_kind text, p_id uuid, p_teacher uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare who uuid := coalesce(p_teacher, auth.uid());
begin
  if p_kind = 'lesson' then
    if who <> auth.uid() and not exists (select 1 from lessons where id = p_id and teacher_id = auth.uid()) then
      raise exception 'not yours';
    end if;
    delete from lesson_editors where lesson_id = p_id and teacher_id = who;
  elsif p_kind = 'set' then
    if who <> auth.uid() and not exists (select 1 from game_sets where id = p_id and owner_id = auth.uid()) then
      raise exception 'not yours';
    end if;
    delete from game_set_editors where set_id = p_id and teacher_id = who;
  else
    raise exception 'unknown kind';
  end if;
end $$;

-- Copy a published set (or one I can edit) into my own account. Lessons copy through the lesson builder (?copy=).
create function public.copy_game_set(p_set uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare s game_sets; sid uuid;
begin
  if not public.is_teacher() then raise exception 'teachers only'; end if;
  select * into s from game_sets where id = p_set;
  if s.id is null or not (s.shared or public.owns_game_set(s.id)) then raise exception 'question set not found'; end if;
  insert into game_sets (owner_id, title, source_lesson_id) values (auth.uid(), s.title, s.source_lesson_id) returning id into sid;
  insert into game_questions (set_id, position, prompt, choices, correct_index, time_limit_s)
    select sid, position, prompt, choices, correct_index, time_limit_s from game_questions where set_id = s.id;
  return sid;
end $$;

-- game_set_from_lesson already accepts a lesson the caller "owns" (now including co-editors) or a shared one.

-- ---------------------------------------------------------------- privileges

revoke all on function public.lessons_owner_fields(), public.lessons_keep_others_assignments(),
  public.is_lesson_editor(uuid), public.is_game_set_editor(uuid),
  public.library_list(), public.library_publish(text, uuid, boolean, boolean), public.library_join(text, uuid),
  public.library_remove_editor(text, uuid, uuid), public.copy_game_set(uuid)
  from public, anon;
-- The RLS policies call the editor checks as the signed-in user.
grant execute on function public.is_lesson_editor(uuid), public.is_game_set_editor(uuid),
  public.library_list(), public.library_publish(text, uuid, boolean, boolean), public.library_join(text, uuid),
  public.library_remove_editor(text, uuid, uuid), public.copy_game_set(uuid)
  to authenticated;

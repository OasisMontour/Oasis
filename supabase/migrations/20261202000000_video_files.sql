-- Video files from trusted public sources (.gov, .edu, .mil, archive.org, Wikimedia Commons), alongside YouTube.
-- Oasis has to control playback (pause at questions, no skipping ahead), so only direct video files are
-- accepted, played in the browser's own <video> player. A lesson has exactly one of youtube_id / video_url.
-- The same host list is in src/lib/videoFile.ts and in the media-src of the CSP in vercel.json: keep all three in sync.

create or replace function public.is_allowed_video_url(u text) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  m text[];
  host text;
  path text;
begin
  if u is null or length(u) > 2000 or u ~ '[\s<>"''\\]' then return false; end if;
  -- https://host[:443]/path[?query][#fragment], no user:password@ part.
  m := regexp_match(u, '^https://([A-Za-z0-9.-]+)(?::443)?(/[^?#]*)(?:\?[^#]*)?(?:#.*)?$');
  if m is null then return false; end if;
  host := lower(m[1]);
  path := lower(m[2]);
  if host ~ '\.\.' or host ~ '^[.-]' or host ~ '[.-]$' then return false; end if;
  if path !~ '\.(mp4|webm|ogv|m4v)$' then return false; end if;
  return host ~ '\.(gov|edu|mil)$'
      or host in ('archive.org', 'upload.wikimedia.org')
      or host ~ '\.archive\.org$';
end $$;
revoke all on function public.is_allowed_video_url(text) from public, anon;
grant execute on function public.is_allowed_video_url(text) to authenticated;

alter table public.lessons alter column youtube_id drop not null;
alter table public.lessons add column video_url text;
alter table public.lessons add constraint lessons_one_video
  check ((youtube_id is null) <> (video_url is null));
alter table public.lessons add constraint lessons_video_url_allowed
  check (video_url is null or public.is_allowed_video_url(video_url));

-- ---------------------------------------------------------------- save_lesson

-- Same as 20261201000100 plus video_url (exactly one of youtube_id / video_url; both locked once students start).
create or replace function public.save_lesson(p_lesson jsonb, p_questions jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  lid uuid := nullif(p_lesson ->> 'id', '')::uuid;
  dur numeric := (p_lesson ->> 'duration_s')::numeric;
  cls uuid := nullif(p_lesson ->> 'class_id', '')::uuid;
  q jsonb;
  qid uuid;
  old questions;
  keep uuid[] := '{}';
  pos int := 0;
  rekeyed uuid[] := '{}';
  rub text;
  keyset int[];
  notes jsonb := coalesce(p_lesson -> 'notes', '[]'::jsonb);
  yt text := nullif(p_lesson ->> 'youtube_id', '');
  vurl text := nullif(p_lesson ->> 'video_url', '');
begin
  if not public.is_teacher() then raise exception 'teachers only'; end if;
  if (yt is null) = (vurl is null) then raise exception 'a lesson needs exactly one video: a YouTube video or a video file link'; end if;
  if vurl is not null and not public.is_allowed_video_url(vurl) then
    raise exception 'video files must be an https link to an .mp4, .webm, .ogv or .m4v file on a .gov, .edu or .mil site, archive.org or Wikimedia Commons';
  end if;
  if jsonb_typeof(p_questions) is distinct from 'array' then raise exception 'questions must be an array'; end if;
  if jsonb_array_length(p_questions) > 200 then raise exception 'too many questions (max 200)'; end if;
  if jsonb_typeof(notes) is distinct from 'array' then raise exception 'notes must be an array'; end if;
  if jsonb_array_length(notes) > 100 then raise exception 'too many notes (max 100)'; end if;
  if cls is not null and not public.teaches_class(cls) then raise exception 'that class is not one of yours'; end if;

  if lid is null then
    insert into lessons (teacher_id, title, subject, youtube_id, video_url, duration_s, require_fullscreen, ai_grade_short, shared, source,
                         class_id, show_feedback)
    values (auth.uid(), p_lesson ->> 'title', coalesce(p_lesson ->> 'subject', ''), yt, vurl, dur,
            coalesce((p_lesson ->> 'require_fullscreen')::boolean, true),
            coalesce((p_lesson ->> 'ai_grade_short')::boolean, false),
            coalesce((p_lesson ->> 'shared')::boolean, false),
            coalesce(p_lesson ->> 'source', 'manual'),
            cls,
            coalesce((p_lesson ->> 'show_feedback')::boolean, true))
    returning id into lid;
  else
    if not public.owns_lesson(lid) then raise exception 'not your lesson'; end if;
    if exists (select 1 from attempts t join assignments a on a.id = t.assignment_id where a.lesson_id = lid)
       and exists (select 1 from lessons where id = lid
                   and (youtube_id is distinct from yt or video_url is distinct from vurl)) then
      raise exception 'students have started this lesson, so the video cannot be changed. Make a new lesson instead.';
    end if;
    update lessons set
      title = p_lesson ->> 'title',
      subject = coalesce(p_lesson ->> 'subject', subject),
      youtube_id = yt,
      video_url = vurl,
      duration_s = dur,
      require_fullscreen = coalesce((p_lesson ->> 'require_fullscreen')::boolean, true),
      ai_grade_short = coalesce((p_lesson ->> 'ai_grade_short')::boolean, false),
      shared = coalesce((p_lesson ->> 'shared')::boolean, shared),
      class_id = case when p_lesson ? 'class_id' then cls else class_id end,
      show_feedback = coalesce((p_lesson ->> 'show_feedback')::boolean, show_feedback)
    where id = lid;
  end if;

  for q in select * from jsonb_array_elements(p_questions) loop
    qid := nullif(q ->> 'id', '')::uuid;
    if qid is not null then
      if not exists (select 1 from questions where id = qid and lesson_id = lid) then
        raise exception 'question % is not in this lesson', qid;
      end if;
      keep := keep || qid;
    end if;
  end loop;

  if exists (select 1 from questions x where x.lesson_id = lid and x.id <> all (keep)
             and exists (select 1 from answers a where a.question_id = x.id)) then
    raise exception 'students already answered a question you removed. Edit it instead of deleting it.';
  end if;
  delete from questions where lesson_id = lid and id <> all (keep);

  for q in select * from jsonb_array_elements(p_questions) loop
    if (q ->> 'at_s')::numeric > dur then
      raise exception 'question at %s is past the end of the video', (q ->> 'at_s');
    end if;
    qid := nullif(q ->> 'id', '')::uuid;
    rub := case when q ->> 'kind' = 'short' then btrim(coalesce(q ->> 'rubric', '')) else '' end;
    if length(rub) > 1000 then raise exception 'expected answers can be at most 1000 characters'; end if;
    keyset := case when q ->> 'kind' = 'multi' then
      (select array_agg(distinct x::int order by x::int) from jsonb_array_elements_text(coalesce(q -> 'correct_indexes', '[]')) x) end;
    if q ->> 'kind' = 'multi' and keyset is null then raise exception 'pick at least one right answer for every multi-select question'; end if;
    if qid is null then
      insert into questions (lesson_id, at_s, kind, prompt, choices, correct_index, correct_indexes, position, rubric)
      values (lid, (q ->> 'at_s')::numeric, q ->> 'kind', q ->> 'prompt',
              case when q ->> 'kind' in ('mc', 'multi') then q -> 'choices' end,
              case when q ->> 'kind' = 'mc' then (q ->> 'correct_index')::int end, keyset, pos, rub);
    else
      select * into old from questions where id = qid;
      if old.kind <> q ->> 'kind' and exists (select 1 from answers where question_id = qid) then
        raise exception 'students already answered "%", so its question type cannot change', left(old.prompt, 60);
      end if;
      update questions set
        at_s = (q ->> 'at_s')::numeric, kind = q ->> 'kind', prompt = q ->> 'prompt',
        choices = case when q ->> 'kind' in ('mc', 'multi') then q -> 'choices' end,
        correct_index = case when q ->> 'kind' = 'mc' then (q ->> 'correct_index')::int end,
        correct_indexes = keyset,
        position = pos,
        rubric = rub
      where id = qid;
      if (old.kind = 'mc' and old.correct_index is distinct from (q ->> 'correct_index')::int)
         or (old.kind = 'multi' and old.correct_indexes is distinct from keyset) then
        rekeyed := rekeyed || qid;
      end if;
      if old.rubric is distinct from rub or old.prompt is distinct from q ->> 'prompt' then
        update answers set ai_checked_at = null, ai_reason = null, ai_model = null
          where question_id = qid and is_correct is null and graded_by is null;
      end if;
    end if;
    pos := pos + 1;
  end loop;

  if array_length(rekeyed, 1) > 0 then
    update answers x set is_correct = case q2.kind
        when 'mc' then x.response::int = q2.correct_index
        else public.parse_choice_set(x.response) = q2.correct_indexes end
      from questions q2
      where q2.id = x.question_id and x.question_id = any (rekeyed) and x.graded_by = 'auto';
    update attempts t set score = public.compute_score(t.id)
      from assignments a
      where a.id = t.assignment_id and a.lesson_id = lid and t.finished_at is not null;
  end if;

  -- Notes: not graded and nothing points at them, so replace them all (when the caller sent its notes).
  if p_lesson ? 'notes' then
  delete from lesson_notes where lesson_id = lid;
  insert into lesson_notes (lesson_id, at_s, body, position)
    select lid, (n ->> 'at_s')::numeric, btrim(n ->> 'body'), (ord - 1)::int
    from jsonb_array_elements(notes) with ordinality as e(n, ord);
  if exists (select 1 from lesson_notes where lesson_id = lid and at_s > dur) then
    raise exception 'a note is past the end of the video';
  end if;
  end if;

  return lid;
end $$;


-- ---------------------------------------------------------------- get_student_lesson

-- Same as 20261201000100 plus video_url.
create or replace function public.get_student_lesson(p_assignment uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a assignments; l lessons; t attempts;
begin
  select * into a from assignments where id = p_assignment;
  if a.id is null or not public.enrolled_in(a.class_id) then raise exception 'not assigned to you'; end if;
  select * into l from lessons where id = a.lesson_id;
  insert into attempts (assignment_id, student_id) values (a.id, auth.uid())
    on conflict (assignment_id, student_id) do update set updated_at = attempts.updated_at
    returning * into t;
  return jsonb_build_object(
    'attempt_id', t.id,
    'title', l.title,
    'youtube_id', l.youtube_id,
    'video_url', l.video_url,
    'duration_s', l.duration_s,
    'require_fullscreen', l.require_fullscreen,
    'show_feedback', l.show_feedback,
    'max_watched_s', t.max_watched_s,
    'last_pos_s', t.last_pos_s,
    'finished_at', t.finished_at,
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'at_s', n.at_s, 'body', n.body) order by n.at_s, n.position)
      from lesson_notes n where n.lesson_id = l.id), '[]'::jsonb),
    'questions', coalesce((
      select jsonb_agg(
        case when x.answered or t.max_watched_s + 1 >= x.at_s
          then jsonb_build_object('id', x.id, 'at_s', x.at_s, 'kind', x.kind, 'prompt', x.prompt, 'choices', x.choices,
                                  'answered', x.answered, 'locked', false)
          else jsonb_build_object('id', x.id, 'at_s', x.at_s, 'kind', x.kind, 'answered', false, 'locked', true)
        end
        order by x.at_s, x.position)
      from (
        select q.*, exists (select 1 from answers y where y.attempt_id = t.id and y.question_id = q.id) as answered
        from questions q where q.lesson_id = l.id
      ) x), '[]'::jsonb));
end $$;

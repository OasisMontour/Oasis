-- Flashcards: decks of term / definition cards that students study on their own. Teachers make decks and
-- open them to their classes; students can make their own decks too (word filter, like student game sets).
-- Study tools run in the browser (flip, Learn, Match, practice test); what has to last is saved here:
--   flash_progress    per student per card: spaced-review box (0-5), when it's due next, star, counts
--   flash_deck_stats  per student per deck: best Match time and best test score
--
-- Cards aren't secret (students are meant to study them), so students can read every card of a deck that is
-- theirs or open to one of their classes. Nobody else's progress is readable, except a teacher seeing the
-- progress of their own students on their own decks (flash_class_progress).
-- Tables have no direct client writes: everything goes through the functions below.

create table public.flash_decks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index flash_decks_owner on public.flash_decks (owner_id, updated_at desc);

create table public.flash_cards (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references public.flash_decks(id) on delete cascade,
  position int not null,
  term text not null check (length(term) between 1 and 300),
  definition text not null check (length(definition) between 1 and 1000),
  unique (deck_id, position)
);

create table public.flash_deck_classes (
  deck_id uuid not null references public.flash_decks(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  opened_at timestamptz not null default now(),
  primary key (deck_id, class_id)
);
create index flash_deck_classes_class on public.flash_deck_classes (class_id);

create table public.flash_progress (
  student_id uuid not null references public.profiles(id) on delete cascade,
  card_id uuid not null references public.flash_cards(id) on delete cascade,
  box int not null default 0 check (box between 0 and 5),
  due_at timestamptz not null default now(),
  reviews int not null default 0,
  correct int not null default 0,
  starred boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (student_id, card_id)
);
create index flash_progress_due on public.flash_progress (student_id, due_at);

create table public.flash_deck_stats (
  student_id uuid not null references public.profiles(id) on delete cascade,
  deck_id uuid not null references public.flash_decks(id) on delete cascade,
  best_match_ms int check (best_match_ms > 0),
  best_test int check (best_test between 0 and 100),
  primary key (student_id, deck_id)
);

alter table public.flash_decks enable row level security;
alter table public.flash_cards enable row level security;
alter table public.flash_deck_classes enable row level security;
alter table public.flash_progress enable row level security;
alter table public.flash_deck_stats enable row level security;
revoke all on public.flash_decks, public.flash_cards, public.flash_deck_classes, public.flash_progress, public.flash_deck_stats
  from public, anon, authenticated;

-- ---------------------------------------------------------------- who can see a deck

create function public.can_study_deck(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from flash_decks where id = d and owner_id = auth.uid())
      or exists (select 1 from flash_deck_classes dc where dc.deck_id = d and public.enrolled_in(dc.class_id))
$$;

grant select on public.flash_decks, public.flash_cards, public.flash_progress, public.flash_deck_stats to authenticated;
grant select on public.flash_deck_classes to authenticated;
create policy flash_decks_read on public.flash_decks for select using (public.can_study_deck(id));
create policy flash_cards_read on public.flash_cards for select using (public.can_study_deck(deck_id));
create policy flash_deck_classes_read on public.flash_deck_classes for select using (
  exists (select 1 from flash_decks d where d.id = deck_id and d.owner_id = auth.uid()) or public.enrolled_in(class_id));
create policy flash_progress_own on public.flash_progress for select using (student_id = auth.uid());
create policy flash_deck_stats_own on public.flash_deck_stats for select using (student_id = auth.uid());

-- ---------------------------------------------------------------- decks

create function public.save_flash_deck(p_deck jsonb, p_cards jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  did uuid := nullif(p_deck ->> 'id', '')::uuid;
  t text := btrim(coalesce(p_deck ->> 'title', ''));
  c jsonb;
  n int := 0;
  v_term text;
  v_def text;
  student boolean;
  keep uuid[] := '{}';
  cid uuid;
begin
  if (select role from profiles where id = auth.uid()) is null then raise exception 'sign in first'; end if;
  if t = '' or length(t) > 120 then raise exception 'give the deck a title (up to 120 characters)'; end if;
  if jsonb_typeof(p_cards) is distinct from 'array' then raise exception 'cards must be an array'; end if;
  if jsonb_array_length(p_cards) = 0 then raise exception 'add at least one card'; end if;
  if jsonb_array_length(p_cards) > 300 then raise exception 'too many cards (max 300)'; end if;
  student := not public.is_teacher();
  if student and not (public.game_text_ok(t) and public.game_text_ok(p_cards::text)) then
    raise exception 'please keep it school-appropriate: remove the bad language and try again';
  end if;
  if did is null then
    if student and (select count(*) from flash_decks where owner_id = auth.uid()) >= 50 then
      raise exception 'you have 50 decks already. Delete one to make a new one';
    end if;
    insert into flash_decks (owner_id, title) values (auth.uid(), t) returning id into did;
  else
    if not exists (select 1 from flash_decks where id = did and owner_id = auth.uid()) then raise exception 'not your deck'; end if;
    update flash_decks set title = t, updated_at = now() where id = did;
  end if;
  -- Cards keep their id (and so everyone's progress on them) when they're edited in place.
  update flash_cards set position = -position - 1 where deck_id = did;
  for c in select * from jsonb_array_elements(p_cards) loop
    n := n + 1;
    v_term := btrim(coalesce(c ->> 'term', ''));
    v_def := btrim(coalesce(c ->> 'definition', ''));
    if v_term = '' or v_def = '' then raise exception 'card %: fill in both sides', n; end if;
    if length(v_term) > 300 or length(v_def) > 1000 then raise exception 'card %: too long', n; end if;
    cid := nullif(c ->> 'id', '')::uuid;
    if cid is not null and exists (select 1 from flash_cards where id = cid and deck_id = did) and not cid = any(keep) then
      update flash_cards set position = n, term = v_term, definition = v_def where id = cid;
    else
      insert into flash_cards (deck_id, position, term, definition) values (did, n, v_term, v_def) returning id into cid;
    end if;
    keep := keep || cid;
  end loop;
  delete from flash_cards where deck_id = did and not id = any(keep);
  return did;
end $$;

create function public.delete_flash_deck(p_deck uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from flash_decks where id = p_deck and owner_id = auth.uid()) then raise exception 'not your deck'; end if;
  delete from flash_decks where id = p_deck;
end $$;

-- Teachers open their own decks to their own classes.
create function public.set_flash_deck_class(p_deck uuid, p_class uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception 'teachers only'; end if;
  if not exists (select 1 from flash_decks where id = p_deck and owner_id = auth.uid()) then raise exception 'not your deck'; end if;
  if not public.teaches_class(p_class) then raise exception 'that class is not one of yours'; end if;
  if p_on then
    insert into flash_deck_classes (deck_id, class_id) values (p_deck, p_class) on conflict do nothing;
  else
    delete from flash_deck_classes where deck_id = p_deck and class_id = p_class;
  end if;
end $$;

-- ---------------------------------------------------------------- studying

-- Spaced review: a right answer moves the card up a box and pushes its next review out
-- (box 1: tomorrow, 2: 3 days, 3: a week, 4: two weeks, 5: a month). A wrong one sends it back to box 0, due now.
create function public.flash_interval(box int) returns interval
language sql immutable as $$
  select (array[interval '0', interval '1 day', interval '3 days', interval '7 days', interval '14 days', interval '30 days'])[box + 1]
$$;

create function public.flash_review(p_card uuid, p_correct boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d uuid;
  b int;
  pr flash_progress;
begin
  select deck_id into d from flash_cards where id = p_card;
  if d is null or not public.can_study_deck(d) then raise exception 'no such card'; end if;
  select box into b from flash_progress where student_id = auth.uid() and card_id = p_card;
  b := case when p_correct then least(5, coalesce(b, 0) + 1) else 0 end;
  insert into flash_progress as fp (student_id, card_id, box, due_at, reviews, correct)
  values (auth.uid(), p_card, b, now() + public.flash_interval(b), 1, case when p_correct then 1 else 0 end)
  on conflict (student_id, card_id) do update
    set box = b, due_at = now() + public.flash_interval(b), reviews = fp.reviews + 1,
        correct = fp.correct + case when p_correct then 1 else 0 end, updated_at = now()
  returning * into pr;
  return jsonb_build_object('box', pr.box, 'due_at', pr.due_at);
end $$;

create function public.flash_star(p_card uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare d uuid;
begin
  select deck_id into d from flash_cards where id = p_card;
  if d is null or not public.can_study_deck(d) then raise exception 'no such card'; end if;
  insert into flash_progress as fp (student_id, card_id, starred, due_at) values (auth.uid(), p_card, p_on, now())
  on conflict (student_id, card_id) do update set starred = p_on, updated_at = now();
end $$;

-- Best Match time (lower is better) and best practice-test score (higher is better).
create function public.flash_record(p_deck uuid, p_match_ms int, p_test int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s flash_deck_stats;
begin
  if not public.can_study_deck(p_deck) then raise exception 'no such deck'; end if;
  if p_match_ms is not null and p_match_ms < 1500 then raise exception 'that match time is too fast to be real'; end if;
  if p_test is not null and p_test not between 0 and 100 then raise exception 'test score must be 0-100'; end if;
  insert into flash_deck_stats as st (student_id, deck_id, best_match_ms, best_test)
  values (auth.uid(), p_deck, p_match_ms, p_test)
  on conflict (student_id, deck_id) do update
    set best_match_ms = case when excluded.best_match_ms is null then st.best_match_ms
                             else least(coalesce(st.best_match_ms, excluded.best_match_ms), excluded.best_match_ms) end,
        best_test = greatest(st.best_test, excluded.best_test)
  returning * into s;
  return jsonb_build_object('best_match_ms', s.best_match_ms, 'best_test', s.best_test);
end $$;

-- The student's flashcards page: their decks and their classes' decks, with how many cards are due today.
create function public.my_flash_decks() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.mine desc, x.updated_at desc), '[]'::jsonb) from (
    select d.id, d.title, d.updated_at, d.owner_id = auth.uid() as mine,
      (select string_agg(distinct c.name, ', ') from flash_deck_classes dc join classes c on c.id = dc.class_id
        where dc.deck_id = d.id and public.enrolled_in(dc.class_id)) as class_names,
      (select count(*) from flash_cards fc where fc.deck_id = d.id) as cards,
      (select count(*) from flash_cards fc join flash_progress fp on fp.card_id = fc.id and fp.student_id = auth.uid()
        where fc.deck_id = d.id and fp.box >= 4) as mastered,
      (select count(*) from flash_cards fc join flash_progress fp on fp.card_id = fc.id and fp.student_id = auth.uid()
        where fc.deck_id = d.id and fp.reviews > 0 and fp.due_at <= now()) as due
    from flash_decks d
    where public.can_study_deck(d.id)
  ) x
$$;

-- Teachers: how each of their students is doing on one of their decks (cards studied, mastered, due).
create function public.flash_class_progress(p_deck uuid, p_class uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from flash_decks where id = p_deck and owner_id = auth.uid()) then raise exception 'not your deck'; end if;
  if not public.teaches_class(p_class) then raise exception 'that class is not one of yours'; end if;
  return (select coalesce(jsonb_agg(r order by r.name), '[]'::jsonb) from (
    select p.name, p.email,
      count(fp.card_id) filter (where fp.reviews > 0) as studied,
      count(fp.card_id) filter (where fp.box >= 4) as mastered,
      count(fp.card_id) filter (where fp.reviews > 0 and fp.due_at <= now()) as due,
      max(fp.updated_at) as last
    from enrollments e
    join profiles p on p.id = e.student_id
    left join flash_progress fp on fp.student_id = e.student_id
      and fp.card_id in (select id from flash_cards where deck_id = p_deck)
    where e.class_id = p_class
    group by p.id, p.name, p.email) r);
end $$;

revoke all on function public.flash_interval(int) from public, anon, authenticated;
-- RLS policies call can_study_deck as the signed-in user, so they need to be able to run it. It only answers
-- "can I study this deck?" about the caller.
revoke all on function public.can_study_deck(uuid) from public, anon;
grant execute on function public.can_study_deck(uuid) to authenticated;
revoke all on function public.save_flash_deck(jsonb, jsonb), public.delete_flash_deck(uuid), public.set_flash_deck_class(uuid, uuid, boolean),
  public.flash_review(uuid, boolean), public.flash_star(uuid, boolean), public.flash_record(uuid, int, int), public.my_flash_decks(),
  public.flash_class_progress(uuid, uuid) from public, anon;
grant execute on function public.save_flash_deck(jsonb, jsonb), public.delete_flash_deck(uuid), public.set_flash_deck_class(uuid, uuid, boolean),
  public.flash_review(uuid, boolean), public.flash_star(uuid, boolean), public.flash_record(uuid, int, int), public.my_flash_decks(),
  public.flash_class_progress(uuid, uuid) to authenticated;

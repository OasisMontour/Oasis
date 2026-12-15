-- Learn first, then play: games unlock at 95% on the latest assignment (20261215000000_game_unlock.sql).
-- Fixtures: teacher a1 teaches class ...0001 with students b1, b2; b3 is in no class; a2 is another teacher.
\set ON_ERROR_STOP on
\set QUIET on

begin;
-- Everything below is rolled back at the end, so other test files see the fixtures as they were.
insert into lessons (id, teacher_id, title, youtube_id, duration_s) values
  ('20000000-0000-0000-0000-000000000521', '00000000-0000-0000-0000-0000000000a1', 'Unlock lesson one', 'dQw4w9WgXcQ', 100),
  ('20000000-0000-0000-0000-000000000522', '00000000-0000-0000-0000-0000000000a1', 'Unlock lesson two', 'dQw4w9WgXcQ', 100),
  ('20000000-0000-0000-0000-000000000523', '00000000-0000-0000-0000-0000000000a1', 'Unlock draft', 'dQw4w9WgXcQ', 100);
insert into assignments (id, lesson_id, class_id, created_at) values
  ('40000000-0000-0000-0000-000000000521', '20000000-0000-0000-0000-000000000521', '10000000-0000-0000-0000-000000000001', now() + interval '1 day');
insert into game_sets (id, owner_id, title) values
  ('70000000-0000-0000-0000-000000000521', '00000000-0000-0000-0000-0000000000b1', 'B1 set'),
  ('70000000-0000-0000-0000-000000000522', '00000000-0000-0000-0000-0000000000a1', 'A1 set');
insert into game_questions (set_id, position, prompt, choices, correct_index, time_limit_s)
select id, 1, 'Q', '["a","b"]', 0, 20 from game_sets where id in ('70000000-0000-0000-0000-000000000521', '70000000-0000-0000-0000-000000000522');
update classes set game_unlock_score = 95 where id = '10000000-0000-0000-0000-000000000001';

set local role authenticated;

-- ---------------------------------------------------------------- locked until the latest assignment is done
select tests.become('00000000-0000-0000-0000-0000000000b1');
select my_game_unlock() as st \gset
select tests.ok(not (:'st'::jsonb ->> 'unlocked')::boolean, 'locked while the latest assignment is not done');
select tests.ok((:'st'::jsonb ->> 'title') = 'Unlock lesson one' and (:'st'::jsonb ->> 'need')::int = 95
  and (:'st'::jsonb ->> 'class_name') = 'Period 3 Business', 'says which assignment and what score it needs');
select tests.ok(tests.throws($$select create_game('70000000-0000-0000-0000-000000000521', null, 'race')$$), 'a locked student cannot host');

-- A teacher's live game for the class stays open; another student's game does not.
select tests.become('00000000-0000-0000-0000-0000000000a1');
select create_game('70000000-0000-0000-0000-000000000522', '10000000-0000-0000-0000-000000000001', 'race') ->> 'code' as tcode \gset
select tests.become('00000000-0000-0000-0000-0000000000b3');
select tests.ok((my_game_unlock() ->> 'unlocked')::boolean, 'a student with no assignments is unlocked');
select save_game_set('{"title":"B3 set"}', '[{"prompt":"q","choices":["a","b"],"correct_index":0}]') as b3set \gset
select create_game(:'b3set', null, 'race') ->> 'code' as scode \gset
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(join_game(:'tcode') is not null, 'a locked student can still join their teacher''s live class game');
select tests.ok(tests.throws($$select join_game('$$ || :'scode' || $$')$$), 'but not a game another student hosts');

-- ---------------------------------------------------------------- scores
reset role;
insert into attempts (assignment_id, student_id, finished_at, score)
  values ('40000000-0000-0000-0000-000000000521', '00000000-0000-0000-0000-0000000000b1', now(), 90);
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(not (my_game_unlock() ->> 'unlocked')::boolean and (my_game_unlock() ->> 'score')::int = 90, '90% is not enough');
reset role;
update attempts set score = 95 where assignment_id = '40000000-0000-0000-0000-000000000521' and student_id = '00000000-0000-0000-0000-0000000000b1';
set local role authenticated;
select tests.ok((my_game_unlock() ->> 'unlocked')::boolean, '95% unlocks games');
select tests.ok(join_game(:'scode') is not null, 'and the student can join other students'' games');
select tests.ok((create_game('70000000-0000-0000-0000-000000000521', null, 'race') ->> 'code') ~ '^[0-9]{6}$', 'and host their own');

reset role;
update attempts set score = null where assignment_id = '40000000-0000-0000-0000-000000000521' and student_id = '00000000-0000-0000-0000-0000000000b1';
set local role authenticated;
select tests.ok(not (my_game_unlock() ->> 'unlocked')::boolean and (my_game_unlock() ->> 'finished')::boolean,
  'finished but waiting for the teacher to grade: still locked');

-- ---------------------------------------------------------------- a new assignment locks again; drafts don't count
reset role;
update attempts set score = 100 where assignment_id = '40000000-0000-0000-0000-000000000521' and student_id = '00000000-0000-0000-0000-0000000000b1';
insert into assignments (id, lesson_id, class_id, created_at, google_coursework_state) values
  ('40000000-0000-0000-0000-000000000523', '20000000-0000-0000-0000-000000000523', '10000000-0000-0000-0000-000000000001', now() + interval '2 days', 'DRAFT');
set local role authenticated;
select tests.ok((my_game_unlock() ->> 'unlocked')::boolean, 'an unpublished Classroom draft does not count');
reset role;
insert into assignments (id, lesson_id, class_id, created_at) values
  ('40000000-0000-0000-0000-000000000522', '20000000-0000-0000-0000-000000000522', '10000000-0000-0000-0000-000000000001', now() + interval '3 days');
set local role authenticated;
select tests.ok(not (my_game_unlock() ->> 'unlocked')::boolean and (my_game_unlock() ->> 'title') = 'Unlock lesson two',
  'a new assignment locks games again until it is done');

-- ---------------------------------------------------------------- teachers choose the score
select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok(tests.throws($$select set_game_unlock_score('10000000-0000-0000-0000-000000000001', 0)$$), 'another teacher cannot change it');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(tests.throws($$select set_game_unlock_score('10000000-0000-0000-0000-000000000001', 101)$$), 'score must be 0-100');
select set_game_unlock_score('10000000-0000-0000-0000-000000000001', 0);
select tests.ok((my_game_unlock() ->> 'unlocked')::boolean, 'teachers are never locked');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok((my_game_unlock() ->> 'unlocked')::boolean, '0 turns the rule off for the class');
select tests.ok(tests.throws($$select set_game_unlock_score('10000000-0000-0000-0000-000000000001', 50)$$), 'students cannot change it');

-- ---------------------------------------------------------------- the rule can't be read or skipped directly
select tests.ok(tests.throws($$select game_unlock_state('00000000-0000-0000-0000-0000000000b2')$$), 'cannot check another student''s status');
select tests.ok(tests.throws($$select games_unlocked()$$), 'internal helper is not callable');
select tests.ok(tests.throws($$update classes set game_unlock_score = 0$$), 'class setting is not writable directly');
rollback;

\echo 'ALL GAME UNLOCK TESTS PASSED'

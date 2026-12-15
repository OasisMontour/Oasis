-- Teacher library: publish, copy, join as co-editor, and what co-editors can and can't see.
-- Fixtures: teacher a1 teaches class ...0001 with students b1, b2; a2 is another teacher; b3 is a student.
\set ON_ERROR_STOP on
\set QUIET on

-- A class for teacher a2, with student b3, so we can check that results stay apart.
insert into classes (id, teacher_id, name, google_course_id) values ('10000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2', 'Lib class', 'gc-lib');
insert into enrollments (class_id, student_id) values ('10000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b3');

begin;
set local role authenticated;

-- a1 makes a lesson and a set.
select tests.become('00000000-0000-0000-0000-0000000000a1');
select save_lesson('{"title":"Lib lesson","youtube_id":"dQw4w9WgXcQ","duration_s":100,"class_id":"10000000-0000-0000-0000-000000000001"}',
  '[{"at_s":5,"kind":"mc","prompt":"Pick B","choices":["A","B"],"correct_index":1}]') as lesson \gset
select save_game_set('{"title":"Lib set"}', '[{"prompt":"2+2?","choices":["3","4"],"correct_index":1}]') as sid \gset
insert into assignments (id, lesson_id, class_id) values ('40000000-0000-0000-0000-0000000000c1', :'lesson', '10000000-0000-0000-0000-000000000001');

-- Not published yet: a2 can't see or join.
select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok(not exists (select 1 from jsonb_array_elements(library_list() -> 'shared') x where x ->> 'id' = :'lesson'), 'unpublished lesson is not in the library');
select tests.ok(tests.throws(format($$select library_join('lesson', %L)$$, :'lesson')), 'cannot join an unpublished lesson');
select tests.ok(tests.throws(format($$select library_publish('lesson', %L, true, true)$$, :'lesson')), 'only the owner publishes');

-- a1 publishes: the lesson copy-only, the set open to co-editors.
select tests.become('00000000-0000-0000-0000-0000000000a1');
select library_publish('lesson', :'lesson', true, false);
select library_publish('set', :'sid', true, true);
select tests.ok((select shared and not allow_join from lessons where id = :'lesson'), 'lesson published, copy only');

select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok(exists (select 1 from jsonb_array_elements(library_list() -> 'shared') x where x ->> 'id' = :'lesson' and x ->> 'owner' is not null), 'published lesson is listed with its owner');
select tests.ok((select count(*) from game_questions where set_id = :'sid') = 1, 'teachers can preview a published set');
select tests.ok(tests.throws(format($$select library_join('lesson', %L)$$, :'lesson')), 'copy-only lesson cannot be joined');
select tests.ok(tests.throws(format($$select save_game_set(jsonb_build_object('id', %L, 'title', 'Hijack'), '[]')$$, :'sid')), 'cannot edit a published set before joining');
select copy_game_set(:'sid') as copy \gset
select tests.ok((select owner_id from game_sets where id = :'copy') = auth.uid() and (select count(*) from game_questions where set_id = :'copy') = 1, 'copy goes into my account with its questions');

-- Join the set and edit it.
select library_join('set', :'sid');
select save_game_set(jsonb_build_object('id', :'sid', 'title', 'Lib set v2'), '[{"prompt":"2+3?","choices":["5","6"],"correct_index":0}]');
select tests.ok((select title from game_sets where id = :'sid') = 'Lib set v2', 'co-editor edits are saved');
select tests.ok(tests.throws(format($$select delete_game_set(%L)$$, :'sid')), 'co-editor cannot delete the set');
select tests.ok(tests.throws(format($$select library_publish('set', %L, false, false)$$, :'sid')), 'co-editor cannot unpublish');

-- Lesson co-editing: a1 opens it to co-editors, a2 joins.
select tests.become('00000000-0000-0000-0000-0000000000a1');
select library_publish('lesson', :'lesson', true, true);
select tests.become('00000000-0000-0000-0000-0000000000a2');
select library_join('lesson', :'lesson');
select tests.ok((select count(*) from questions where lesson_id = :'lesson') = 1, 'co-editor reads the questions');
select save_lesson(jsonb_build_object('id', :'lesson', 'title', 'Lib lesson v2', 'youtube_id', 'dQw4w9WgXcQ', 'duration_s', 100,
  'class_id', '10000000-0000-0000-0000-0000000000c2', 'shared', false),
  '[{"at_s":5,"kind":"mc","prompt":"Pick B","choices":["A","B"],"correct_index":1},{"at_s":9,"kind":"short","prompt":"Why?"}]');
select tests.ok((select title from lessons where id = :'lesson') = 'Lib lesson v2', 'co-editor saved the lesson');
select tests.ok((select class_id from lessons where id = :'lesson') = '10000000-0000-0000-0000-000000000001'
  and (select shared from lessons where id = :'lesson'), 'co-editor cannot move the lesson to their class or unpublish it');
-- The co-editor assigns it to their own class, never to a1's.
insert into assignments (id, lesson_id, class_id) values ('40000000-0000-0000-0000-0000000000c2', :'lesson', '10000000-0000-0000-0000-0000000000c2');
select tests.ok(tests.throws(format($$insert into assignments (lesson_id, class_id) values (%L, '10000000-0000-0000-0000-000000000001')$$, :'lesson')), 'co-editor cannot assign to the owner''s class');
select tests.ok((select count(*) from assignments where lesson_id = :'lesson') = 1, 'co-editor sees only their own class''s assignment');
commit;

-- Students answer in both classes.
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
select get_student_lesson('40000000-0000-0000-0000-0000000000c1') is not null;
select tests.become('00000000-0000-0000-0000-0000000000b3');
select get_student_lesson('40000000-0000-0000-0000-0000000000c2') is not null;

select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok((select count(*) from attempts) = 1, 'co-editor sees only their own students'' attempts');
select tests.ok(not exists (select 1 from profiles where id = '00000000-0000-0000-0000-0000000000b1'), 'co-editor cannot see the owner''s students');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(not exists (select 1 from attempts a join assignments s on s.id = a.assignment_id where s.class_id = '10000000-0000-0000-0000-0000000000c2'),
  'owner cannot see the co-editor''s students');
select tests.ok(tests.throws(format($$delete from lessons where id = %L$$, :'lesson')), 'owner cannot delete a lesson another teacher assigned');
select tests.ok(exists (select 1 from jsonb_array_elements(library_list() -> 'mine') x where x ->> 'id' = :'lesson'
  and jsonb_array_length(x -> 'editors') = 1), 'owner sees who joined');

-- The owner removes the co-editor; the co-editor loses edit access.
select library_remove_editor('set', :'sid', '00000000-0000-0000-0000-0000000000a2');
select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok(tests.throws(format($$select save_game_set(jsonb_build_object('id', %L, 'title', 'After'), '[]')$$, :'sid')), 'removed co-editor cannot edit');
select library_remove_editor('lesson', :'lesson');
select tests.ok(tests.throws(format($$select save_lesson(jsonb_build_object('id', %L, 'title', 'After', 'youtube_id', 'dQw4w9WgXcQ', 'duration_s', 100), '[]')$$, :'lesson')), 'co-editor can leave, and then cannot edit');

-- Students can't use the library.
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(tests.throws($$select library_list()$$), 'students cannot open the library');
select tests.ok(tests.throws(format($$select copy_game_set(%L)$$, :'sid')), 'students cannot copy library sets');
rollback;

delete from enrollments where class_id = '10000000-0000-0000-0000-0000000000c2';
delete from classes where id = '10000000-0000-0000-0000-0000000000c2';
\echo ALL TEACHER LIBRARY TESTS PASSED

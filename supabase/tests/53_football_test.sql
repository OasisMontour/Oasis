-- Dune League Football saves (20261215000100_football.sql).
-- Fixtures: teacher a1 teaches class ...0001 with students b1, b2; b3 is in no class.
\set ON_ERROR_STOP on
\set QUIET on

begin;
-- Rolled back at the end. b1's class gets a fresh assignment, so b1 is locked; b3 has none, so b3 is unlocked.
insert into lessons (id, teacher_id, title, youtube_id, duration_s) values
  ('20000000-0000-0000-0000-000000000531', '00000000-0000-0000-0000-0000000000a1', 'Football lock lesson', 'dQw4w9WgXcQ', 100);
insert into assignments (id, lesson_id, class_id, created_at) values
  ('40000000-0000-0000-0000-000000000531', '20000000-0000-0000-0000-000000000531', '10000000-0000-0000-0000-000000000001', now() + interval '10 days');
update classes set game_unlock_score = 95 where id = '10000000-0000-0000-0000-000000000001';

\set good '{"v":1,"team":{"name":"Sand Sharks","color":"#2f8fe2"},"year":1,"week":0,"results":[],"cups":0,"coins":120,"upgrades":{"arm":1,"hands":0,"speed":0,"line":0,"defense":0,"kick":0},"stats":{"games":1,"wins":1,"tds":2,"yards":140,"catches":9},"game":{"week":1,"me":7,"them":3,"drivesDone":2,"drive":{"los":25,"down":1,"toGo":10},"log":["td","opp3"]}}'

set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b3');
select tests.ok((football_state() -> 'save') = 'null'::jsonb, 'a new player has no save');
select tests.ok((football_state() -> 'unlock' ->> 'unlocked')::boolean, 'and is unlocked with no assignments');
select football_save(:'good');
select tests.ok((football_state() -> 'save' -> 'team' ->> 'name') = 'Sand Sharks', 'a save comes back');
select football_save(jsonb_set(:'good', '{coins}', '500'));
select tests.ok((football_state() -> 'save' ->> 'coins') = '500', 'saving again replaces it');

-- Bad saves are refused.
select tests.ok(tests.throws($$select football_save(jsonb_set('$$ || :'good' || $$', '{coins}', '99999999'))$$), 'coins over the cap');
select tests.ok(tests.throws($$select football_save(jsonb_set('$$ || :'good' || $$', '{upgrades,arm}', '6'))$$), 'upgrade over level 5');
select tests.ok(tests.throws($$select football_save(jsonb_set('$$ || :'good' || $$', '{v}', '2'))$$), 'unknown save version');
select tests.ok(tests.throws($$select football_save(jsonb_set('$$ || :'good' || $$', '{team,color}', '"red; x"'))$$), 'color must be #rrggbb');
select tests.ok(tests.throws($$select football_save(jsonb_set('$$ || :'good' || $$', '{team,name}', '""'))$$), 'team needs a name');
select tests.ok(tests.throws($$select football_save(jsonb_set('$$ || :'good' || $$', '{game,drive,down}', '5'))$$), 'down 1-4');
select tests.ok(tests.throws($$select football_save(jsonb_set('$$ || :'good' || $$', '{junk}', to_jsonb(repeat('x', 9000))))$$), 'saves have a size limit');
select tests.ok(tests.throws($$select football_save('[]')$$), 'not an object');

-- Locked students can look but not play.
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(not (football_state() -> 'unlock' ->> 'unlocked')::boolean, 'a student with an unfinished assignment is locked');
select tests.ok(tests.throws($$select football_save('$$ || :'good' || $$')$$), 'and cannot save a game');
select tests.ok((football_state() -> 'save') = 'null'::jsonb, 'and cannot see anyone else''s save');

-- Teachers don't play; nobody touches the table directly.
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(tests.throws($$select football_state()$$), 'teachers have no football save');
select tests.become('00000000-0000-0000-0000-0000000000b3');
select tests.ok(tests.throws($$select * from football_saves$$), 'the table is not readable directly');
select tests.ok(tests.throws($$select football_save_ok('{}')$$), 'the checker is internal');
select football_reset();
select tests.ok((football_state() -> 'save') = 'null'::jsonb, 'start over deletes the save');
rollback;

\echo 'ALL FOOTBALL TESTS PASSED'

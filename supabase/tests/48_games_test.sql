-- Class games: question sets, live hosting (race / teams / coins), joining, scoring, solo practice.
-- Fixtures: teacher a1 teaches class ...0001 with students b1, b2; b3 is not in it; a2 is another teacher.
\set ON_ERROR_STOP on
\set QUIET on
-- These tests are about the games themselves, so the learn-first rule (52_game_unlock_test.sql) is off here.
update classes set game_unlock_score = 0 where id = '10000000-0000-0000-0000-000000000001';

select tests.ok(game_display_name('Maria  de la Cruz') = 'Maria C.', 'display name: first name + last initial');
select tests.ok(game_display_name('Prince') = 'Prince', 'display name: single name');
select tests.ok(game_display_name('  ') = 'Player', 'display name: blank');
select tests.ok(game_points(true, 0, 20) = 1000 and game_points(true, 20000, 20) = 500 and game_points(true, 99999, 20) = 500
  and game_points(false, 0, 20) = 0 and game_points(true, 10000, 20) = 750, 'points: 500 for right + up to 500 for speed');

-- ---------------------------------------------------------------- sets
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000a1');
select save_game_set('{"title":"  Cells  "}',
  '[{"prompt":"Powerhouse of the cell?","choices":["Nucleus"," Mitochondria "],"correct_index":1,"time_limit_s":10},
    {"prompt":"Plants make food by…","choices":["Photosynthesis","Respiration","Digestion"],"correct_index":0}]') as sid \gset
select tests.ok((select title from game_sets where id = :'sid') = 'Cells', 'set saved with trimmed title');
select tests.ok((select choices from game_questions where set_id = :'sid' and position = 1) = '["Nucleus","Mitochondria"]', 'choices trimmed');
select tests.ok((select time_limit_s from game_questions where set_id = :'sid' and position = 2) = 20, 'time limit defaults to 20s');
select tests.ok(tests.throws($$select save_game_set('{"title":"x"}', '[{"prompt":"q","choices":["a"],"correct_index":0}]')$$), 'needs 2+ choices');
select tests.ok(tests.throws($$select save_game_set('{"title":"x"}', '[{"prompt":"q","choices":["a","b"],"correct_index":2}]')$$), 'right answer must be a choice');
select tests.ok(tests.throws($$select save_game_set('{"title":"x"}', '[{"prompt":"q","choices":["a",""],"correct_index":0}]')$$), 'no blank choices');
select tests.ok(tests.throws($$select save_game_set('{"title":"x"}', '[{"prompt":"q","choices":["a","b"],"correct_index":0,"time_limit_s":2}]')$$), 'time limit 5-120');
select tests.ok(tests.throws($$select save_game_set('{"title":""}', '[]')$$), 'needs a title');
select save_lesson('{"title":"Game source","youtube_id":"dQw4w9WgXcQ","duration_s":100}',
  '[{"at_s":5,"kind":"mc","prompt":"Pick B","choices":["A","B","C"],"correct_index":1},
    {"at_s":6,"kind":"multi","prompt":"Pick both","choices":["A","B"],"correct_indexes":[0,1]},
    {"at_s":7,"kind":"short","prompt":"Why?"}]') as lesson \gset
select game_set_from_lesson(:'lesson') as lsid \gset
select tests.ok((select count(*) from game_questions where set_id = :'lsid') = 1
  and (select correct_index from game_questions where set_id = :'lsid') = 1, 'set from lesson copies only multiple-choice questions, with the key');
select tests.ok((select title from game_sets where id = :'lsid') = 'Game source', 'set from lesson takes its title');
select tests.ok(tests.throws($$select create_game('$$ || :'sid' || $$', '10000000-0000-0000-0000-000000000099', 'race')$$), 'cannot host for a class you do not teach');
select tests.ok(tests.throws($$select create_game('$$ || :'sid' || $$', '10000000-0000-0000-0000-000000000001', 'teams')$$), 'teams mode needs a team count');
select tests.ok(tests.throws($$select create_game('$$ || :'sid' || $$', '10000000-0000-0000-0000-000000000001', 'tag')$$), 'unknown mode refused');
select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok((select count(*) from game_sets where id = :'sid') = 0, 'other teachers cannot see the set');
select tests.ok((select count(*) from game_questions where set_id = :'sid') = 0, 'or its questions');
select tests.ok(tests.throws($$select save_game_set('{"id":"$$ || :'sid' || $$","title":"mine now"}', '[]')$$), 'or edit it');
select tests.ok(tests.throws($$select delete_game_set('$$ || :'sid' || $$')$$), 'or delete it');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok((select count(*) from game_questions) = 0, 'students cannot read question sets (answer keys)');
select tests.ok(tests.throws($$select game_set_from_lesson('20000000-0000-0000-0000-000000000001')$$), 'students cannot copy lessons (answer keys)');
commit;

-- ---------------------------------------------------------------- live race
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000a1');
select create_game(:'sid', '10000000-0000-0000-0000-000000000001', 'race') as g \gset
select (:'g'::jsonb ->> 'id') as gid, (:'g'::jsonb ->> 'code') as code \gset
select tests.ok(:'code' ~ '^[0-9]{6}$', 'game has a 6-digit code');
select tests.become('00000000-0000-0000-0000-0000000000b3');
select tests.ok(tests.throws($$select join_game('$$ || :'code' || $$')$$), 'a student not in the class cannot join');
select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok(tests.throws($$select join_game('$$ || :'code' || $$')$$), 'teachers cannot join as players');
select tests.ok(tests.throws($$select game_host_state('$$ || :'gid' || $$')$$), 'another teacher cannot see the host screen');
select tests.ok(tests.throws($$select game_advance('$$ || :'gid' || $$')$$), 'or run the game');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(join_game(:'code') = :'gid'::uuid, 'class student joins with the code');
select tests.ok(join_game(' ' || :'code' || ' ') = :'gid'::uuid, 'joining twice is fine (spaces ignored)');
select tests.ok(tests.throws($$select join_game('000000x')$$), 'bad code refused');
select tests.ok(game_state(:'gid') ->> 'status' = 'lobby' and game_state(:'gid') -> 'question' = 'null'::jsonb, 'lobby shows no question');
select tests.ok(game_state(:'gid') -> 'me' ->> 'name' = 'Student O.', 'player shows as first name + initial');
select tests.ok(tests.throws($$select game_answer('$$ || :'gid' || $$', 0, 1)$$), 'cannot answer before the question starts');
select tests.become('00000000-0000-0000-0000-0000000000b2');
select join_game(:'code');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select game_advance(:'gid');
select tests.ok(game_host_state(:'gid') ->> 'status' = 'question' and (game_host_state(:'gid') -> 'question' ->> 'correct_index')::int = 1,
  'host sees the question and its answer');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(game_state(:'gid') -> 'question' ->> 'prompt' = 'Powerhouse of the cell?', 'student sees the question');
select tests.ok(game_state(:'gid') -> 'question' -> 'correct_index' = 'null'::jsonb, 'but not the answer while it is up');
select tests.ok(tests.throws($$select game_answer('$$ || :'gid' || $$', 0, 5)$$), 'answer must be one of the choices');
select tests.ok(tests.throws($$select game_answer('$$ || :'gid' || $$', 1, 0)$$), 'cannot answer a question that is not up');
select game_answer(:'gid', 0, 1);
select tests.ok(game_state(:'gid') -> 'my_answer' -> 'correct' = 'null'::jsonb, 'no right/wrong until the reveal (classmates could share)');
select tests.ok(tests.throws($$select game_answer('$$ || :'gid' || $$', 0, 0)$$), 'cannot change an answer');
select tests.ok((game_state(:'gid') -> 'me' ->> 'score')::int between 500 and 1000, 'right answer scores 500-1000');
select tests.become('00000000-0000-0000-0000-0000000000b2');
-- b2 answers late: wind the clock back past the 10s limit (+1s grace).
reset role;
update games set question_started_at = clock_timestamp() - interval '12 seconds' where id = :'gid';
set local role authenticated;
select tests.ok(tests.throws($$select game_answer('$$ || :'gid' || $$', 0, 1)$$), 'late answers are refused');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok((game_host_state(:'gid') ->> 'answered')::int = 1, 'host sees how many answered');
select game_advance(:'gid');
select tests.ok(game_host_state(:'gid') -> 'counts' = '[0, 1]', 'reveal shows how many picked each choice');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok((game_state(:'gid') -> 'question' ->> 'correct_index')::int = 1 and (game_state(:'gid') -> 'my_answer' ->> 'correct')::boolean,
  'after the reveal the student sees the answer and that they were right');
select tests.ok((game_state(:'gid') -> 'me' ->> 'rank')::int = 1 and jsonb_array_length(game_state(:'gid') -> 'board') = 2, 'leaderboard after reveal');
select tests.become('00000000-0000-0000-0000-0000000000b2');
select tests.ok(game_state(:'gid') -> 'my_answer' = 'null'::jsonb and (game_state(:'gid') -> 'me' ->> 'rank')::int = 2, 'no answer, ranked second');
select tests.ok(tests.throws($$select game_buy('$$ || :'gid' || $$', 'double')$$), 'no power-ups in a race');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select game_advance(:'gid', 'question', 0); -- stale: the host saw question 0, but it's already revealed
select tests.ok(game_host_state(:'gid') ->> 'status' = 'reveal' and (game_host_state(:'gid') ->> 'index')::int = 0, 'a stale advance does nothing');
select game_advance(:'gid'); -- question 2
select game_advance(:'gid'); -- reveal
select game_advance(:'gid'); -- end
select tests.ok(game_host_state(:'gid') ->> 'status' = 'done', 'game ends after the last question');
select game_remove_player(:'gid', '00000000-0000-0000-0000-0000000000b2');
select tests.ok(jsonb_array_length(game_host_state(:'gid') -> 'players') = 1, 'host can remove a player');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(tests.throws($$select join_game('$$ || :'code' || $$')$$), 'cannot join a game that ended');
commit;

-- ---------------------------------------------------------------- teams and coins
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000a1');
select (create_game(:'sid', '10000000-0000-0000-0000-000000000001', 'teams', 2) ->> 'code') as tcode \gset
select tests.become('00000000-0000-0000-0000-0000000000b1');
select join_game(:'tcode') as tgid \gset
select tests.become('00000000-0000-0000-0000-0000000000b2');
select join_game(:'tcode');
reset role;
select tests.ok((select count(distinct team) from game_players where game_id = :'tgid') = 2, 'players are spread across teams');
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(jsonb_array_length(game_host_state(:'tgid') -> 'teams') = 2, 'host sees team standings');
-- Starting a new game ends the teacher's previous one.
select (create_game(:'sid', '10000000-0000-0000-0000-000000000001', 'coins') -> 'code') #>> '{}' as ccode \gset
select tests.ok(game_host_state(:'tgid') ->> 'status' = 'done', 'starting a new game ends the old one');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select join_game(:'ccode') as cgid \gset
select tests.ok(tests.throws($$select game_buy('$$ || :'cgid' || $$', 'double')$$), 'cannot buy without coins');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select game_advance(:'cgid');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(tests.throws($$select game_buy('$$ || :'cgid' || $$', 'shield')$$), 'cannot buy while a question is up');
select game_answer(:'cgid', 0, 1);
select (game_state(:'cgid') -> 'me' ->> 'score')::int as c1 \gset
select tests.become('00000000-0000-0000-0000-0000000000a1');
select game_advance(:'cgid');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select game_buy(:'cgid', 'double');
select tests.ok((game_state(:'cgid') -> 'me' ->> 'score')::int = :c1 - 300 and (game_state(:'cgid') -> 'me' ->> 'double_next')::boolean,
  'buying Double costs 300 coins');
select tests.ok(tests.throws($$select game_buy('$$ || :'cgid' || $$', 'double')$$), 'cannot stack the same power-up');
select tests.ok(tests.throws($$select game_buy('$$ || :'cgid' || $$', 'laser')$$), 'unknown power-up refused');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select game_advance(:'cgid');
select tests.become('00000000-0000-0000-0000-0000000000b1');
reset role;
update games set question_started_at = clock_timestamp() - interval '20 seconds' where id = :'cgid'; -- slowest right answer: 500
set local role authenticated;
select game_answer(:'cgid', 1, 0);
select tests.ok((game_state(:'cgid') -> 'me' ->> 'score')::int = :c1 - 300 + (500 + 100) * 2,
  'coins: slow right answer 500 + streak bonus 100, doubled');
select tests.ok(not (game_state(:'cgid') -> 'me' ->> 'double_next')::boolean, 'Double is used up');
commit;

-- ---------------------------------------------------------------- solo practice
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(tests.throws($$select solo_start('$$ || :'sid' || $$')$$), 'cannot practice a set that is not open');
select tests.ok(practice_sets() = '[]', 'no practice sets yet');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(tests.throws($$select set_game_practice('$$ || :'sid' || $$', '10000000-0000-0000-0000-000000000099', true)$$), 'only for your own classes');
select set_game_practice(:'sid', '10000000-0000-0000-0000-000000000001', true);
select tests.become('00000000-0000-0000-0000-0000000000b3');
select tests.ok(practice_sets() = '[]' and tests.throws($$select solo_start('$$ || :'sid' || $$')$$), 'students outside the class cannot practice it');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(jsonb_array_length(practice_sets()) = 1, 'class students see the practice set');
select solo_start(:'sid') as run \gset
select (:'run'::jsonb ->> 'run_id') as rid \gset
select tests.ok(:'run'::jsonb -> 'question' -> 'correct_index' is null, 'practice question comes without its answer');
select tests.ok(tests.throws($$select solo_answer('$$ || :'rid' || $$', 1, 0)$$), 'must answer the current question');
select tests.ok((solo_answer(:'rid', 0, 0) ->> 'correct_index')::int = 1, 'after answering, practice shows the right answer');
select tests.ok(tests.throws($$select solo_answer('$$ || :'rid' || $$', 0, 1)$$), 'cannot re-answer for a better score');
select tests.ok((solo_answer(:'rid', 1, 0) ->> 'done')::boolean, 'run finishes after the last question');
reset role;
select tests.ok((select correct from solo_runs where id = :'rid') = 1, 'one right of two');
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.become('00000000-0000-0000-0000-0000000000b2');
select tests.ok(tests.throws($$select solo_answer('$$ || :'rid' || $$', 0, 1)$$), 'cannot answer someone else''s run');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(jsonb_array_length(practice_results(:'sid')) = 1 and (practice_results(:'sid') -> 0 ->> 'best_right')::int = 1,
  'teacher sees practice results');
select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok(tests.throws($$select practice_results('$$ || :'sid' || $$')$$), 'other teachers cannot');
commit;

-- ---------------------------------------------------------------- students make sets and host
select tests.ok(game_text_ok('Plants make food by photosynthesis') and game_text_ok('барсука') and game_text_ok('putamen and cono')
  and game_text_ok('Moby Dick') and game_text_ok('fire retardant'), 'word filter lets normal school words through');
select tests.ok(not game_text_ok('what the fuck') and not game_text_ok('Shit!') and not game_text_ok('ты сука')
  and not game_text_ok('pendejo'), 'word filter catches swearing (English, Spanish, Russian)');
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
select save_game_set('{"title":"My quiz"}', '[{"prompt":"2+2?","choices":["3","4"],"correct_index":1}]') as ssid \gset
select tests.ok((select count(*) from game_questions where set_id = :'ssid') = 1, 'a student can make a set and read it back');
select tests.ok(tests.throws($$select save_game_set('{"title":"oh shit"}', '[{"prompt":"q","choices":["a","b"],"correct_index":0}]')$$), 'students'' titles are filtered');
select tests.ok(tests.throws($$select save_game_set('{"title":"ok"}', '[{"prompt":"q","choices":["a","fuck"],"correct_index":0}]')$$), 'and their choices');
select tests.ok(tests.throws($$select set_game_practice('$$ || :'ssid' || $$', '10000000-0000-0000-0000-000000000001', true)$$), 'students cannot open practice in a class');
select tests.become('00000000-0000-0000-0000-0000000000b2');
select tests.ok((select count(*) from game_sets where id = :'ssid') = 0, 'other students cannot see it');
select tests.ok(tests.throws($$select create_game('$$ || :'ssid' || $$', null, 'race')$$), 'or host it');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select create_game(:'ssid', '10000000-0000-0000-0000-000000000001', 'race') as sg \gset
select (:'sg'::jsonb ->> 'id') as sgid, (:'sg'::jsonb ->> 'code') as scode \gset
select tests.ok(tests.throws($$select join_game('$$ || :'scode' || $$')$$), 'the host cannot play in their own game');
select tests.ok(game_host_state(:'sgid') ->> 'status' = 'lobby', 'the student host sees the host screen');
select tests.become('00000000-0000-0000-0000-0000000000b3');
select tests.ok(join_game(:'scode') = :'sgid'::uuid, 'a student from another class can join a student-hosted game');
select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok(tests.throws($$select join_game('$$ || :'scode' || $$')$$), 'teachers still cannot join as players');
select tests.ok(tests.throws($$select game_host_state('$$ || :'sgid' || $$')$$), 'nobody else can run it');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select game_advance(:'sgid');
select tests.become('00000000-0000-0000-0000-0000000000b3');
select game_answer(:'sgid', 0, 1);
select tests.become('00000000-0000-0000-0000-0000000000b1');
select game_advance(:'sgid');
select tests.ok((game_host_state(:'sgid') -> 'board' -> 0 ->> 'score')::int >= 500, 'the student-hosted game scores like any other');
reset role;
select tests.ok((select class_id from games where id = :'sgid') is null, 'student-hosted games are not tied to a class');
commit;

-- Direct table access stays closed.
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(tests.throws($$select * from games$$), 'students cannot read games directly');
select tests.ok(tests.throws($$update game_players set score = 99999$$), 'or change scores');
select tests.ok(tests.throws($$insert into game_answers values ('$$ || :'gid' || $$', auth.uid(), 5, 0, true, 1000, now())$$), 'or write answers');
select tests.ok(tests.throws($$select game_points(true, 0, 20)$$), 'internal helpers are not callable');
commit;

delete from game_sets where owner_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1');
delete from games where host_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1');
delete from lessons where id = :'lesson';
update classes set game_unlock_score = 95 where id = '10000000-0000-0000-0000-000000000001';
\echo 'ALL GAME TESTS PASSED'

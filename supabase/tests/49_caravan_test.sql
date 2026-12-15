-- Caravan map mode: starting, walking (server-checked steps and speed), relics, camps, wells, questions, pausing, the clock.
-- Fixtures: teacher a1 teaches class ...0001 with students b1, b2; b3 is not in it.
-- Map landmarks used here: team 1's camp at (1,1), a relic at (7,2), a well at (2,3).
\set ON_ERROR_STOP on
\set QUIET on
-- These tests are about the games themselves, so the learn-first rule (52_game_unlock_test.sql) is off here.
update classes set game_unlock_score = 0 where id = '10000000-0000-0000-0000-000000000001';

select tests.ok(caravan_tile(1, 1) = '1' and caravan_tile(7, 2) = 'R' and caravan_tile(2, 3) = 'W' and caravan_tile(-1, 0) = '',
  'map landmarks are where the tests expect');
select tests.ok(array_length(caravan_map(), 1) = caravan_rule('height')
  and (select bool_and(length(r) = caravan_rule('width')) from unnest(caravan_map()) r), 'map rows are all the same width');
-- Every walkable tile is reachable from team 1's camp (no relic or well walled off).
with recursive reach(x, y) as (
  select 1, 1
  union
  select r.x + d.dx, r.y + d.dy from reach r, (values (1, 0), (-1, 0), (0, 1), (0, -1)) d(dx, dy)
  where caravan_walkable(r.x + d.dx, r.y + d.dy)
)
select tests.ok((select count(*) from reach) = (select count(*) from generate_series(0, 18) y, generate_series(0, 31) x where caravan_walkable(x, y)),
  'every walkable tile can be reached');
select tests.ok(caravan_in_camp(1, 0, 0) and caravan_in_camp(1, 2, 2) and not caravan_in_camp(1, 3, 2) and not caravan_in_camp(2, 1, 1),
  'a camp is the 3x3 around its marker');

begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000a1');
select save_game_set('{"title":"Caravan qs"}',
  '[{"prompt":"2 + 2?","choices":["3","4"],"correct_index":1,"time_limit_s":10},
    {"prompt":"Capital of France?","choices":["Paris","Rome","Oslo"],"correct_index":0,"time_limit_s":10}]') as sid \gset
select tests.ok(tests.throws($$select create_game('$$ || :'sid' || $$', '10000000-0000-0000-0000-000000000001', 'caravan')$$), 'caravan needs a team count');
select tests.ok(tests.throws($$select create_game('$$ || :'sid' || $$', '10000000-0000-0000-0000-000000000001', 'caravan', 5)$$), 'caravan has at most 4 teams (one per camp)');
select create_game(:'sid', '10000000-0000-0000-0000-000000000001', 'caravan', 2) as g \gset
select (:'g'::jsonb ->> 'id') as gid, (:'g'::jsonb ->> 'code') as code \gset

select tests.become('00000000-0000-0000-0000-0000000000b1');
select join_game(:'code');
select tests.become('00000000-0000-0000-0000-0000000000b2');
select join_game(:'code');
select tests.ok(caravan_sync(:'gid') -> 'me' ->> 'team' = '2', 'second player goes to team 2');
select tests.ok(caravan_sync(:'gid', 'R') ->> 'status' = 'lobby' and caravan_sync(:'gid') -> 'me' -> 'x' = 'null'::jsonb,
  'no walking before the game starts');
select tests.ok(tests.throws($$select caravan_start('$$ || :'gid' || $$', 5)$$), 'students cannot start the game');
select tests.ok(tests.throws($$select caravan_host_state('$$ || :'gid' || $$')$$), 'or see the host screen');
select tests.become('00000000-0000-0000-0000-0000000000b3');
select tests.ok(tests.throws($$select caravan_sync('$$ || :'gid' || $$')$$), 'a student not in the game cannot sync');

select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(tests.throws($$select game_advance('$$ || :'gid' || $$')$$), 'question-by-question controls refuse caravan games');
select tests.ok(tests.throws($$select caravan_start('$$ || :'gid' || $$', 1)$$), '2 to 30 minutes');
select caravan_start(:'gid', 5);
select tests.ok(tests.throws($$select caravan_start('$$ || :'gid' || $$', 5)$$), 'cannot start twice');
select tests.ok(jsonb_array_length(caravan_host_state(:'gid') -> 'relics') = 14, 'relics placed on their spots');

-- ---------------------------------------------------------------- walking
select tests.become('00000000-0000-0000-0000-0000000000b1');
select caravan_sync(:'gid', '', false, true) as s \gset
select tests.ok(:'s'::jsonb ->> 'status' = 'play' and jsonb_array_length(:'s'::jsonb -> 'map') = 19, 'first sync brings the map');
select tests.ok(:'s'::jsonb -> 'me' ->> 'x' = '1' and :'s'::jsonb -> 'me' ->> 'y' = '1' and :'s'::jsonb -> 'me' ->> 'water' = '15',
  'player starts at their camp with 15 water');
select tests.ok(caravan_sync(:'gid') -> 'map' = 'null'::jsonb, 'later syncs leave the map out');
select tests.ok(tests.throws($$select caravan_sync('$$ || :'gid' || $$', 'X')$$), 'path must be U D L R');
select tests.ok(tests.throws($$select caravan_sync('$$ || :'gid' || $$', repeat('U', 21))$$), 'at most 20 steps a sync');
select caravan_sync(:'gid', 'UU') as s \gset
select tests.ok(:'s'::jsonb -> 'me' ->> 'y' = '0' and :'s'::jsonb -> 'me' ->> 'water' = '14', 'cannot walk off the map (steps stop at the edge)');
-- Speed: about 5 tokens left; 8 steps asked for at once.
select caravan_sync(:'gid', 'DDRRRRRR') as s \gset
select tests.ok((:'s'::jsonb -> 'me' ->> 'x')::int < 7, 'walking faster than the speed limit is cut short');
select pg_sleep(1.2);
select substr('DDRRRRRR', (:'s'::jsonb -> 'me' ->> 'y')::int + (:'s'::jsonb -> 'me' ->> 'x')::int) as rest \gset
select caravan_sync(:'gid', :'rest') as s \gset
select tests.ok(:'s'::jsonb -> 'me' ->> 'x' = '7' and :'s'::jsonb -> 'me' ->> 'y' = '2', 'after a moment the rest of the walk goes through');
select tests.ok((:'s'::jsonb -> 'me' ->> 'carrying')::boolean, 'stepping on a relic picks it up');
select tests.ok(not (:'s'::jsonb -> 'relics') @> to_jsonb(2 * 32 + 7), 'the taken relic leaves the map for everyone');
select tests.ok((select jsonb_agg(p) from jsonb_array_elements(:'s'::jsonb -> 'players') p where (p ->> 'carrying')::boolean) is not null,
  'others see who is carrying');
select caravan_sync(:'gid', 'L');
select pg_sleep(1.2);
select caravan_sync(:'gid', 'LLLL') as s \gset
select tests.ok(:'s'::jsonb -> 'me' ->> 'x' = '2' and not (:'s'::jsonb -> 'me' ->> 'carrying')::boolean
  and :'s'::jsonb -> 'me' ->> 'relics' = '1', 'walking into your camp delivers the relic');
select tests.ok((:'s'::jsonb -> 'teams' -> 0 ->> 'team') = '1'
  and (:'s'::jsonb -> 'teams' -> 0 ->> 'score') = '1', 'the team scores it');

-- ---------------------------------------------------------------- wells and questions
select tests.ok(caravan_sync(:'gid', '', true) -> 'me' -> 'question' = 'null'::jsonb, 'no question away from a well');
select caravan_sync(:'gid', 'D', true) as s \gset
select tests.ok(:'s'::jsonb -> 'me' ->> 'y' = '3' and :'s'::jsonb -> 'me' -> 'question' ->> 'prompt' in ('2 + 2?', 'Capital of France?'),
  'on a well you get a question');
select tests.ok(:'s'::jsonb -> 'me' -> 'question' -> 'correct_index' is null, 'without its answer');
select tests.ok(caravan_sync(:'gid', 'U') -> 'me' ->> 'y' = '3', 'cannot walk away while a question is open');
select (:'s'::jsonb -> 'me' ->> 'water')::int as water_before \gset
reset role;
select (g.questions -> c.pending_q ->> 'correct_index')::int as key from caravan_players c join games g on g.id = c.game_id
where c.game_id = :'gid' and c.student_id = '00000000-0000-0000-0000-0000000000b1' \gset
set local role authenticated;
select tests.ok(tests.throws($$select caravan_answer('$$ || :'gid' || $$', 9)$$), 'answer must be one of the choices');
select caravan_answer(:'gid', :key) as a \gset
select tests.ok((:'a'::jsonb ->> 'correct')::boolean and (:'a'::jsonb ->> 'water')::int = :water_before + 5, 'right answer: +5 water');
select tests.ok(tests.throws($$select caravan_answer('$$ || :'gid' || $$', 0)$$), 'one answer per question');
select tests.ok(caravan_sync(:'gid', '', true) -> 'me' -> 'question' = 'null'::jsonb, 'the same well does not ask again');

-- Out of water: a question anywhere. A wrong answer gives nothing.
reset role;
update caravan_players set water = 0 where game_id = :'gid' and student_id = '00000000-0000-0000-0000-0000000000b1';
set local role authenticated;
select tests.ok(caravan_sync(:'gid', 'U') -> 'me' ->> 'y' = '3', 'no water, no steps');
select tests.ok(caravan_sync(:'gid', '', true) -> 'me' -> 'question' ->> 'prompt' is not null, 'out of water: a question anywhere');
reset role;
select (g.questions -> c.pending_q ->> 'correct_index')::int as key from caravan_players c join games g on g.id = c.game_id
where c.game_id = :'gid' and c.student_id = '00000000-0000-0000-0000-0000000000b1' \gset
set local role authenticated;
select caravan_answer(:'gid', case when :key = 0 then 1 else 0 end) as a \gset
select tests.ok(not (:'a'::jsonb ->> 'correct')::boolean and (:'a'::jsonb ->> 'water')::int = 0 and :'a'::jsonb ? 'correct_index',
  'wrong answer: no water, and the right answer is shown');

-- A question left too long counts as wrong and clears.
select caravan_sync(:'gid', '', true);
reset role;
update caravan_players set pending_at = clock_timestamp() - interval '20 seconds'
where game_id = :'gid' and student_id = '00000000-0000-0000-0000-0000000000b1';
set local role authenticated;
select tests.ok(tests.throws($$select caravan_answer('$$ || :'gid' || $$', 0)$$), 'late answers are refused');
select tests.ok(caravan_sync(:'gid') -> 'me' -> 'question' = 'null'::jsonb, 'and the stale question clears (counted wrong)');

-- ---------------------------------------------------------------- host
select tests.become('00000000-0000-0000-0000-0000000000a1');
select caravan_host_state(:'gid') as h \gset
select tests.ok(jsonb_array_length(:'h'::jsonb -> 'map') = 19 and jsonb_array_length(:'h'::jsonb -> 'players') = 2, 'host sees the map and players');
select tests.ok((:'h'::jsonb -> 'answers' ->> 'total')::int = 3 and (:'h'::jsonb -> 'answers' ->> 'right')::int = 1, 'host sees class accuracy');
select caravan_pause(:'gid', true);
select (caravan_host_state(:'gid') ->> 'ms_left')::int as paused_left \gset
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok((caravan_sync(:'gid') ->> 'paused')::boolean, 'players see the pause');
reset role;
update caravan_players set water = 10 where game_id = :'gid' and student_id = '00000000-0000-0000-0000-0000000000b1';
set local role authenticated;
select tests.ok(caravan_sync(:'gid', 'U') -> 'me' ->> 'y' = '3', 'nobody moves while paused');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select pg_sleep(0.5);
select caravan_pause(:'gid', false);
select tests.ok((caravan_host_state(:'gid') ->> 'ms_left')::int >= :paused_left - 200 and not (caravan_host_state(:'gid') ->> 'paused')::boolean,
  'resuming adds the paused time back');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(caravan_sync(:'gid', 'U') -> 'me' ->> 'y' = '2', 'walking again after resume');

-- ---------------------------------------------------------------- direct access and the end
select tests.ok(tests.throws($$select count(*) from caravan_players$$), 'students cannot read positions directly');
select tests.ok(tests.throws($$select caravan_map()$$), 'internal helpers are not callable');
reset role;
update games set play_ends_at = clock_timestamp() - interval '1 second' where id = :'gid';
set local role authenticated;
select tests.ok(caravan_sync(:'gid', 'U') ->> 'status' = 'done', 'time up: the game is over');
select tests.ok(tests.throws($$select caravan_answer('$$ || :'gid' || $$', 0)$$), 'no answers after the end');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(caravan_host_state(:'gid') ->> 'status' = 'done', 'host screen shows the end when time is up');
reset role;
select tests.ok((select status from games where id = :'gid') = 'done', 'and closes the game, freeing its code');
set local role authenticated;
commit;

update classes set game_unlock_score = 95 where id = '10000000-0000-0000-0000-000000000001';
\echo 'ALL CARAVAN TESTS PASSED'

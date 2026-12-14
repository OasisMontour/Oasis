-- Games switch (20261206000000): games are off by default, every way into a game is refused while off,
-- only admins can flip it. Ends with games ON so the game tests after this file (48, 49, 51) can run.
-- Fixtures: teacher a1 teaches class ...0001 with student b1.
\set ON_ERROR_STOP on
\set QUIET on

select tests.ok(not (select games_enabled from app_settings), 'games start off');

begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(app_flags() = '{"games":false}'::jsonb, 'teachers read the switch: off');
select tests.ok(tests.throws($$select save_game_set('{"title":"x"}', '[{"prompt":"q","choices":["a","b"],"correct_index":0}]')$$), 'off: cannot make a set');
select tests.ok(tests.throws($$select game_set_from_lesson('20000000-0000-0000-0000-000000000001')$$), 'off: cannot copy a lesson into a set');
select tests.ok(tests.throws($$select set_game_practice(gen_random_uuid(), '10000000-0000-0000-0000-000000000001', true)$$), 'off: cannot open practice');
select tests.ok(tests.throws($$select create_game(gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 'race')$$), 'off: cannot host');
select tests.ok(tests.throws($$select caravan_start(gen_random_uuid(), 10)$$), 'off: cannot start Caravan');
select tests.ok(tests.throws('select admin_set_games_enabled(true)'), 'non-admin cannot turn games on');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(app_flags() = '{"games":false}'::jsonb, 'students read the switch: off');
select tests.ok(tests.throws($$select join_game('123456')$$), 'off: cannot join');
select tests.ok(tests.throws($$select solo_start(gen_random_uuid())$$), 'off: cannot practice solo');
select tests.ok(tests.throws($$select save_character('Ty', 'animal', '{"animal":1}')$$), 'off: cannot make a character');
select tests.ok(tests.throws($$select choose_character(gen_random_uuid())$$), 'off: cannot pick a character');
select tests.ok(tests.throws($$select join_game_ungated('123456')$$), 'the ungated versions are not callable');
select tests.ok(tests.throws($$select save_character_ungated('Ty', 'animal', '{"animal":1}')$$), 'the ungated versions are not callable (characters)');
select tests.ok(tests.throws($$select games_enabled()$$) and tests.throws($$select require_games()$$), 'internal helpers are not callable');
select tests.ok(tests.throws('select * from app_settings'), 'app_settings is not readable directly');
commit;

-- The refusal really is the switch, not a missing set: the same call fails with "games are turned off".
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  perform join_game('123456');
  raise exception 'join_game ran with games off';
exception when insufficient_privilege then
  if sqlerrm <> 'games are turned off' then raise; end if;
end $$;
commit;
select tests.ok(true, 'refusal message is "games are turned off"');

-- Guard against a later `create or replace` dropping the gate: every gated function still calls require_games().
select tests.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('save_game_set', 'game_set_from_lesson', 'set_game_practice', 'create_game',
    'join_game', 'solo_start', 'caravan_start', 'save_character', 'choose_character')
  and p.prosrc like '%require_games()%') = 9, 'all 9 game entry points check the switch');

insert into admins (email) select email from profiles where id = '00000000-0000-0000-0000-0000000000a1';
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(tests.throws('select admin_set_games_enabled(null)'), 'null is refused');
select tests.ok(admin_set_games_enabled(true), 'admin turns games on');
select tests.ok(app_flags() = '{"games":true}'::jsonb, 'app sees games on');
commit;
select tests.ok(exists (select 1 from admin_audit where action = 'games_on'), 'flip is audited');
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(tests.throws($$select join_game('000000')$$), 'on: join reaches the real check (no such game)');
select save_character('Flag', 'animal', '{"animal":1}') as fc \gset
select tests.ok(:'fc' is not null, 'on: students can make a character');
commit;
delete from character_choice where character_id in (select id from characters where nickname = 'Flag');
delete from characters where nickname = 'Flag';
delete from admins where email = (select email from profiles where id = '00000000-0000-0000-0000-0000000000a1');
delete from admin_audit where action in ('games_on', 'games_off');  -- 80_admin_test counts audit rows
select tests.ok((select games_enabled from app_settings), 'games left on for the game tests that follow');

\echo 'ALL GAMES FLAG TESTS PASSED'

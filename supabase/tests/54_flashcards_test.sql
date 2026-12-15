-- Flashcards (20261215000200_flashcards.sql).
-- Fixtures: teacher a1 teaches class ...0001 with students b1, b2; b3 is in no class; a2 is another teacher.
\set ON_ERROR_STOP on
\set QUIET on

begin;
set local role authenticated;

-- ---------------------------------------------------------------- decks
select tests.become('00000000-0000-0000-0000-0000000000a1');
select save_flash_deck('{"title":"  Cell parts  "}',
  '[{"term":"Nucleus","definition":"Holds the DNA"},{"term":" Ribosome ","definition":"Makes proteins"},{"term":"Mitochondria","definition":"Makes energy"}]') as deck \gset
select tests.ok((select title from flash_decks where id = :'deck') = 'Cell parts', 'deck saved with a trimmed title');
select tests.ok((select string_agg(term, ',' order by position) from flash_cards where deck_id = :'deck') = 'Nucleus,Ribosome,Mitochondria', 'cards saved in order, trimmed');
select tests.ok(tests.throws($$select save_flash_deck('{"title":"x"}', '[]')$$), 'needs a card');
select tests.ok(tests.throws($$select save_flash_deck('{"title":"x"}', '[{"term":"a","definition":""}]')$$), 'both sides needed');
select tests.ok(tests.throws($$select save_flash_deck('{"title":""}', '[{"term":"a","definition":"b"}]')$$), 'needs a title');
select tests.ok(tests.throws($$select set_flash_deck_class('$$ || :'deck' || $$', '10000000-0000-0000-0000-000000000099', true)$$), 'cannot open a deck to a class you do not teach');

-- Students can't see a deck until it's opened to their class.
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok((select count(*) from flash_cards where deck_id = :'deck') = 0, 'a closed deck is invisible to students');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select set_flash_deck_class(:'deck', '10000000-0000-0000-0000-000000000001', true);
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok((select count(*) from flash_cards where deck_id = :'deck') = 3, 'open to the class: students see the cards');
select tests.ok((select (x ->> 'cards')::int from jsonb_array_elements(my_flash_decks()) x where x ->> 'id' = :'deck') = 3
  and (select x ->> 'class_names' from jsonb_array_elements(my_flash_decks()) x where x ->> 'id' = :'deck') = 'Period 3 Business', 'it is listed with its class');
select tests.ok(tests.throws($$select save_flash_deck('{"id":"$$ || :'deck' || $$","title":"mine"}', '[{"term":"a","definition":"b"}]')$$), 'students cannot edit it');
select tests.ok(tests.throws($$select delete_flash_deck('$$ || :'deck' || $$')$$), 'or delete it');
select tests.become('00000000-0000-0000-0000-0000000000b3');
select tests.ok((select count(*) from flash_cards where deck_id = :'deck') = 0, 'a student in another class still cannot see it');

-- ---------------------------------------------------------------- spaced review
select tests.become('00000000-0000-0000-0000-0000000000b1');
select id as card from flash_cards where deck_id = :'deck' and position = 1 \gset
select tests.ok((flash_review(:'card', true) ->> 'box')::int = 1, 'right answer: box 1');
select tests.ok((select due_at > now() + interval '23 hours' from flash_progress where card_id = :'card'), 'due again tomorrow');
select flash_review(:'card', true);
select tests.ok((select box from flash_progress where card_id = :'card') = 2
  and (select due_at > now() + interval '2 days' from flash_progress where card_id = :'card'), 'box 2: three days');
select tests.ok((flash_review(:'card', false) ->> 'box')::int = 0, 'wrong answer: back to box 0');
select tests.ok((select due_at <= now() from flash_progress where card_id = :'card'), 'and due now');
select tests.ok((select reviews = 3 and correct = 2 from flash_progress where card_id = :'card'), 'counts reviews and right answers');
select tests.ok((select (x ->> 'due')::int from jsonb_array_elements(my_flash_decks()) x where x ->> 'id' = :'deck') = 1, 'due count shows on the deck list');
select flash_star(:'card', true);
select tests.ok((select starred from flash_progress where card_id = :'card'), 'starred');
select tests.ok((flash_record(:'deck', 9000, null) ->> 'best_match_ms')::int = 9000, 'match time recorded');
select tests.ok((flash_record(:'deck', 12000, 80) ->> 'best_match_ms')::int = 9000, 'a slower match keeps the best time');
select tests.ok((flash_record(:'deck', null, 60) ->> 'best_test')::int = 80, 'a lower test keeps the best score');
select tests.ok(tests.throws($$select flash_record('$$ || :'deck' || $$', 200, null)$$), 'impossibly fast match refused');

-- Edits keep progress on cards that stay.
select tests.become('00000000-0000-0000-0000-0000000000a1');
select save_flash_deck(jsonb_build_object('id', :'deck', 'title', 'Cell parts'),
  jsonb_build_array(jsonb_build_object('id', :'card', 'term', 'Nucleus', 'definition', 'Holds the DNA (control center)'),
                    jsonb_build_object('term', 'Vacuole', 'definition', 'Stores water')));
select tests.ok((select count(*) from flash_cards where deck_id = :'deck') = 2, 'edited deck has the new cards');
reset role;
select tests.ok((select box from flash_progress where card_id = :'card' and student_id = '00000000-0000-0000-0000-0000000000b1') = 0
  and exists (select 1 from flash_progress where card_id = :'card'), 'progress on a kept card survives the edit');
set local role authenticated;

-- ---------------------------------------------------------------- teacher view, privacy
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok((select (x ->> 'studied')::int from jsonb_array_elements(flash_class_progress(:'deck', '10000000-0000-0000-0000-000000000001')) x
  where x ->> 'email' = 's1@district.org') = 1, 'teacher sees their students'' progress on their deck');
select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok(tests.throws($$select flash_class_progress('$$ || :'deck' || $$', '10000000-0000-0000-0000-000000000001')$$), 'another teacher cannot');
select tests.become('00000000-0000-0000-0000-0000000000b2');
select tests.ok((select count(*) from flash_progress) = 0, 'students cannot see each other''s progress');
select tests.ok(tests.throws($$insert into flash_progress (student_id, card_id, box) values (auth.uid(), '$$ || :'card' || $$', 5)$$), 'or write progress directly');
select tests.ok(tests.throws($$select flash_interval(1)$$), 'internal helper not callable');

-- Students make their own decks, with the word filter.
select tests.ok(tests.throws($$select save_flash_deck('{"title":"shit list"}', '[{"term":"a","definition":"b"}]')$$), 'word filter on student decks');
select save_flash_deck('{"title":"My Spanish"}', '[{"term":"perro","definition":"dog"}]') as sdeck \gset
select tests.ok((select count(*) from flash_cards where deck_id = :'sdeck') = 1, 'student made their own deck');
select tests.ok(tests.throws($$select set_flash_deck_class('$$ || :'sdeck' || $$', '10000000-0000-0000-0000-000000000001', true)$$), 'students cannot open decks to classes');
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok((select count(*) from flash_cards where deck_id = :'sdeck') = 0, 'and nobody else sees it');
rollback;

\echo 'ALL FLASHCARD TESTS PASSED'

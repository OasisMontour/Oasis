-- Characters: students save up to 10 and play as one; only their teachers see and remove them.
-- Fixtures: teacher a1 teaches class ...0001 with students b1, b2; b3 is not in it; a2 is another teacher.
\set ON_ERROR_STOP on
\set QUIET on

-- ---------------------------------------------------------------- name filter
select tests.ok(character_name_ok('Ty') and character_name_ok('Cassidy') and character_name_ok('Dickens')
  and character_name_ok('Peacock') and character_name_ok('Grape') and character_name_ok('Shelly') and character_name_ok('Hello Kitty'),
  'name filter lets ordinary names through');
select tests.ok(not character_name_ok('sh1t') and not character_name_ok('F u c k') and not character_name_ok('fuuuck')
  and not character_name_ok('@ss') and not character_name_ok('b!tch') and not character_name_ok('hell'),
  'name filter catches swears, l33t spellings, spacing and repeated letters');

-- ---------------------------------------------------------------- students save and switch
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok(my_characters() = '{"characters":[],"active":null}'::jsonb, 'no characters yet');
select save_character('  Ty  ', 'animal', '{"animal":14}') as c1 \gset
select tests.ok((my_characters() -> 'characters' -> 0 ->> 'nickname') = 'Ty', 'nickname saved, trimmed');
select tests.ok((my_characters() ->> 'active')::uuid = :'c1', 'a new character becomes the one you play as');
select save_character('Ty', 'person',
  '{"skin":1,"hair":2,"hairColor":3,"hat":0,"glasses":5,"shirt":9,"shorts":0,"shoes":9,"extra":"<script>"}') as c2 \gset
select tests.ok((my_characters() ->> 'active')::uuid = :'c2', 'saving another switches to it');
select tests.ok(not ((my_characters() -> 'characters' -> 1 -> 'look') ? 'extra'), 'unknown look fields are dropped');
select choose_character(:'c1');
select tests.ok((my_characters() ->> 'active')::uuid = :'c1', 'student can switch back to an older character');
select tests.ok(jsonb_array_length(my_characters() -> 'characters') = 2, 'both characters kept');

select tests.ok(tests.throws($$select save_character('shit head', 'animal', '{"animal":1}')$$), 'bad nickname refused');
select tests.ok(tests.throws($$select save_character('', 'animal', '{"animal":1}')$$), 'blank nickname refused');
select tests.ok(tests.throws($$select save_character('Seventeen letters', 'animal', '{"animal":1}')$$), 'nickname over 16 characters refused');
select tests.ok(tests.throws($$select save_character('Ty', 'animal', '{"animal":50}')$$), 'animal must be one of the 50');
select tests.ok(tests.throws($$select save_character('Ty', 'animal', '{"animal":1.5}')$$), 'animal must be a whole number');
select tests.ok(tests.throws($$select save_character('Ty', 'animal', '{"animal":"1"}')$$), 'animal must be a number');
select tests.ok(tests.throws($$select save_character('Ty', 'robot', '{"animal":1}')$$), 'unknown kind refused');
select tests.ok(tests.throws($$select save_character('Ty', 'person', '{"skin":5,"hair":0,"hairColor":0,"hat":0,"glasses":0,"shirt":0,"shorts":0,"shoes":0}')$$),
  'part numbers must exist (5 skin shades)');
select tests.ok(tests.throws($$select save_character('Ty', 'person', '{"skin":0}')$$), 'a person needs every part');

-- Up to 10.
select save_character('Ty', 'animal', jsonb_build_object('animal', n)) from generate_series(1, 8) n;
select tests.ok(jsonb_array_length(my_characters() -> 'characters') = 10, 'ten characters saved');
select tests.ok(tests.throws($$select save_character('Ty', 'animal', '{"animal":20}')$$), 'an eleventh is refused');
select choose_character(:'c1');

-- Students never remove characters, theirs or anyone's, and never touch the tables.
select tests.ok(tests.throws($$select remove_character('$$ || :'c1' || $$')$$), 'student cannot remove their own character');
select tests.ok(tests.throws($$select count(*) from characters$$), 'student cannot read the characters table');
select tests.ok(tests.throws($$delete from characters$$), 'student cannot delete from the table');
select tests.ok(tests.throws($$update character_choice set character_id = null$$), 'student cannot edit choices directly');

select tests.become('00000000-0000-0000-0000-0000000000b2');
select tests.ok(tests.throws($$select choose_character('$$ || :'c1' || $$')$$), 'another student cannot play as your character');
select tests.ok(tests.throws($$select remove_character('$$ || :'c1' || $$')$$), 'another student cannot remove your character');
select tests.ok(my_characters() = '{"characters":[],"active":null}'::jsonb, 'another student sees only their own (none)');
select tests.ok(tests.throws($$select class_characters('10000000-0000-0000-0000-000000000001')$$), 'students cannot see the class roster');
select save_character('Bo', 'animal', '{"animal":3}') as c3 \gset

select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(tests.throws($$select save_character('Mr T', 'animal', '{"animal":1}')$$), 'teachers do not make characters');
commit;

-- ---------------------------------------------------------------- teachers
begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000a1');
select class_characters('10000000-0000-0000-0000-000000000001') as roster \gset
select tests.ok(jsonb_array_length(:'roster'::jsonb) = 2, 'roster lists every enrolled student');
select tests.ok((select jsonb_array_length(r -> 'characters') from jsonb_array_elements(:'roster'::jsonb) r
  where r ->> 'student_id' = '00000000-0000-0000-0000-0000000000b1') = 10, 'teacher sees all of a student''s characters');
select tests.ok((select (r ->> 'active')::uuid from jsonb_array_elements(:'roster'::jsonb) r
  where r ->> 'student_id' = '00000000-0000-0000-0000-0000000000b1') = :'c1', 'and which one they play as');

select remove_character(:'c1');
select tests.ok((select count(*) from jsonb_array_elements(class_characters('10000000-0000-0000-0000-000000000001')) r,
  jsonb_array_elements(r -> 'characters') c where c ->> 'id' = :'c1') = 0, 'teacher removes a character');
select tests.ok((select (r ->> 'active')::uuid from jsonb_array_elements(class_characters('10000000-0000-0000-0000-000000000001')) r
  where r ->> 'student_id' = '00000000-0000-0000-0000-0000000000b1')
  = (select (r -> 'characters' -> 0 ->> 'id')::uuid from jsonb_array_elements(class_characters('10000000-0000-0000-0000-000000000001')) r
     where r ->> 'student_id' = '00000000-0000-0000-0000-0000000000b1'),
  'removing the one they play as switches them to their newest');

select tests.become('00000000-0000-0000-0000-0000000000a2');
select tests.ok(tests.throws($$select class_characters('10000000-0000-0000-0000-000000000001')$$), 'another teacher cannot see the roster');
select tests.ok(tests.throws($$select remove_character('$$ || :'c3' || $$')$$), 'another teacher cannot remove a character');
commit;

begin;
set local role anon;
select tests.ok(tests.throws($$select my_characters()$$), 'signed-out visitors get nothing');
commit;

\echo 'ALL CHARACTER TESTS PASSED'

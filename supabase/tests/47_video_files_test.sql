-- Video files from trusted public sources: allowed hosts, exactly one video, locked once students start.
\set ON_ERROR_STOP on
\set QUIET on

create temp table pre_enrolled as select * from enrollments;
insert into enrollments (class_id, student_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1') on conflict do nothing;

-- Allowed hosts and file types.
select tests.ok(is_allowed_video_url('https://images-assets.nasa.gov/video/x/x~orig.mp4'), '.gov file allowed');
select tests.ok(is_allowed_video_url('https://www.loc.gov/a/b.webm?x=1#t=3'), 'query and fragment allowed');
select tests.ok(is_allowed_video_url('https://ocw.mit.edu/v.MP4'), '.edu file allowed, extension case-insensitive');
select tests.ok(is_allowed_video_url('https://www.af.mil/v.m4v'), '.mil file allowed');
select tests.ok(is_allowed_video_url('https://archive.org/download/x/x.mp4'), 'archive.org allowed');
select tests.ok(is_allowed_video_url('https://ia800300.us.archive.org/1/items/x/x.ogv'), 'archive.org mirrors allowed');
select tests.ok(is_allowed_video_url('https://upload.wikimedia.org/wikipedia/commons/a/ab/x.webm'), 'Wikimedia Commons allowed');
select tests.ok(not is_allowed_video_url('http://www.nasa.gov/v.mp4'), 'plain http refused');
select tests.ok(not is_allowed_video_url('https://evil.com/v.mp4'), 'other hosts refused');
select tests.ok(is_allowed_video_url('https://dn710604.ca.archive.org/0/items/x/x.mp4'), 'any archive.org mirror allowed');
select tests.ok(not is_allowed_video_url('https://evilarchive.org/v.mp4'), 'archive.org look-alike refused');
select tests.ok(not is_allowed_video_url('https://nasa.gov.evil.com/v.mp4'), 'look-alike host refused');
select tests.ok(not is_allowed_video_url('https://evilgov/v.mp4'), 'no-dot .gov look-alike refused');
select tests.ok(not is_allowed_video_url('https://user:pw@nasa.gov/v.mp4'), 'credentials in URL refused');
select tests.ok(not is_allowed_video_url('https://www.nasa.gov/page.html'), 'web pages refused, files only');
select tests.ok(not is_allowed_video_url('https://www.nasa.gov/v.mp4.html'), 'extension must be at the end');
select tests.ok(not is_allowed_video_url('https://www.nasa.gov/a b.mp4'), 'spaces refused');
select tests.ok(not is_allowed_video_url('javascript:alert(1)//x.gov/v.mp4'), 'javascript: refused');
select tests.ok(not is_allowed_video_url(null), 'null refused');

begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000a1');
select save_lesson('{"title":"NASA","video_url":"https://images-assets.nasa.gov/video/a/a~orig.mp4","duration_s":100,
  "class_id":"10000000-0000-0000-0000-000000000001"}',
  '[{"at_s":10,"kind":"mc","prompt":"Pick B","choices":["A","B"],"correct_index":1}]') as lid \gset
select tests.ok((select video_url from lessons where id = :'lid') = 'https://images-assets.nasa.gov/video/a/a~orig.mp4'
  and (select youtube_id from lessons where id = :'lid') is null, 'video-file lesson saved');
select tests.ok(tests.throws($$select save_lesson('{"title":"x","video_url":"https://evil.com/v.mp4","duration_s":100}', '[]')$$),
  'save refuses a disallowed host');
select tests.ok(tests.throws($$select save_lesson('{"title":"x","duration_s":100}', '[]')$$), 'save needs a video');
select tests.ok(tests.throws($$select save_lesson('{"title":"x","youtube_id":"dQw4w9WgXcQ","video_url":"https://www.nasa.gov/v.mp4","duration_s":100}', '[]')$$),
  'save refuses two videos');
select tests.ok(tests.throws($$select save_lesson('{"title":"x","youtube_id":"bad","duration_s":100}', '[]')$$),
  'YouTube ids are still checked');
-- Switching from file to YouTube is fine before anyone starts.
select save_lesson(jsonb_build_object('id', :'lid', 'title', 'NASA', 'youtube_id', 'dQw4w9WgXcQ', 'duration_s', 100), '[]');
select tests.ok((select video_url from lessons where id = :'lid') is null
  and (select youtube_id from lessons where id = :'lid') = 'dQw4w9WgXcQ', 'can switch video before students start');
select save_lesson(jsonb_build_object('id', :'lid', 'title', 'NASA', 'video_url', 'https://images-assets.nasa.gov/video/a/a~orig.mp4', 'duration_s', 100),
  '[{"at_s":10,"kind":"mc","prompt":"Pick B","choices":["A","B"],"correct_index":1}]');
commit;

insert into assignments (id, lesson_id, class_id) values ('40000000-0000-0000-0000-000000000471', :'lid', '10000000-0000-0000-0000-000000000001');

begin;
set local role authenticated;
select tests.become('00000000-0000-0000-0000-0000000000b1');
select tests.ok((get_student_lesson('40000000-0000-0000-0000-000000000471') ->> 'video_url') = 'https://images-assets.nasa.gov/video/a/a~orig.mp4',
  'student gets the video file link');
select tests.ok((get_student_lesson('40000000-0000-0000-0000-000000000471') -> 'youtube_id') = 'null'::jsonb, 'and no YouTube id');
select tests.become('00000000-0000-0000-0000-0000000000a1');
select tests.ok(tests.throws($$select save_lesson(jsonb_build_object('id', '$$ || :'lid' || $$', 'title', 'NASA',
  'video_url', 'https://www.nasa.gov/other.mp4', 'duration_s', 100), '[]')$$), 'video file locked once a student starts');
select tests.ok(tests.throws($$select save_lesson(jsonb_build_object('id', '$$ || :'lid' || $$', 'title', 'NASA',
  'youtube_id', 'dQw4w9WgXcQ', 'duration_s', 100), '[]')$$), 'cannot switch to YouTube once a student starts');
commit;

-- Direct table writes are still closed, and the constraint holds even for the owner role.
select tests.ok(tests.throws($$update lessons set video_url = 'https://evil.com/v.mp4', youtube_id = null where id = '$$ || :'lid' || $$'$$),
  'constraint refuses a bad host on direct update');

delete from assignments where id = '40000000-0000-0000-0000-000000000471';
delete from lessons where id = :'lid';
delete from enrollments e where not exists (select 1 from pre_enrolled p where p.class_id = e.class_id and p.student_id = e.student_id);
\echo 'ALL VIDEO FILE TESTS PASSED'

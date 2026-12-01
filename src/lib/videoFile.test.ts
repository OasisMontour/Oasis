import { describe, expect, it } from 'vitest'
import { isAllowedVideoUrl, lessonVideo, parseVideo, sameVideo, thumbnailUrl, videoLinkProblem } from './videoFile'

// Same cases as supabase/tests/47_video_files_test.sql: the browser and the database must agree.
describe('isAllowedVideoUrl', () => {
  it.each([
    'https://images-assets.nasa.gov/video/x/x~orig.mp4',
    'https://www.loc.gov/a/b.webm?x=1#t=3',
    'https://ocw.mit.edu/v.MP4',
    'https://www.af.mil/v.m4v',
    'https://archive.org/download/x/x.mp4',
    'https://ia800300.us.archive.org/1/items/x/x.ogv',
    'https://dn710604.ca.archive.org/0/items/x/x.mp4',
    'https://upload.wikimedia.org/wikipedia/commons/a/ab/x.webm',
  ])('allows %s', (u) => expect(isAllowedVideoUrl(u)).toBe(true))
  it.each([
    'http://www.nasa.gov/v.mp4',
    'https://evil.com/v.mp4',
    'https://evilarchive.org/v.mp4',
    'https://nasa.gov.evil.com/v.mp4',
    'https://evilgov/v.mp4',
    'https://user:pw@nasa.gov/v.mp4',
    'https://www.nasa.gov/page.html',
    'https://www.nasa.gov/v.mp4.html',
    'https://www.nasa.gov/a b.mp4',
    'javascript:alert(1)//x.gov/v.mp4',
    '',
  ])('refuses %s', (u) => expect(isAllowedVideoUrl(u)).toBe(false))
})

describe('parseVideo', () => {
  it('YouTube first, then files', () => {
    expect(parseVideo('https://youtu.be/dQw4w9WgXcQ')).toEqual({ kind: 'youtube', id: 'dQw4w9WgXcQ' })
    expect(parseVideo(' https://www.nasa.gov/v.mp4 ')).toEqual({ kind: 'file', url: 'https://www.nasa.gov/v.mp4' })
    expect(parseVideo('https://example.com/v.mp4')).toBeNull()
  })
  it('compares by value', () => {
    expect(sameVideo({ kind: 'file', url: 'https://a.gov/v.mp4' }, { kind: 'file', url: 'https://a.gov/v.mp4' })).toBe(true)
    expect(sameVideo({ kind: 'file', url: 'https://a.gov/v.mp4' }, { kind: 'youtube', id: 'dQw4w9WgXcQ' })).toBe(false)
  })
})

describe('videoLinkProblem', () => {
  it('explains each case', () => {
    expect(videoLinkProblem('https://edpuzzle.com/media/1')).toMatch(/Edpuzzle/)
    expect(videoLinkProblem('http://www.nasa.gov/v.mp4')).toMatch(/https/)
    expect(videoLinkProblem('https://www.nasa.gov/videos')).toMatch(/web page/)
    expect(videoLinkProblem('https://vimeo.com/1')).toMatch(/only come from/)
  })
})

describe('lesson rows', () => {
  it('picks the one video and a thumbnail only for YouTube', () => {
    expect(lessonVideo({ youtube_id: 'dQw4w9WgXcQ', video_url: null })).toEqual({ kind: 'youtube', id: 'dQw4w9WgXcQ' })
    const f = lessonVideo({ youtube_id: null, video_url: 'https://a.gov/v.mp4' })
    expect(f).toEqual({ kind: 'file', url: 'https://a.gov/v.mp4' })
    expect(thumbnailUrl(f)).toBeNull()
    expect(lessonVideo({})).toBeNull()
  })
})

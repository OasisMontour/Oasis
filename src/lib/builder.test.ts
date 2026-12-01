import { describe, expect, it } from 'vitest'
import { blankQuestion, removeChoice, switchKind, videoProblem } from './builder'
import type { VideoSource } from './videoFile'

const ID = 'dQw4w9WgXcQ'
const OTHER = 'aaaaaaaaaaa'
const YT: VideoSource = { kind: 'youtube', id: ID }
const NASA = 'https://images-assets.nasa.gov/video/a/a~orig.mp4'

describe('blankQuestion (audit #6)', () => {
  it('starts multiple choice with no right answer', () => {
    expect(blankQuestion('mc', 10)).toMatchObject({ kind: 'mc', choices: ['', ''], correct_index: null, at_s: 10 })
  })
  it('short answer has no choices', () => {
    expect(blankQuestion('short', 0)).toMatchObject({ kind: 'short', choices: [], correct_index: null })
  })
})

describe('switchKind (audit #6)', () => {
  it('short -> mc does not pick choice A', () => {
    expect(switchKind(blankQuestion('short', 0), 'mc')).toEqual({ kind: 'mc', choices: ['', ''], correct_index: null, correct_indexes: [] })
  })
  it('keeps a key the teacher already chose', () => {
    const q = { ...blankQuestion('mc', 0), choices: ['3', '4'], correct_index: 1 }
    expect(switchKind(q, 'mc').correct_index).toBe(1)
  })
  it('mc -> short clears the key', () => {
    const q = { ...blankQuestion('mc', 0), correct_index: 1 }
    expect(switchKind(q, 'short')).toEqual({ kind: 'short', choices: [], correct_index: null, correct_indexes: [] })
  })
})

describe('videoProblem (audit #7)', () => {
  it('ok when the box matches the loaded video', () => {
    expect(videoProblem(`https://youtu.be/${ID}`, YT, 120)).toBeNull()
  })
  it('blank box blocks save even though a video was loaded', () => {
    expect(videoProblem('  ', YT, 120)).toMatch(/Add a video/)
  })
  it('malformed replacement blocks save', () => {
    expect(videoProblem('https://youtube.com/watch?v=nope', YT, 120)).toMatch(/only come from/)
  })
  it('a different, not-yet-loaded link blocks save', () => {
    expect(videoProblem(`https://youtu.be/${OTHER}`, YT, 120)).toMatch(/Click Load/)
  })
  it('accepts a loaded video file', () => {
    expect(videoProblem(NASA, { kind: 'file', url: NASA }, 60)).toBeNull()
    expect(videoProblem(NASA, YT, 60)).toMatch(/Click Load/)
  })
  it('explains a web page on an allowed site', () => {
    expect(videoProblem('https://www.nasa.gov/videos/', null, null)).toMatch(/web page, not a video file/)
  })
  it('waits for duration', () => {
    expect(videoProblem(ID, YT, null)).toMatch(/Wait for the video/)
  })
})

describe('multi-select (beta item 7)', () => {
  it('starts with no right answers', () => {
    expect(blankQuestion('multi', 5)).toMatchObject({ kind: 'multi', choices: ['', ''], correct_indexes: [] })
  })
  it('single -> multi keeps the key as a ticked box, and back again', () => {
    const mc = { ...blankQuestion('mc', 0), choices: ['a', 'b', 'c'], correct_index: 2 }
    const multi = switchKind(mc, 'multi')
    expect(multi).toMatchObject({ kind: 'multi', correct_index: null, correct_indexes: [2] })
    expect(switchKind({ ...mc, ...multi }, 'mc')).toMatchObject({ kind: 'mc', correct_index: 2, correct_indexes: [] })
  })
  it('multi -> single with several ticks makes the teacher choose', () => {
    expect(switchKind({ ...blankQuestion('multi', 0), choices: ['a', 'b', 'c'], correct_indexes: [0, 2] }, 'mc')).toMatchObject({ correct_index: null })
  })
  it('removing a choice shifts the keys and drops a removed right answer', () => {
    const q = { ...blankQuestion('multi', 0), choices: ['a', 'b', 'c', 'd'], correct_indexes: [1, 3] }
    expect(removeChoice(q, 1)).toMatchObject({ choices: ['a', 'c', 'd'], correct_indexes: [2] })
    const m = { ...blankQuestion('mc', 0), choices: ['a', 'b', 'c'], correct_index: 1 }
    expect(removeChoice(m, 1).correct_index).toBeNull()
    expect(removeChoice(m, 0).correct_index).toBe(0)
  })
})

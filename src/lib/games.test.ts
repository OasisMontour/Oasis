import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))
import { blankSetQuestion, cleanCode, formatCode, msLeftNow, removeSetChoice, setProblems, teamName } from './games'

describe('codes', () => {
  it('accepts 6 digits with spaces or dashes', () => {
    expect(cleanCode('123456')).toBe('123456')
    expect(cleanCode(' 123 456 ')).toBe('123456')
    expect(cleanCode('123-456')).toBe('123456')
    expect(cleanCode('12345')).toBeNull()
    expect(cleanCode('12345a')).toBeNull()
    expect(formatCode('123456')).toBe('123 456')
  })
})

describe('set editor', () => {
  it('flags what stops a save', () => {
    expect(setProblems('', [])).toEqual(['Give the set a title.'])
    const p = setProblems('Cells', [blankSetQuestion()])
    expect(p.join(' ')).toMatch(/Question 1: write the question/)
    expect(p.join(' ')).toMatch(/fill in every choice/)
    expect(p.join(' ')).toMatch(/pick the right answer/)
    expect(setProblems('Cells', [{ prompt: 'Q', choices: ['a', 'b'], correct_index: 1, time_limit_s: 20 }])).toEqual([])
  })
  it('removing a choice keeps the right answer on the same choice', () => {
    const q = { prompt: 'Q', choices: ['a', 'b', 'c'], correct_index: 2, time_limit_s: 20 }
    expect(removeSetChoice(q, 0)).toMatchObject({ choices: ['b', 'c'], correct_index: 1 })
    expect(removeSetChoice(q, 2)).toMatchObject({ choices: ['a', 'b'], correct_index: null })
    expect(removeSetChoice(q, 1).correct_index).toBe(1)
  })
})

describe('timer and teams', () => {
  it('counts down between polls and stops at 0', () => {
    expect(msLeftNow(10_000, 1000, 4000)).toBe(7000)
    expect(msLeftNow(1000, 0, 5000)).toBe(0)
  })
  it('names teams', () => {
    expect(teamName(1)).toBe('Red team')
    expect(teamName(6)).toBe('Orange team')
  })
})

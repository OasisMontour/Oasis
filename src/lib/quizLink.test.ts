import { describe, expect, it, vi } from 'vitest'
vi.mock('./supabase', () => ({ supabase: {} }))
import { importFlashcards, linkSite, warningText } from './quizLink'
import { importQuestions } from './quizImport'

const QUIZLET = 'Mitochondria\tPowerhouse of the cell\nNucleus\tHolds the DNA\nRibosome\tMakes proteins\nChloroplast\tDoes photosynthesis\nVacuole\tStores water\n'

describe('linkSite', () => {
  it('names the site of a link, with or without https', () => {
    expect(linkSite('https://create.kahoot.it/details/x/0b5a8d2e-1f3c-4d6e-9a7b-8c9d0e1f2a3b')).toBe('kahoot')
    expect(linkSite('wayground.com/admin/quiz/5d691f2f18f4a0001c4899d6')).toBe('wayground')
    expect(linkSite('https://quizizz.com/admin/quiz/5d691f2f18f4a0001c4899d6')).toBe('wayground')
    expect(linkSite('https://quizlet.com/123456/cells/')).toBe('quizlet')
    expect(linkSite('https://dashboard.blooket.com/set/abc')).toBe('blooket')
    expect(linkSite('https://kahoot.it.example.com/')).toBeNull()
    expect(linkSite('hello')).toBeNull()
  })
})

describe('importFlashcards', () => {
  it("turns Quizlet's Export text into one question per card", () => {
    expect(importQuestions(QUIZLET).error).not.toBeNull() // not a spreadsheet template, so the panel falls back to this
    const r = importFlashcards(QUIZLET)!
    expect(r.questions).toHaveLength(5)
    for (const q of r.questions) {
      expect(q.choices).toHaveLength(4)
      expect(new Set(q.choices).size).toBe(4)
      expect(q.correct_index).not.toBeNull()
      expect(q.time_limit_s).toBe(20)
    }
    const first = r.questions[0]
    expect(first.prompt).toBe('Powerhouse of the cell')
    expect(first.choices[first.correct_index!]).toBe('Mitochondria')
    expect(r.warnings).toEqual([])
  })
  it('is the same every time', () => {
    expect(importFlashcards(QUIZLET)).toEqual(importFlashcards(QUIZLET))
  })
  it('takes "term - definition" lines and small sets', () => {
    const r = importFlashcards('perro - dog\ngato - cat')!
    expect(r.questions[0].prompt).toBe('dog')
    expect(r.questions[0].choices.sort()).toEqual(['gato', 'perro'])
    expect(r.warnings).toHaveLength(1)
  })
  it('says no to text that is not flashcards', () => {
    expect(importFlashcards('Just one line\tthere')).toBeNull()
    expect(importFlashcards('What is 2+2?\nA) 3\nB) 4')).toBeNull()
    expect(importFlashcards('same\tone\nsame\ttwo')).toBeNull()
  })
})

describe('warningText', () => {
  it('turns server codes into sentences', () => {
    expect(warningText({ code: 'skipped_type', n: 3, kind: 'poll' })).toBe('Question 3: skipped, it is a poll. Oasis games are multiple choice.')
    expect(warningText({ code: 'no_right', n: 2 })).toBe('Question 2: no right answer was marked. Pick one before saving.')
    expect(warningText({ code: 'something_new', n: 1 })).toBe('Question 1: check it.')
  })
})

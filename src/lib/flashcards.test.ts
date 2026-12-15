import { describe, expect, it, vi } from 'vitest'
vi.mock('./supabase', () => ({ supabase: {} }))
import {
  answerLearn, buildTest, checkTyped, dueCards, gradeTest, isPair, learnDone, learnQuestion, matchBoard, nextRound, normalize,
  parseCards, rng, roundDone, ROUND_SIZE, shuffle, startLearn, type Card,
} from './flashcards'

const cards: Card[] = ['Nucleus:Holds the DNA', 'Ribosome:Makes proteins', 'Mitochondria:Makes energy', 'Vacuole:Stores water',
  'Chloroplast:Does photosynthesis', 'Cell wall:Gives plants their shape', 'Membrane:Lets things in and out', 'Cytoplasm:Jelly inside the cell',
  'Lysosome:Breaks down waste'].map((s, i) => {
  const [term, definition] = s.split(':')
  return { id: `c${i}`, term, definition, position: i + 1 }
})

describe('typed answers', () => {
  it('ignores case, accents, punctuation and a leading "the"', () => {
    expect(normalize('  The Mitochondria! ')).toBe('mitochondria')
    expect(checkTyped('el niño', 'El Niño')).toBe('right')
    expect(checkTyped('the nucleus', 'Nucleus')).toBe('right')
  })
  it('forgives one typo in longer answers, not in short ones', () => {
    expect(checkTyped('mitocondria', 'Mitochondria')).toBe('close')
    expect(checkTyped('cat', 'car')).toBe('wrong')
    expect(checkTyped('', 'x')).toBe('wrong')
  })
  it('accepts either part of "x / y"', () => {
    expect(checkTyped('powerhouse', 'Mitochondria / powerhouse')).toBe('right')
  })
})

describe('Learn', () => {
  it('asks multiple choice first, then typed, and masters every card', () => {
    const rand = rng(1)
    let s = startLearn(cards, rand)
    expect(s.round).toHaveLength(ROUND_SIZE)
    const first = learnQuestion(s, cards, rand)!
    expect(first.kind).toBe('choice')
    if (first.kind === 'choice') {
      expect(first.choices).toHaveLength(4)
      expect(first.choices[first.answer]).toBe(first.card.term)
    }
    let guard = 0
    while (!learnDone(s) && guard++ < 50) {
      while (!roundDone(s)) s = answerLearn(s, true)
      if (!learnDone(s)) s = nextRound(s, rand)
    }
    expect(learnDone(s)).toBe(true)
  })
  it('a miss sends the card back', () => {
    const rand = rng(2)
    let s = startLearn(cards, rand)
    const id = s.round[0]
    s = answerLearn(s, true)
    expect(s.cards.find((c) => c.id === id)!.stage).toBe(1)
    s = { ...s, index: 0 }
    s = answerLearn(s, false)
    expect(s.cards.find((c) => c.id === id)!.stage).toBe(0)
  })
  it('a card on stage 1 is asked as typed', () => {
    const rand = rng(3)
    let s = startLearn(cards.slice(0, 4), rand)
    while (!roundDone(s)) s = answerLearn(s, true)
    s = nextRound(s, rand)
    expect(learnQuestion(s, cards.slice(0, 4), rand)!.kind).toBe('typed')
  })
})

describe('Match', () => {
  it('lays out 6 pairs, each term with its definition', () => {
    const tiles = matchBoard(cards, rng(4))
    expect(tiles).toHaveLength(12)
    const t = tiles.find((x) => x.side === 'term')!
    const d = tiles.find((x) => x.cardId === t.cardId && x.side === 'definition')!
    expect(isPair(t, d)).toBe(true)
    expect(isPair(t, t)).toBe(false)
  })
  it('never puts two cards with the same term on the board', () => {
    const dupes = [...cards, { id: 'x', term: 'Nucleus', definition: 'Also the center of an atom', position: 99 }]
    for (let seed = 0; seed < 20; seed++) {
      const terms = matchBoard(dupes, rng(seed), 10).filter((t) => t.side === 'term').map((t) => normalize(t.text))
      expect(new Set(terms).size).toBe(terms.length)
    }
  })
})

describe('practice test', () => {
  it('mixes question kinds and grades them', () => {
    const qs = buildTest(cards, 8, rng(5))
    expect(qs).toHaveLength(8)
    expect(new Set(qs.map((q) => q.kind))).toEqual(new Set(['choice', 'truefalse', 'typed']))
    const perfect = qs.map((q) => (q.kind === 'choice' ? q.answer : q.kind === 'truefalse' ? q.answer : q.answer.toLowerCase()))
    expect(gradeTest(qs, perfect).score).toBe(100)
    expect(gradeTest(qs, qs.map(() => null)).score).toBe(0)
  })
  it('true/false shows the real term about half the time', () => {
    const qs = buildTest(cards, 9, rng(6)).filter((q) => q.kind === 'truefalse')
    for (const q of qs) if (q.kind === 'truefalse') expect(q.answer).toBe(q.shown === q.card.term)
  })
})

describe('review and pasting', () => {
  it('lists studied cards whose review time has come', () => {
    const progress = {
      c0: { card_id: 'c0', box: 0, due_at: '2026-01-01T00:00:00Z', reviews: 2, correct: 1, starred: false },
      c1: { card_id: 'c1', box: 3, due_at: '2099-01-01T00:00:00Z', reviews: 3, correct: 3, starred: false },
      c2: { card_id: 'c2', box: 0, due_at: '2026-01-01T00:00:00Z', reviews: 0, correct: 0, starred: true },
    }
    expect(dueCards(cards, progress, Date.parse('2026-06-01')).map((c) => c.id)).toEqual(['c0'])
  })
  it("reads Quizlet's export, dashes, colons and commas", () => {
    expect(parseCards('perro\tdog\ngato\tcat')).toEqual([{ term: 'perro', definition: 'dog' }, { term: 'gato', definition: 'cat' }])
    expect(parseCards('H2O - water\nNaCl - salt')).toHaveLength(2)
    expect(parseCards('Paris: capital of France\nRome: capital of Italy')[1]).toEqual({ term: 'Rome', definition: 'capital of Italy' })
    expect(parseCards('just some words\nnothing to split')).toEqual([])
  })
  it('shuffles without losing cards', () => {
    expect(shuffle(cards, rng(9)).map((c) => c.id).sort()).toEqual(cards.map((c) => c.id).sort())
  })
})

// Flashcards (supabase/migrations/20261215000200_flashcards.sql): the calls, and the study tools' rules.
// The study tools run here in the browser; what has to last (spaced-review boxes, stars, best scores) is saved
// on the server. Everything below the api is pure so it can be unit tested.
import { supabase } from './supabase'

export type Card = { id: string; term: string; definition: string; position: number }
export type Progress = { card_id: string; box: number; due_at: string; reviews: number; correct: number; starred: boolean }
export type DeckRow = { id: string; title: string; updated_at: string; mine: boolean; class_names: string | null; cards: number; mastered: number; due: number }
export type DeckStats = { best_match_ms: number | null; best_test: number | null }

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export const flashApi = {
  myDecks: () => rpc<DeckRow[]>('my_flash_decks'),
  async deck(id: string) {
    const [d, c, p, s] = await Promise.all([
      supabase.from('flash_decks').select('id, title, owner_id').eq('id', id).maybeSingle(),
      supabase.from('flash_cards').select('id, term, definition, position').eq('deck_id', id).order('position'),
      supabase.from('flash_progress').select('card_id, box, due_at, reviews, correct, starred'),
      supabase.from('flash_deck_stats').select('best_match_ms, best_test').eq('deck_id', id).maybeSingle(),
    ])
    if (d.error || c.error) throw new Error((d.error ?? c.error)!.message)
    if (!d.data) return null
    const cards = (c.data ?? []) as Card[]
    const ids = new Set(cards.map((x) => x.id))
    const progress = Object.fromEntries(((p.data ?? []) as Progress[]).filter((x) => ids.has(x.card_id)).map((x) => [x.card_id, x]))
    return { deck: d.data as { id: string; title: string; owner_id: string }, cards, progress, stats: (s.data ?? { best_match_ms: null, best_test: null }) as DeckStats }
  },
  save: (deck: { id?: string; title: string }, cards: { id?: string; term: string; definition: string }[]) =>
    rpc<string>('save_flash_deck', { p_deck: deck, p_cards: cards }),
  remove: (id: string) => rpc<void>('delete_flash_deck', { p_deck: id }),
  openToClass: (deck: string, cls: string, on: boolean) => rpc<void>('set_flash_deck_class', { p_deck: deck, p_class: cls, p_on: on }),
  review: (card: string, correct: boolean) => rpc<{ box: number; due_at: string }>('flash_review', { p_card: card, p_correct: correct }),
  star: (card: string, on: boolean) => rpc<void>('flash_star', { p_card: card, p_on: on }),
  record: (deck: string, matchMs: number | null, test: number | null) => rpc<DeckStats>('flash_record', { p_deck: deck, p_match_ms: matchMs, p_test: test }),
  classProgress: (deck: string, cls: string) =>
    rpc<{ name: string; email: string; studied: number; mastered: number; due: number; last: string | null }[]>('flash_class_progress', { p_deck: deck, p_class: cls }),
}

// ---------------------------------------------------------------- randomness

export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(list: T[], rand: () => number = Math.random): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ---------------------------------------------------------------- typed answers

/** Lowercase, no accents, no punctuation or extra spaces, no leading "the"/"a"/"an". */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(the|a|an) /, '')
}

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

/** 'right', 'close' (one typo in a longer answer: counted right, with the spelling shown), or 'wrong'. */
export function checkTyped(given: string, answer: string): 'right' | 'close' | 'wrong' {
  const g = normalize(given)
  const a = normalize(answer)
  if (!g) return 'wrong'
  if (g === a) return 'right'
  if (a.length >= 5 && distance(g, a) <= 1) return 'close'
  // Answers written as "x / y" or "x, y" accept either part.
  const parts = answer.split(/\s*[/;]\s*|\s*,\s*/).map(normalize).filter(Boolean)
  if (parts.length > 1 && parts.includes(g)) return 'right'
  return 'wrong'
}

// ---------------------------------------------------------------- Learn

/**
 * Learn mode: each card is asked as multiple choice first; once that's right it's asked as a typed answer; a
 * right typed answer masters it. A miss sends the card back a step. Rounds hold up to 7 cards so it stays short.
 */
export type LearnCard = { id: string; stage: 0 | 1 | 2 } // 0 new, 1 chose right, 2 mastered
export type LearnState = { cards: LearnCard[]; round: string[]; index: number; rounds: number }
export type LearnQuestion = { card: Card; kind: 'choice'; choices: string[]; answer: number } | { card: Card; kind: 'typed' }

export const ROUND_SIZE = 7

export function startLearn(cards: Card[], rand: () => number): LearnState {
  const s: LearnState = { cards: cards.map((c) => ({ id: c.id, stage: 0 })), round: [], index: 0, rounds: 0 }
  return nextRound(s, rand)
}

export function nextRound(s: LearnState, rand: () => number): LearnState {
  const left = s.cards.filter((c) => c.stage < 2)
  // Cards further along come first, so a round finishes some cards instead of starting many.
  const order = [...shuffle(left.filter((c) => c.stage === 1), rand), ...shuffle(left.filter((c) => c.stage === 0), rand)]
  return { ...s, round: order.slice(0, ROUND_SIZE).map((c) => c.id), index: 0, rounds: s.rounds + 1 }
}

export function learnQuestion(s: LearnState, all: Card[], rand: () => number): LearnQuestion | null {
  const id = s.round[s.index]
  if (!id) return null
  const card = all.find((c) => c.id === id)!
  const stage = s.cards.find((c) => c.id === id)!.stage
  // A tiny deck has too few terms for good choices: type it.
  if (stage === 1 || all.length < 3) return { card, kind: 'typed' }
  const wrong = shuffle(all.filter((c) => c.id !== id && normalize(c.term) !== normalize(card.term)), rand).slice(0, 3).map((c) => c.term)
  const choices = shuffle([card.term, ...wrong], rand)
  return { card, kind: 'choice', choices, answer: choices.indexOf(card.term) }
}

export function answerLearn(s: LearnState, right: boolean): LearnState {
  const id = s.round[s.index]
  const cards = s.cards.map((c) => (c.id !== id ? c : { ...c, stage: (right ? Math.min(2, c.stage + 1) : Math.max(0, c.stage - 1)) as 0 | 1 | 2 }))
  return { ...s, cards, index: s.index + 1 }
}

export const roundDone = (s: LearnState) => s.index >= s.round.length
export const learnDone = (s: LearnState) => s.cards.every((c) => c.stage === 2)
export const learnProgress = (s: LearnState) => s.cards.reduce((n, c) => n + c.stage, 0) / (2 * Math.max(1, s.cards.length))

// ---------------------------------------------------------------- Match

export type Tile = { key: string; cardId: string; side: 'term' | 'definition'; text: string }

/** Up to 6 cards as 12 tiles, shuffled. Match each term to its definition against the clock. */
export function matchBoard(cards: Card[], rand: () => number, pairs = 6): Tile[] {
  // Two cards with the same term (or definition) can't both be on the board: either tile would match.
  const seen = new Set<string>()
  const pick: Card[] = []
  for (const c of shuffle(cards, rand)) {
    const k1 = 't:' + normalize(c.term)
    const k2 = 'd:' + normalize(c.definition)
    if (seen.has(k1) || seen.has(k2)) continue
    seen.add(k1)
    seen.add(k2)
    pick.push(c)
    if (pick.length >= pairs) break
  }
  return shuffle(
    pick.flatMap((c) => [
      { key: c.id + ':t', cardId: c.id, side: 'term' as const, text: c.term },
      { key: c.id + ':d', cardId: c.id, side: 'definition' as const, text: c.definition },
    ]),
    rand,
  )
}

export const isPair = (a: Tile, b: Tile) => a.cardId === b.cardId && a.side !== b.side

// ---------------------------------------------------------------- practice test

export type TestQuestion =
  | { kind: 'choice'; card: Card; prompt: string; choices: string[]; answer: number }
  | { kind: 'truefalse'; card: Card; prompt: string; shown: string; answer: boolean }
  | { kind: 'typed'; card: Card; prompt: string; answer: string }

/** A practice test from the deck: a mix of multiple choice, true/false and typed questions. */
export function buildTest(cards: Card[], count: number, rand: () => number): TestQuestion[] {
  const pick = shuffle(cards, rand).slice(0, Math.min(count, cards.length))
  return pick.map((card, i) => {
    const others = cards.filter((c) => c.id !== card.id && normalize(c.term) !== normalize(card.term))
    const kind = others.length < 1 ? 'typed' : (['choice', 'truefalse', 'typed', 'choice'] as const)[i % 4]
    if (kind === 'choice' && others.length >= 1) {
      const choices = shuffle([card.term, ...shuffle(others, rand).slice(0, 3).map((c) => c.term)], rand)
      return { kind, card, prompt: card.definition, choices, answer: choices.indexOf(card.term) }
    }
    if (kind === 'truefalse') {
      const truth = rand() < 0.5
      const shown = truth ? card.term : shuffle(others, rand)[0].term
      return { kind, card, prompt: card.definition, shown, answer: truth }
    }
    return { kind: 'typed', card, prompt: card.definition, answer: card.term }
  })
}

export type TestAnswer = number | boolean | string | null

export function gradeTest(qs: TestQuestion[], answers: TestAnswer[]): { right: boolean[]; score: number } {
  const right = qs.map((q, i) => {
    const a = answers[i]
    if (q.kind === 'choice') return a === q.answer
    if (q.kind === 'truefalse') return a === q.answer
    return typeof a === 'string' && checkTyped(a, q.answer) !== 'wrong'
  })
  return { right, score: qs.length ? Math.round((100 * right.filter(Boolean).length) / qs.length) : 0 }
}

// ---------------------------------------------------------------- review and pasting

/** Cards due for spaced review: studied before, and their next review time has come. */
export function dueCards(cards: Card[], progress: Record<string, Progress>, now = Date.now()): Card[] {
  return cards.filter((c) => {
    const p = progress[c.id]
    return p && p.reviews > 0 && Date.parse(p.due_at) <= now
  })
}

/**
 * Cards from pasted text: one card per line, term and definition separated by a tab (Quizlet's export and
 * spreadsheet cells), " - ", " : " or a comma. Lines that don't split are skipped.
 */
export function parseCards(text: string): { term: string; definition: string }[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean)
  const seps = [/\t+/, / [-–—] /, /\s*:\s+/, /\s*,\s*/]
  const sep = seps.find((re) => lines.filter((l) => re.test(l)).length >= Math.max(1, Math.ceil(lines.length * 0.8)))
  if (!sep) return []
  return lines
    .map((l) => {
      const m = l.match(sep)
      if (!m || m.index === undefined) return null
      const term = l.slice(0, m.index).trim().slice(0, 300)
      const definition = l.slice(m.index + m[0].length).trim().slice(0, 1000)
      return term && definition ? { term, definition } : null
    })
    .filter((x): x is { term: string; definition: string } => x !== null)
    .slice(0, 300)
}

export function formatTime(ms: number): string {
  return (ms / 1000).toFixed(1) + 's'
}

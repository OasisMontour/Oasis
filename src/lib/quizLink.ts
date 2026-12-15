// Client side of the quiz-link Edge Function (supabase/functions/_shared/quizLink.ts), plus the Quizlet flashcard
// reader, which needs no server. Questions only land in the set editor; nothing is saved until the teacher saves.
import { invokeFn } from './invokeFn'
import { MAX_CHOICES, type SetQuestion } from './games'
import { tx } from '../i18n'

export type QuizSite = 'kahoot' | 'wayground' | 'quizlet' | 'blooket'
export type LinkWarning = { code: string; n: number; kind?: string }
export type LinkImport = { site: QuizSite | null; title: string; questions: SetQuestion[]; warnings: string[] }
export type LinkResult = ({ ok: true } & LinkImport) | { ok: false; error: string; site?: QuizSite }

export const SITE_NAMES: Record<QuizSite, string> = { kahoot: 'Kahoot', wayground: 'Wayground (Quizizz)', quizlet: 'Quizlet', blooket: 'Blooket' }

const hostIs = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

/** Which site a typed link is from, so the right instructions show before anything is sent. */
export function linkSite(input: string): QuizSite | null {
  try {
    const s = input.trim()
    const host = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).hostname.toLowerCase()
    if (hostIs(host, 'kahoot.it') || hostIs(host, 'kahoot.com')) return 'kahoot'
    if (hostIs(host, 'wayground.com') || hostIs(host, 'quizizz.com')) return 'wayground'
    if (hostIs(host, 'quizlet.com')) return 'quizlet'
    if (hostIs(host, 'blooket.com')) return 'blooket'
  } catch {
    // not a link
  }
  return null
}

const KINDS: Record<string, () => string> = {
  slide: () => tx('an info slide'),
  poll: () => tx('a poll'),
  word_cloud: () => tx('a word cloud'),
  typed: () => tx('a type-the-answer question'),
  order: () => tx('a put-in-order question'),
  match: () => tx('a matching or sorting question'),
  slider: () => tx('a slider question'),
  pin: () => tx('a pick-a-spot question'),
}

/** The server's warning codes in the teacher's language. */
export function warningText(w: LinkWarning): string {
  const n = w.n
  switch (w.code) {
    case 'skipped_type':
      return tx('Question {n}: skipped, it is {kind}. Oasis games are multiple choice.', { n, kind: (KINDS[w.kind ?? ''] ?? (() => tx('a question type Oasis games don\'t have')))() })
    case 'no_text':
      return tx('Question {n}: skipped, it has no text (only a picture or video).', { n })
    case 'picture_answer':
      return tx('Question {n}: a picture-only answer was left out.', { n })
    case 'kept_choices':
      return tx('Question {n}: kept {max} of the answers, including the right one.', { n, max: MAX_CHOICES })
    case 'too_few_choices':
      return tx('Question {n}: skipped, it has fewer than 2 answers with text.', { n })
    case 'many_right':
      return tx('Question {n}: had more than one right answer. Oasis games use one, so it kept the first. Check it.', { n })
    case 'no_right':
      return tx('Question {n}: no right answer was marked. Pick one before saving.', { n })
    case 'truncated':
      return tx('Only the first {n} questions were brought over.', { n })
    default:
      return tx('Question {n}: check it.', { n })
  }
}

type Raw = { ok: true; site: QuizSite | null; title: string; questions: SetQuestion[]; warnings: LinkWarning[] } | { ok: false; error: string; site?: QuizSite }

function done(data: Raw | null, error: Error | null): LinkResult {
  if (error || !data) return { ok: false, error: 'network' }
  if (!data.ok) return data
  return { ok: true, site: data.site, title: data.title ?? '', questions: data.questions ?? [], warnings: (data.warnings ?? []).map(warningText) }
}

/** A Kahoot or Wayground link -> the quiz, question for question. */
export async function importFromLink(url: string): Promise<LinkResult> {
  const { data, error } = await invokeFn<Raw>('quiz-link', { url })
  return done(data, error)
}

/** A quiz the teacher pasted (Blooket page, a document...) -> questions, formatted by AI. Uses one AI draft. */
export async function formatWithAi(text: string): Promise<LinkResult> {
  const { data, error } = await invokeFn<Raw>('quiz-link', { text, authorized: true })
  return done(data, error)
}

export const AI_FORMAT_MIN = 20
export const AI_FORMAT_MAX = 12000

export function quizLinkError(code: string, site?: QuizSite | null): string {
  const name = site ? SITE_NAMES[site] : ''
  switch (code) {
    case 'bad_link':
      return tx('Oasis can read links from Kahoot and Wayground (Quizizz). For Quizlet and Blooket, paste the set below.')
    case 'no_quiz_id':
      return tx("That link doesn't point to one quiz. Open the quiz on {site} and copy the link from the address bar.", { site: name })
    case 'not_public':
      return tx("{site} wouldn't share that quiz. Make it public (or visible to everyone with the link) on {site}, then try again.", { site: name })
    case 'site_unreachable':
      return tx("Couldn't reach {site} just now. Try again in a minute.", { site: name })
    case 'site_changed':
      return tx("{site} sent something Oasis doesn't recognize. Use their spreadsheet export, or paste the questions below.", { site: name })
    case 'no_questions':
      return tx('That quiz has no multiple-choice questions Oasis games can use.')
    case 'teacher_cap':
      return tx("You've used today's AI drafts. They reset tomorrow. You can still write questions yourself.")
    case 'monthly_cap':
      return tx("Oasis has used this month's free AI drafts. You can still write questions yourself.")
    case 'disabled':
      return tx("AI drafts are turned off right now. You can still write questions yourself.")
    case 'not_configured':
      return tx("AI drafts aren't set up on this Oasis server yet.")
    case 'too_short':
      return tx('Paste the whole quiz: questions and their answers.')
    case 'too_long':
      return tx("That's too much at once. Paste up to {v0} characters, then do the rest in a second go.", { v0: AI_FORMAT_MAX.toLocaleString() })
    case 'unavailable':
      return tx("The free AI services are busy or didn't give usable questions. Try again in a minute, or write questions yourself. This try didn't count against your limit.")
    case 'network':
      return tx("Couldn't reach Oasis. Check your connection and try again.")
    default:
      return tx("That didn't work this time. Try again, or paste the questions below.")
  }
}

// ---------------------------------------------------------------- Quizlet flashcards

/** Picks deterministically, so the same set always imports the same way. */
function hash(s: string): number {
  let h = 0
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

/**
 * Quizlet's Export text (term, Tab, definition; one card per line, the default) -> multiple-choice questions.
 * The definition is the question, its term is the right answer, and 3 other terms from the set are the wrong ones.
 * Also takes "term - definition" lines. Null when the text doesn't look like flashcards.
 */
export function importFlashcards(text: string): { questions: SetQuestion[]; warnings: string[] } | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean)
  if (lines.length < 2) return null
  const sep = lines.every((l) => l.includes('\t')) ? '\t' : lines.every((l) => / [-–—] /.test(l)) ? / [-–—] / : null
  if (!sep) return null
  const cards: { term: string; def: string }[] = []
  for (const l of lines) {
    const at = typeof sep === 'string' ? l.indexOf(sep) : l.search(sep)
    const len = typeof sep === 'string' ? 1 : (l.match(sep)?.[0].length ?? 3)
    const term = l.slice(0, at).trim().slice(0, 200)
    const def = l.slice(at + len).trim().slice(0, 500)
    if (term && def) cards.push({ term, def })
  }
  const terms = [...new Map(cards.map((c) => [c.term.toLowerCase(), c.term])).values()]
  if (cards.length < 2 || terms.length < 2) return null
  const warnings: string[] = []
  if (terms.length < 4) warnings.push(tx('This set has only {n} different terms, so each question has {n} choices.', { n: terms.length }))
  const questions: SetQuestion[] = []
  for (const c of cards.slice(0, 100)) {
    const others = terms.filter((t) => t.toLowerCase() !== c.term.toLowerCase())
    const h = hash(c.def)
    const wrong: string[] = []
    for (let i = 0; i < others.length && wrong.length < 3; i++) wrong.push(others[(h + i * 7) % others.length])
    const choices = [...new Set(wrong)]
    const at = h % (choices.length + 1)
    choices.splice(at, 0, c.term)
    questions.push({ prompt: c.def, choices, correct_index: at, time_limit_s: 20 })
  }
  if (cards.length > 100) warnings.push(tx('Only the first {n} questions were brought over.', { n: 100 }))
  return { questions, warnings }
}

// Class games (supabase/migrations/20261203000000_games.sql): question sets, live games students join with a
// code, and solo practice. The server does all scoring and timing; these are the calls and the shapes they return.
import { supabase } from './supabase'
import { tx } from '../i18n'

export type GameMode = 'race' | 'teams' | 'coins' | 'caravan'
export type GameStatus = 'lobby' | 'question' | 'reveal' | 'play' | 'done'
export type PowerUp = 'double' | 'shield'

export type SetQuestion = { prompt: string; choices: string[]; correct_index: number | null; time_limit_s: number }
export type BoardRow = { name: string; score: number; team: number | null; student_id: string; rank: number }
export type TeamRow = { team: number; members: number; score: number }

export type HostState = {
  id: string
  code: string
  mode: GameMode
  title: string
  class_id: string
  status: GameStatus
  index: number
  total: number
  team_count: number | null
  ms_left: number
  question: { prompt: string; choices: string[]; correct_index: number; time_limit_s: number } | null
  answered: number
  counts: number[] | null
  players: { student_id: string; name: string; team: number | null; score: number }[]
  board: BoardRow[]
  teams: TeamRow[] | null
}

export type PlayerState = {
  status: GameStatus
  mode: GameMode
  title: string
  index: number
  total: number
  ms_left: number
  question: { prompt: string; choices: string[]; time_limit_s: number; correct_index: number | null } | null
  my_answer: { choice: number; correct: boolean | null; points: number | null } | null
  me: { name: string; team: number | null; score: number; streak: number; double_next: boolean; shield_next: boolean; rank: number }
  players: number
  board: BoardRow[] | null
  teams: TeamRow[] | null
}

export type GameUnlock =
  | { unlocked: true; need?: number; assignment_id?: string; title?: string; class_name?: string; score?: number | null; finished?: boolean; started?: boolean; due_at?: string | null }
  | { unlocked: false; need: number; assignment_id: string; title: string; class_name: string; score: number | null; finished: boolean; started: boolean; due_at: string | null }

export type PracticeSet = { set_id: string; title: string; class_name: string; questions: number; best: number | null }
export type SoloQuestion = { index: number; prompt: string; choices: string[]; time_limit_s: number }
export type SoloStart = { run_id: string; title: string; total: number; score: number; question: SoloQuestion | null }
export type SoloResult = {
  correct: boolean
  correct_index: number
  points: number
  score: number
  right: number
  total: number
  done: boolean
  question: SoloQuestion | null
}

export const MODES: readonly GameMode[] = ['race', 'teams', 'coins', 'caravan']
/** Modes where players are split into teams as they join. Caravan has one team per camp on its map. */
export const teamModes = (m: GameMode) => m === 'teams' || m === 'caravan'
export const maxTeams = (m: GameMode) => (m === 'caravan' ? 4 : 6)
export const POWER_UPS: readonly { id: PowerUp; cost: number }[] = [
  { id: 'double', cost: 300 },
  { id: 'shield', cost: 200 },
]
export const TIME_LIMITS = [5, 10, 15, 20, 30, 45, 60, 90, 120] as const
export const MAX_CHOICES = 6
/** How often screens ask the server for the game's state. */
export const POLL_MS = 1000

export function modeName(m: GameMode): string {
  return m === 'race' ? tx('Speed race') : m === 'teams' ? tx('Team race') : m === 'caravan' ? tx('Caravan') : tx('Coin rush')
}

export function modeBlurb(m: GameMode): string {
  if (m === 'race') return tx('Everyone for themselves. Right answers score 500 points, plus up to 500 more for speed.')
  if (m === 'teams') return tx("Students are split into teams as they join. A team's score is its players' average, so small teams aren't behind.")
  if (m === 'caravan') return tx('Teams explore a desert map. Answering questions at wells earns water for walking; carry relics home to score. Everyone plays at their own pace.')
  return tx('Right answers earn coins, with a bonus for a streak. Between questions, players spend coins on power-ups.')
}

export function powerUpName(p: PowerUp): string {
  return p === 'double' ? tx('Double') : tx('Shield')
}

export function powerUpBlurb(p: PowerUp): string {
  return p === 'double' ? tx('Your next right answer is worth twice as much.') : tx('If your next answer is wrong, you keep your streak.')
}

const TEAM_COLORS = ['#d1495b', '#2e86ab', '#e0a100', '#3c9d5d', '#7b5ea7', '#e07a1f']
export function teamName(t: number): string {
  return [tx('Red team'), tx('Blue team'), tx('Gold team'), tx('Green team'), tx('Purple team'), tx('Orange team')][t - 1] ?? tx('Team {n}', { n: t })
}
export const teamColor = (t: number) => TEAM_COLORS[(t - 1) % TEAM_COLORS.length]

/** Answer buttons get a color and a shape, so they're told apart without relying on color alone. */
export const CHOICE_SHAPES = ['▲', '◆', '●', '■', '★', '⬟'] as const
export const CHOICE_CLASSES = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'] as const

/** Codes are 6 digits; people type spaces or dashes ("123 456"). */
export function cleanCode(input: string): string | null {
  const d = input.replace(/[\s-]/g, '')
  return /^[0-9]{6}$/.test(d) ? d : null
}

export const formatCode = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`

export function ordinal(n: number): string {
  return tx('#{n}', { n })
}

/** Server error messages from the game functions, in the player's language. */
export function gameError(e: { message?: string } | null | undefined): string {
  const m = e?.message ?? ''
  if (/failed to fetch|network|load failed|timeout/i.test(m)) return tx("Couldn't reach Oasis. Check your Wi-Fi, then try again.")
  const t = tx(m.replace(/^question \d+: /, ''))
  return t ? t[0].toUpperCase() + t.slice(1) : tx('Something went wrong. Try again.')
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export const api = {
  saveSet: (set: { id?: string; title: string }, questions: SetQuestion[]) =>
    rpc<string>('save_game_set', { p_set: set, p_questions: questions }),
  setFromLesson: (lessonId: string) => rpc<string>('game_set_from_lesson', { p_lesson: lessonId }),
  deleteSet: (setId: string) => rpc<void>('delete_game_set', { p_set: setId }),
  setPractice: (setId: string, classId: string, on: boolean) => rpc<void>('set_game_practice', { p_set: setId, p_class: classId, p_on: on }),
  practiceResults: (setId: string) =>
    rpc<{ name: string; email: string; runs: number; best: number; best_right: number; last: string }[]>('practice_results', { p_set: setId }),
  /** classId: the class for a teacher's game; null for a student's (anyone with the code can join). */
  createGame: (setId: string, classId: string | null, mode: GameMode, teams?: number) =>
    rpc<{ id: string; code: string }>('create_game', { p_set: setId, p_class: classId, p_mode: mode, p_teams: teamModes(mode) ? teams : null }),
  /** Moves on only if the game is still at fromStatus / fromIndex (what the host's screen showed). */
  advance: (gameId: string, fromStatus?: string, fromIndex?: number) =>
    rpc<void>('game_advance', { p_game: gameId, p_from_status: fromStatus ?? null, p_from_index: fromIndex ?? null }),
  end: (gameId: string) => rpc<void>('game_end', { p_game: gameId }),
  removePlayer: (gameId: string, studentId: string) => rpc<void>('game_remove_player', { p_game: gameId, p_student: studentId }),
  hostState: (gameId: string) => rpc<HostState>('game_host_state', { p_game: gameId }),
  join: (code: string) => rpc<string>('join_game', { p_code: code }),
  state: (gameId: string) => rpc<PlayerState>('game_state', { p_game: gameId }),
  answer: (gameId: string, index: number, choice: number) => rpc<void>('game_answer', { p_game: gameId, p_index: index, p_choice: choice }),
  buy: (gameId: string, item: PowerUp) => rpc<void>('game_buy', { p_game: gameId, p_item: item }),
  practiceSets: () => rpc<PracticeSet[]>('practice_sets'),
  /** Learn first, then play: are this student's games unlocked, and if not, which assignment to finish. */
  myGameUnlock: () => rpc<GameUnlock>('my_game_unlock'),
  /** Teacher, per class: the score needed on the latest assignment. 0 turns the rule off. */
  setGameUnlockScore: (classId: string, score: number) => rpc<void>('set_game_unlock_score', { p_class: classId, p_score: score }),
  soloStart: (setId: string) => rpc<SoloStart>('solo_start', { p_set: setId }),
  soloAnswer: (runId: string, index: number, choice: number) => rpc<SoloResult>('solo_answer', { p_run: runId, p_index: index, p_choice: choice }),
}

/** Problems that stop a set from saving, checked before sending (the server checks again). */
export function setProblems(title: string, questions: SetQuestion[]): string[] {
  const out: string[] = []
  if (!title.trim()) out.push(tx('Give the set a title.'))
  questions.forEach((q, i) => {
    const n = i + 1
    if (!q.prompt.trim()) out.push(tx('Question {n}: write the question.', { n }))
    if (q.choices.length < 2) out.push(tx('Question {n}: add at least 2 choices.', { n }))
    if (q.choices.some((c) => !c.trim())) out.push(tx('Question {n}: fill in every choice or remove the empty ones.', { n }))
    if (q.correct_index === null || q.correct_index >= q.choices.length) out.push(tx('Question {n}: pick the right answer.', { n }))
  })
  return out
}

export const blankSetQuestion = (): SetQuestion => ({ prompt: '', choices: ['', ''], correct_index: null, time_limit_s: 20 })

/** Removing a choice keeps the right answer pointing at the same choice (or clears it if that one went). */
export function removeSetChoice(q: SetQuestion, i: number): SetQuestion {
  const choices = q.choices.filter((_, j) => j !== i)
  const ci = q.correct_index === null ? null : q.correct_index === i ? null : q.correct_index > i ? q.correct_index - 1 : q.correct_index
  return { ...q, choices, correct_index: ci }
}

/** A countdown that runs smoothly between polls: the server's ms_left, minus time since it arrived. */
export function msLeftNow(msLeft: number, receivedAt: number, now: number): number {
  return Math.max(0, msLeft - (now - receivedAt))
}

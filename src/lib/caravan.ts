// Caravan, the map game mode (supabase/migrations/20261204000000_caravan.sql). Players walk a desert map one
// tile at a time, answer questions at wells for water, and carry relics home to their team's camp.
// The server owns everything; the client walks ahead on its own copy of the rules (so steps feel instant) and
// sends its steps about once a second. If the server disagrees, the client snaps to the server's position.
import { supabase } from './supabase'

export type Dir = 'U' | 'D' | 'L' | 'R'

export type CaravanPlayer = { id: string; name: string; team: number; x: number; y: number; carrying: boolean; relics: number }
export type CaravanTeam = { team: number; members: number; score: number }
export type CaravanQuestion = { prompt: string; choices: string[]; time_limit_s: number; ms_left: number }

type Shared = {
  status: 'lobby' | 'play' | 'done'
  paused: boolean
  ms_left: number
  title: string
  team_count: number
  players: CaravanPlayer[]
  /** Spots (y * width + x) with a relic on them right now. */
  relics: number[]
  teams: CaravanTeam[]
}

export type CaravanState = Shared & {
  map: string[] | null
  me: {
    id: string
    team: number
    x: number | null
    y: number | null
    water: number | null
    carrying: boolean | null
    relics: number
    last_well: number | null
    question: CaravanQuestion | null
  }
}

export type CaravanHostState = Shared & {
  id: string
  code: string
  map: string[]
  answers: { right: number; total: number }
  hardest: { prompt: string; right: number; total: number } | null
}

export type CaravanAnswer = { correct: boolean; correct_index: number; water: number }

/** Must match caravan_rule() in the migration. */
export const RULES = { startWater: 15, maxWater: 40, wellWater: 5, relicRespawnS: 20 } as const
/** The client walks at 4 steps a second; the server allows 5 (with a short burst), so network jitter never cuts a walk. */
export const STEP_MS = 250
/** How often the player's screen syncs (send steps, get everyone else). */
export const SYNC_MS = 1000
export const MAX_PATH = 20
export const GAME_MINUTES = [3, 5, 8, 10, 15, 20] as const

const BLOCKED = new Set(['#', '~', 'P'])

export function tileAt(map: readonly string[], x: number, y: number): string {
  if (y < 0 || y >= map.length || x < 0 || x >= map[y].length) return ''
  return map[y][x]
}

export function walkable(map: readonly string[], x: number, y: number): boolean {
  const t = tileAt(map, x, y)
  return t !== '' && !BLOCKED.has(t)
}

export const spotOf = (map: readonly string[], x: number, y: number) => y * map[0].length + x

export function stepFrom(x: number, y: number, d: Dir): [number, number] {
  return [x + (d === 'L' ? -1 : d === 'R' ? 1 : 0), y + (d === 'U' ? -1 : d === 'D' ? 1 : 0)]
}

/** Where a team's camp marker is. */
export function campOf(map: readonly string[], team: number): [number, number] | null {
  for (let y = 0; y < map.length; y++) {
    const x = map[y].indexOf(String(team))
    if (x >= 0) return [x, y]
  }
  return null
}

export function inCamp(map: readonly string[], team: number, x: number, y: number): boolean {
  const c = campOf(map, team)
  return !!c && Math.abs(x - c[0]) <= 1 && Math.abs(y - c[1]) <= 1
}

export const KEY_DIRS: Record<string, Dir> = {
  ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R', w: 'U', s: 'D', a: 'L', d: 'R', W: 'U', S: 'D', A: 'L', D: 'R',
}

/**
 * The next step on a shortest path to (tx, ty), or null if it can't be reached. Used for tap-to-walk, so a
 * student can click a far tile and walk around rocks to it. Breadth-first search; the map is 32x19.
 */
export function nextStepTo(map: readonly string[], x: number, y: number, tx: number, ty: number): Dir | null {
  if (!walkable(map, tx, ty) || (x === tx && y === ty)) return null
  const w = map[0].length
  const first = new Map<number, Dir>()
  const queue: [number, number][] = [[x, y]]
  const seen = new Set([y * w + x])
  while (queue.length) {
    const [cx, cy] = queue.shift()!
    for (const d of ['U', 'D', 'L', 'R'] as Dir[]) {
      const [nx, ny] = stepFrom(cx, cy, d)
      const k = ny * w + nx
      if (seen.has(k) || !walkable(map, nx, ny)) continue
      seen.add(k)
      first.set(k, first.get(cy * w + cx) ?? d)
      if (nx === tx && ny === ty) return first.get(k)!
      queue.push([nx, ny])
    }
  }
  return null
}

/** Can this player ask for a question where they stand? (Same test the server makes.) */
export function canAsk(map: readonly string[], x: number, y: number, water: number, lastWell: number | null): boolean {
  return (tileAt(map, x, y) === 'W' && lastWell !== spotOf(map, x, y)) || water < 1
}

/** 0:00-style countdown. */
export function clock(ms: number) {
  const t = Math.ceil(ms / 1000)
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export const caravanApi = {
  start: (gameId: string, minutes: number) => rpc<void>('caravan_start', { p_game: gameId, p_minutes: minutes }),
  pause: (gameId: string, paused: boolean) => rpc<void>('caravan_pause', { p_game: gameId, p_paused: paused }),
  hostState: (gameId: string) => rpc<CaravanHostState>('caravan_host_state', { p_game: gameId }),
  sync: (gameId: string, path: string, ask: boolean, withMap: boolean) =>
    rpc<CaravanState>('caravan_sync', { p_game: gameId, p_path: path, p_ask: ask, p_map: withMap }),
  answer: (gameId: string, choice: number) => rpc<CaravanAnswer>('caravan_answer', { p_game: gameId, p_choice: choice }),
}

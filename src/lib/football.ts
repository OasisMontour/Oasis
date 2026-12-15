// Dune League Football: an original arcade football game for Oasis, unlocked by the learn-first rule
// (20261215000000_game_unlock.sql). This file holds the rules between plays: the season, opponents, upgrades,
// downs, scoring, the simulated opponent drives, and the shape of the save. The live play itself is in
// footballEngine.ts, and the screen in pages/StudentFootball.tsx.
//
// Everything here is pure (randomness comes in as a function) so it can be unit tested.

export const SAVE_VERSION = 1
export const FIELD_LENGTH = 100
export const DRIVES_PER_GAME = 6
export const SEASON_WEEKS = 8
export const CUP_WINS_NEEDED = 5
export const MAX_LEVEL = 5

export type UpgradeKey = 'arm' | 'hands' | 'speed' | 'line' | 'defense' | 'kick'
export const UPGRADES: UpgradeKey[] = ['arm', 'hands', 'speed', 'line', 'defense', 'kick']

export const TEAM_COLORS = ['#e2582f', '#2f8fe2', '#2fb37a', '#8a4fe0', '#e0b12f', '#e03f7a'] as const

/** The league's other teams. Strength 1-8 sets how often their drives score. */
export const OPPONENTS: { name: string; color: string; strength: number }[] = [
  { name: 'Mesa Coyotes', color: '#c9783b', strength: 1 },
  { name: 'Salt Flat Comets', color: '#7fb3d5', strength: 2 },
  { name: 'Cactus Crushers', color: '#4f8a3c', strength: 3 },
  { name: 'Red Rock Rattlers', color: '#b33a3a', strength: 4 },
  { name: 'Canyon Hawks', color: '#6b4f9e', strength: 5 },
  { name: 'Dune Riders', color: '#d4a64a', strength: 6 },
  { name: 'Mirage Monsoons', color: '#3a8f9e', strength: 7 },
  { name: 'Sunset Scorpions', color: '#e06a3a', strength: 8 },
]
export const CUP_OPPONENT = { name: 'Oasis All-Stars', color: '#f2d16b', strength: 9 }

export type Drive = { los: number; down: number; toGo: number }

export type LiveGame = {
  week: number // 0..7, or SEASON_WEEKS for the Cup final
  me: number
  them: number
  drivesDone: number
  drive: Drive
  log: string[] // short event codes, newest last (see eventText in the page)
}

export type SeasonResult = { week: number; me: number; them: number }

export type Save = {
  v: number
  team: { name: string; color: string }
  year: number
  week: number // next week to play: 0..SEASON_WEEKS (Cup), SEASON_WEEKS + 1 = season over
  results: SeasonResult[]
  cups: number
  coins: number
  upgrades: Record<UpgradeKey, number>
  stats: { games: number; wins: number; tds: number; yards: number; catches: number }
  game: LiveGame | null
}

export function newSave(name: string, color: string): Save {
  return {
    v: SAVE_VERSION,
    team: { name: cleanTeamName(name), color: TEAM_COLORS.includes(color as (typeof TEAM_COLORS)[number]) ? color : TEAM_COLORS[0] },
    year: 1,
    week: 0,
    results: [],
    cups: 0,
    coins: 0,
    upgrades: { arm: 0, hands: 0, speed: 0, line: 0, defense: 0, kick: 0 },
    stats: { games: 0, wins: 0, tds: 0, yards: 0, catches: 0 },
    game: null,
  }
}

export function cleanTeamName(name: string): string {
  const t = name.replace(/\s+/g, ' ').trim().slice(0, 24)
  return t || 'Oasis Oryx'
}

// ---------------------------------------------------------------- season

export function opponentFor(save: Pick<Save, 'week' | 'year'>): { name: string; color: string; strength: number } {
  const base = save.week >= SEASON_WEEKS ? CUP_OPPONENT : OPPONENTS[save.week]
  // Each new season the league gets a little better.
  return { ...base, strength: base.strength + (save.year - 1) }
}

export const wins = (s: Pick<Save, 'results'>) => s.results.filter((r) => r.me > r.them).length

/** After the 8 regular weeks: a Cup final if they won enough, otherwise the season is over. */
export function nextWeek(s: Save): number {
  if (s.week < SEASON_WEEKS - 1) return s.week + 1
  if (s.week === SEASON_WEEKS - 1 && wins(s) >= CUP_WINS_NEEDED) return SEASON_WEEKS
  return SEASON_WEEKS + 1
}

export function startNextSeason(s: Save): Save {
  return { ...s, year: s.year + 1, week: 0, results: [], game: null }
}

// ---------------------------------------------------------------- upgrades

export function upgradeCost(level: number): number {
  return Math.round(80 * Math.pow(level + 1, 1.5))
}

export function buyUpgrade(s: Save, k: UpgradeKey): Save | null {
  const lvl = s.upgrades[k]
  if (lvl >= MAX_LEVEL) return null
  const cost = upgradeCost(lvl)
  if (s.coins < cost) return null
  return { ...s, coins: s.coins - cost, upgrades: { ...s.upgrades, [k]: lvl + 1 } }
}

/** What the upgrades do in a play (footballEngine.ts). */
export function ratings(u: Save['upgrades']) {
  return {
    armSpeed: 24 + u.arm * 3, // yards per second the ball flies
    catchRadius: 1.4 + u.hands * 0.18, // yards
    runSpeed: 7.6 + u.speed * 0.35, // yards per second
    sackTime: 2.6 + u.line * 0.3, // seconds before the rusher gets home
    defense: u.defense,
    kick: u.kick,
  }
}

// ---------------------------------------------------------------- drives

export function startGame(s: Save): Save {
  return { ...s, game: { week: s.week, me: 0, them: 0, drivesDone: 0, drive: { los: 25, down: 1, toGo: 10 }, log: [] } }
}

export type PlayOutcome =
  | { kind: 'gain'; yards: number } // a tackle, run out of bounds or a sack (negative)
  | { kind: 'incomplete' }
  | { kind: 'td'; yards: number }
  | { kind: 'int' }

/**
 * One of my plays, applied to the drive. Returns the new drive, or null when the drive is over (touchdown,
 * interception or turnover on downs), with what happened.
 */
export function applyPlay(d: Drive, o: PlayOutcome): { drive: Drive | null; event: 'td' | 'int' | 'downs' | 'first' | 'next' | 'safety' } {
  if (o.kind === 'td') return { drive: null, event: 'td' }
  if (o.kind === 'int') return { drive: null, event: 'int' }
  const yards = o.kind === 'gain' ? Math.round(o.yards) : 0
  const los = Math.max(0, Math.min(FIELD_LENGTH, d.los + yards))
  if (los >= FIELD_LENGTH) return { drive: null, event: 'td' }
  if (los <= 0) return { drive: null, event: 'safety' }
  if (yards >= d.toGo) return { drive: { los, down: 1, toGo: Math.min(10, FIELD_LENGTH - los) }, event: 'first' }
  if (d.down >= 4) return { drive: null, event: 'downs' }
  return { drive: { los, down: d.down + 1, toGo: d.toGo - yards }, event: 'next' }
}

/** Field goal distance: line of scrimmage to the goal line, plus 10 for the end zone and 7 for the snap. */
export const fieldGoalDistance = (los: number) => FIELD_LENGTH - los + 17

export function fieldGoalChance(los: number, kick: number): number {
  const dist = fieldGoalDistance(los)
  const range = 38 + kick * 4
  if (dist > range + 15) return 0
  return Math.max(0.05, Math.min(0.97, 1 - Math.max(0, dist - 30) / range))
}

/** The other team's drive, simulated: 7, 3 or 0 points. */
export function opponentDrive(strength: number, defense: number, rand: () => number): 0 | 3 | 7 {
  const td = Math.max(0.06, Math.min(0.7, 0.16 + strength * 0.045 - defense * 0.045))
  const fg = 0.18
  const r = rand()
  if (r < td) return 7
  if (r < td + fg) return 3
  return 0
}

/** Ends my drive: the other team gets the ball (simulated), then my next drive starts, or the game ends. */
export function endDrive(s: Save, myPoints: number, event: string, rand: () => number): Save {
  const g = s.game!
  const opp = opponentFor({ week: g.week, year: s.year })
  const them = opponentDrive(opp.strength, s.upgrades.defense, rand)
  const log = [...g.log, event, `opp${them}`].slice(-12)
  const game: LiveGame = {
    ...g,
    me: g.me + myPoints,
    them: g.them + them,
    drivesDone: g.drivesDone + 1,
    // After a touchdown or field goal they kick off; after a punt or turnover the field is shorter. Keep it simple.
    drive: { los: event === 'int' || event === 'downs' ? 20 : 25, down: 1, toGo: 10 },
    log,
  }
  return { ...s, game }
}

export const gameOver = (g: LiveGame) => g.drivesDone >= DRIVES_PER_GAME && g.me !== g.them

/** A tie after the last drive goes to overtime: one more drive each until someone leads. */
export const inOvertime = (g: LiveGame) => g.drivesDone >= DRIVES_PER_GAME

export function coinsFor(me: number, them: number, tds: number, cup: boolean): number {
  return (me > them ? (cup ? 300 : 100) : 30) + tds * 10
}

/** Records the finished game in the season and pays out coins. */
export function finishGame(s: Save, tdsThisGame: number): Save {
  const g = s.game!
  const won = g.me > g.them
  const cup = g.week >= SEASON_WEEKS
  const results = [...s.results, { week: g.week, me: g.me, them: g.them }]
  const next: Save = {
    ...s,
    game: null,
    results,
    coins: Math.min(MAX_COINS, s.coins + coinsFor(g.me, g.them, tdsThisGame, cup)),
    cups: s.cups + (cup && won ? 1 : 0),
    stats: { ...s.stats, games: s.stats.games + 1, wins: s.stats.wins + (won ? 1 : 0) },
  }
  return { ...next, week: cup ? SEASON_WEEKS + 1 : nextWeek({ ...next, week: g.week }) }
}

// ---------------------------------------------------------------- the save (checked again on the server)

export const MAX_COINS = 1_000_000
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi

/** A save read back from the server, or null if it isn't one this version can use. */
export function parseSave(raw: unknown): Save | null {
  const s = raw as Save
  if (!s || typeof s !== 'object' || s.v !== SAVE_VERSION) return null
  if (typeof s.team?.name !== 'string' || typeof s.team?.color !== 'string') return null
  if (!int(s.year, 1, 999) || !int(s.week, 0, SEASON_WEEKS + 1) || !int(s.coins, 0, MAX_COINS) || !int(s.cups, 0, 999)) return null
  if (!s.upgrades || !UPGRADES.every((k) => int(s.upgrades[k], 0, MAX_LEVEL))) return null
  if (!Array.isArray(s.results) || s.results.length > SEASON_WEEKS + 1) return null
  if (!s.stats || !['games', 'wins', 'tds', 'yards', 'catches'].every((k) => Number.isFinite(s.stats[k as keyof Save['stats']]))) return null
  if (s.game !== null) {
    const g = s.game
    if (!g || !int(g.me, 0, 999) || !int(g.them, 0, 999) || !int(g.drivesDone, 0, 99) || !g.drive) return null
    if (!int(g.drive.los, 1, 99) || !int(g.drive.down, 1, 4) || !int(g.drive.toGo, 1, 99) || !Array.isArray(g.log)) return null
  }
  return { ...s, team: { name: cleanTeamName(s.team.name), color: s.team.color } }
}

/** Seeded random numbers, so a test (or a replay) gets the same game. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

import { describe, expect, it } from 'vitest'
import {
  applyPlay, buyUpgrade, coinsFor, endDrive, fieldGoalChance, finishGame, gameOver, mulberry32, newSave, nextWeek,
  opponentDrive, opponentFor, parseSave, ratings, SEASON_WEEKS, startGame, startNextSeason, upgradeCost, type Save,
} from './football'
import { dealCards, PLAYBOOK, predict, qbRun, startPlay, step, throwTo, type PlayState } from './footballEngine'

const R = ratings({ arm: 0, hands: 0, speed: 0, line: 0, defense: 0, kick: 0 })

function runPlay(s: PlayState, rand: () => number, steer = 0) {
  for (let i = 0; i < 2000 && s.phase !== 'over'; i++) step(s, 1 / 60, steer, rand)
  return s
}

describe('drives', () => {
  it('moves the chains on a first down and counts downs otherwise', () => {
    expect(applyPlay({ los: 25, down: 1, toGo: 10 }, { kind: 'gain', yards: 12 })).toEqual({ drive: { los: 37, down: 1, toGo: 10 }, event: 'first' })
    expect(applyPlay({ los: 25, down: 1, toGo: 10 }, { kind: 'gain', yards: 4 })).toEqual({ drive: { los: 29, down: 2, toGo: 6 }, event: 'next' })
    expect(applyPlay({ los: 25, down: 2, toGo: 6 }, { kind: 'incomplete' })).toEqual({ drive: { los: 25, down: 3, toGo: 6 }, event: 'next' })
    expect(applyPlay({ los: 25, down: 4, toGo: 6 }, { kind: 'gain', yards: 2 })).toEqual({ drive: null, event: 'downs' })
    expect(applyPlay({ los: 95, down: 1, toGo: 5 }, { kind: 'gain', yards: 2 }).drive?.toGo).toBe(3) // goal to go
  })
  it('ends the drive on a touchdown, an interception or a safety', () => {
    expect(applyPlay({ los: 80, down: 1, toGo: 10 }, { kind: 'td', yards: 20 }).event).toBe('td')
    expect(applyPlay({ los: 90, down: 2, toGo: 10 }, { kind: 'gain', yards: 15 }).event).toBe('td')
    expect(applyPlay({ los: 40, down: 1, toGo: 10 }, { kind: 'int' }).event).toBe('int')
    expect(applyPlay({ los: 3, down: 1, toGo: 10 }, { kind: 'gain', yards: -5 }).event).toBe('safety')
  })
  it('makes short field goals likely and long ones unlikely, better with the kicker upgrade', () => {
    expect(fieldGoalChance(85, 0)).toBeGreaterThan(0.85)
    expect(fieldGoalChance(55, 0)).toBeLessThan(0.3)
    expect(fieldGoalChance(55, 5)).toBeGreaterThan(fieldGoalChance(55, 0))
    expect(fieldGoalChance(20, 0)).toBe(0)
  })
  it('makes stronger opponents score more and a better defense score less', () => {
    const rate = (str: number, def: number) => {
      const rand = mulberry32(7)
      let pts = 0
      for (let i = 0; i < 2000; i++) pts += opponentDrive(str, def, rand)
      return pts / 2000
    }
    expect(rate(8, 0)).toBeGreaterThan(rate(1, 0))
    expect(rate(8, 5)).toBeLessThan(rate(8, 0))
  })
})

describe('season', () => {
  const played = (s: Save, results: [number, number][]) => ({ ...s, results: results.map(([me, them], week) => ({ week, me, them })), week: SEASON_WEEKS - 1 })
  it('goes to the Cup with 5 wins, else ends the season', () => {
    const s = newSave('Test', '#2f8fe2')
    expect(nextWeek({ ...s, week: 3 })).toBe(4)
    expect(nextWeek(played(s, [[7, 0], [7, 0], [7, 0], [7, 0], [7, 0], [0, 7], [0, 7]]))).toBe(SEASON_WEEKS)
    expect(nextWeek(played(s, [[7, 0], [7, 0], [7, 0], [7, 0], [0, 7], [0, 7], [0, 7]]))).toBe(SEASON_WEEKS + 1)
    expect(opponentFor({ week: SEASON_WEEKS, year: 1 }).name).toBe('Oasis All-Stars')
    expect(opponentFor({ week: 0, year: 3 }).strength).toBe(3)
    expect(startNextSeason({ ...s, year: 1, week: 9 })).toMatchObject({ year: 2, week: 0, results: [] })
  })
  it('plays a whole game, pays coins and moves to the next week', () => {
    const rand = mulberry32(1)
    let s = startGame(newSave('Test', '#2f8fe2'))
    s = endDrive(s, 7, 'td', rand)
    for (let i = 0; i < 5; i++) s = endDrive(s, 0, 'downs', rand)
    expect(s.game!.drivesDone).toBe(6)
    expect(s.game!.me).toBe(7)
    if (gameOver(s.game!)) {
      const won = s.game!.me > s.game!.them
      const done = finishGame(s, 1)
      expect(done.game).toBeNull()
      expect(done.week).toBe(1)
      expect(done.coins).toBe(coinsFor(won ? 1 : 0, won ? 0 : 1, 1, false))
      expect(done.stats.games).toBe(1)
    }
  })
  it('sells upgrades for coins, up to level 5', () => {
    const s = { ...newSave('Test', '#2f8fe2'), coins: upgradeCost(0) }
    const b = buyUpgrade(s, 'arm')!
    expect(b.upgrades.arm).toBe(1)
    expect(b.coins).toBe(0)
    expect(buyUpgrade(b, 'arm')).toBeNull()
    expect(buyUpgrade({ ...s, coins: 1e6, upgrades: { ...s.upgrades, kick: 5 } }, 'kick')).toBeNull()
    expect(ratings({ ...s.upgrades, arm: 5 }).armSpeed).toBeGreaterThan(R.armSpeed)
  })
})

describe('parseSave', () => {
  it('accepts a real save and refuses broken or inflated ones', () => {
    const s = startGame(newSave('  The   Sand  Sharks  ', '#2f8fe2'))
    const round = JSON.parse(JSON.stringify(s))
    expect(parseSave(round)?.team.name).toBe('The Sand Sharks')
    expect(parseSave({ ...round, v: 2 })).toBeNull()
    expect(parseSave({ ...round, coins: 5e6 })).toBeNull()
    expect(parseSave({ ...round, upgrades: { ...round.upgrades, arm: 9 } })).toBeNull()
    expect(parseSave({ ...round, game: { ...round.game, drive: { los: 0, down: 1, toGo: 10 } } })).toBeNull()
    expect(parseSave(null)).toBeNull()
    expect(newSave('', 'not-a-color').team).toEqual({ name: 'Oasis Oryx', color: '#e2582f' })
  })
})

describe('a live play', () => {
  it('deals 3 different play cards', () => {
    const cards = dealCards(mulberry32(3))
    expect(cards).toHaveLength(3)
    expect(new Set(cards.map((c) => c.id)).size).toBe(3)
  })
  it('sacks a quarterback who never throws', () => {
    const s = runPlay(startPlay(30, PLAYBOOK[0], R, 1, mulberry32(2)), mulberry32(2))
    expect(s.outcome?.kind).toBe('gain')
    expect((s.outcome as { yards: number }).yards).toBeLessThan(0)
  })
  it('throws ahead of the receiver: the ball goes where they will be', () => {
    const rand = mulberry32(4)
    const s = startPlay(30, PLAYBOOK[3], R, 1, rand)
    for (let i = 0; i < 30; i++) step(s, 1 / 60, 0, rand)
    const rc = s.receivers[0]
    throwTo(s, 0)
    expect(s.phase).toBe('air')
    expect(s.ball!.to.y).toBeGreaterThan(rc.p.y)
    expect(predict(rc, 0, R.runSpeed)).toEqual(rc.p)
  })
  it('every play ends, and a long run to the end zone is a touchdown', () => {
    let tds = 0
    let catches = 0
    for (let seed = 1; seed <= 60; seed++) {
      const rand = mulberry32(seed)
      const card = PLAYBOOK[seed % PLAYBOOK.length]
      const s = startPlay(85, card, { ...R, runSpeed: 12 }, 1, rand)
      for (let i = 0; i < 40; i++) step(s, 1 / 60, 0, rand)
      if (seed % 5 === 0) qbRun(s)
      else throwTo(s, seed % 3)
      const out = runPlay(s, rand, seed % 2 ? 0.3 : -0.3)
      expect(out.phase).toBe('over')
      expect(out.outcome).not.toBeNull()
      if (out.outcome!.kind === 'td') tds++
      if (out.outcome!.kind === 'td' || out.outcome!.kind === 'gain') catches++
    }
    expect(tds).toBeGreaterThan(0)
    expect(catches).toBeGreaterThan(5)
  })
})

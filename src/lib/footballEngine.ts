// Dune League Football: one live play. Pure and stepped by time, so the page just draws it and tests can run it.
//
// Coordinates are in yards, seen from above. x: 0 to FIELD_WIDTH across. y: 0 is my own goal line, 100 the
// goal line I'm driving at. Three receivers run the play's routes, three defenders cover them, and one
// rusher comes for the quarterback. Tap a receiver to throw to where they'll be; tap Run to keep it.
// After a catch the carrier runs upfield on their own and the player steers left and right.
import type { PlayOutcome } from './football'

export const FIELD_WIDTH = 53.3
const TACKLE_DIST = 0.95
const PICK_DIST = 0.7
const BREAKUP_DIST = 1.25
const MAX_PLAY_S = 12

export type Vec = { x: number; y: number }
export type Ratings = { armSpeed: number; catchRadius: number; runSpeed: number; sackTime: number }

/** A route: waypoints relative to where the receiver lines up (dx across, dy upfield). */
export type PlayCard = { id: string; routes: [Vec[], Vec[], Vec[]]; runFirst?: boolean }

// The playbook. Names are shown through the page's translations; ids stay fixed.
export const PLAYBOOK: PlayCard[] = [
  { id: 'sandstorm', routes: [[{ x: 0, y: 6 }, { x: 8, y: 12 }], [{ x: 0, y: 14 }], [{ x: 0, y: 6 }, { x: -8, y: 12 }]] },
  { id: 'mirage', routes: [[{ x: 0, y: 4 }, { x: -6, y: 4 }], [{ x: 0, y: 9 }, { x: 0, y: 22 }], [{ x: 0, y: 4 }, { x: 6, y: 4 }]] },
  { id: 'oasis_out', routes: [[{ x: 0, y: 8 }, { x: -9, y: 8 }], [{ x: -4, y: 5 }, { x: -4, y: 16 }], [{ x: 0, y: 8 }, { x: 9, y: 8 }]] },
  { id: 'dune_deep', routes: [[{ x: 0, y: 25 }], [{ x: 3, y: 12 }, { x: 10, y: 24 }], [{ x: 0, y: 25 }]] },
  { id: 'camel_screen', routes: [[{ x: 2, y: -2 }, { x: 4, y: 6 }], [{ x: 0, y: 6 }, { x: 4, y: 10 }], [{ x: -2, y: -2 }, { x: -4, y: 6 }]] },
  { id: 'cactus_cross', routes: [[{ x: 0, y: 5 }, { x: 22, y: 9 }], [{ x: 0, y: 12 }, { x: 6, y: 12 }], [{ x: 0, y: 5 }, { x: -22, y: 9 }]] },
  { id: 'qb_dash', routes: [[{ x: 0, y: 10 }], [{ x: 0, y: 10 }], [{ x: 0, y: 10 }]], runFirst: true },
]

export type Receiver = { p: Vec; start: Vec; route: Vec[]; leg: number; done: boolean }
export type Defender = { p: Vec; mark: number } // mark: receiver index, or -1 for the rusher

export type PlayState = {
  t: number
  los: number
  phase: 'drop' | 'air' | 'run' | 'over'
  qb: Vec
  receivers: Receiver[]
  defenders: Defender[]
  ball: { from: Vec; to: Vec; t: number; dur: number; target: number } | null
  carrier: number | 'qb' | null
  outcome: PlayOutcome | null
  /** What happened, for the page's effects: 'catch', 'pick', 'breakup', 'sack', 'tackle', 'td', 'out'. */
  events: string[]
  r: Ratings
  /** Defense quality, about 1 (weak) to 1.15 (strong): defender speed relative to my runners. */
  d: number
}

const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y)
const clampX = (x: number) => Math.max(0.5, Math.min(FIELD_WIDTH - 0.5, x))

function moveToward(p: Vec, target: Vec, step: number): Vec {
  const d = dist(p, target)
  if (d <= step || d === 0) return { ...target }
  return { x: p.x + ((target.x - p.x) / d) * step, y: p.y + ((target.y - p.y) / d) * step }
}

export function startPlay(los: number, card: PlayCard, r: Ratings, strength: number, rand: () => number): PlayState {
  const xs = [9, FIELD_WIDTH / 2, FIELD_WIDTH - 9]
  const receivers: Receiver[] = card.routes.map((route, i) => {
    const start = { x: xs[i], y: los }
    // Absolute waypoints, kept on the field.
    const abs = route.map((w) => ({ x: clampX(start.x + w.x), y: start.y + w.y }))
    return { p: { ...start }, start, route: abs, leg: 0, done: false }
  })
  const defenders: Defender[] = receivers.map((rc, i) => ({ p: { x: rc.p.x + (rand() - 0.5) * 3, y: los + 5 + rand() * 3 }, mark: i }))
  // On a called run the rusher has been sealed off to one side, so the quarterback gets a lane.
  const rushX = card.runFirst ? FIELD_WIDTH / 2 + (rand() < 0.5 ? -9 : 9) : FIELD_WIDTH / 2 + (rand() - 0.5) * 6
  defenders.push({ p: { x: rushX, y: los + 1 }, mark: -1 })
  const d = 0.98 + Math.min(0.17, strength * 0.017)
  return { t: 0, los, phase: 'drop', qb: { x: FIELD_WIDTH / 2, y: los - 1 }, receivers, defenders, ball: null, carrier: null, outcome: null, events: [], r, d }
}

function receiverStep(rc: Receiver, step: number) {
  if (rc.done) {
    rc.p = { x: rc.p.x, y: rc.p.y + step * 0.6 } // drift upfield after the route
    return
  }
  const target = rc.route[rc.leg]
  rc.p = moveToward(rc.p, target, step)
  if (dist(rc.p, target) < 0.01) {
    rc.leg++
    if (rc.leg >= rc.route.length) rc.done = true
  }
}

/** Where a receiver will be after `s` seconds, following their route. Used to lead the throw. */
export function predict(rc: Receiver, s: number, speed: number): Vec {
  const copy: Receiver = { ...rc, p: { ...rc.p }, route: rc.route }
  const dt = 1 / 30
  for (let t = 0; t < s; t += dt) receiverStep(copy, speed * dt)
  return copy.p
}

function end(s: PlayState, o: PlayOutcome, ev: string) {
  s.outcome = o
  s.phase = 'over'
  s.events.push(ev)
}

/** Tap a receiver: throw to where they'll be when the ball arrives. Only before the throw or run. */
export function throwTo(s: PlayState, i: number) {
  if (s.phase !== 'drop' || !s.receivers[i]) return
  let to = s.receivers[i].p
  let dur = 0
  for (let k = 0; k < 3; k++) {
    dur = Math.max(0.25, dist(s.qb, to) / s.r.armSpeed)
    to = predict(s.receivers[i], dur, s.r.runSpeed)
  }
  s.ball = { from: { ...s.qb }, to, t: 0, dur, target: i }
  s.phase = 'air'
  s.events.push('throw')
}

/** Tap Run: the quarterback keeps it. */
export function qbRun(s: PlayState) {
  if (s.phase !== 'drop') return
  s.phase = 'run'
  s.carrier = 'qb'
  s.events.push('scramble')
}

function carrierPos(s: PlayState): Vec {
  return s.carrier === 'qb' ? s.qb : s.receivers[s.carrier as number].p
}

/** Advance the play by dt seconds. steer: -1 (left) to 1 (right), used while running. */
export function step(s: PlayState, dt: number, steer: number, rand: () => number): PlayState {
  if (s.phase === 'over') return s
  s.t += dt
  s.events = []
  const run = s.r.runSpeed * dt
  const defStep = s.r.runSpeed * s.d * 0.93 * dt

  if (s.phase === 'drop' || s.phase === 'air') {
    // Quarterback drops back a few yards, then sets.
    if (s.phase === 'drop') s.qb = moveToward(s.qb, { x: FIELD_WIDTH / 2, y: s.los - 5 }, 5 * dt)
    for (const rc of s.receivers) receiverStep(rc, run)
    for (const df of s.defenders) {
      if (df.mark >= 0) {
        // Cover: trail the receiver slightly upfield, reacting late.
        const rc = s.receivers[df.mark]
        const aim = s.phase === 'air' && s.ball ? s.ball.to : { x: rc.p.x, y: rc.p.y + 1.2 }
        df.p = moveToward(df.p, aim, s.phase === 'air' ? defStep * 1.1 : defStep)
      } else if (s.phase === 'drop') {
        // The rusher reaches the quarterback after about sackTime seconds.
        const left = Math.max(0.05, s.r.sackTime - s.t)
        df.p = moveToward(df.p, s.qb, (dist(df.p, s.qb) / left) * dt)
      }
    }
    if (s.phase === 'drop') {
      const rusher = s.defenders.find((x) => x.mark === -1)!
      if (dist(rusher.p, s.qb) < TACKLE_DIST) end(s, { kind: 'gain', yards: Math.round(s.qb.y - s.los) }, 'sack')
    }
  }

  if (s.phase === 'air' && s.ball) {
    s.ball.t += dt
    if (s.ball.t >= s.ball.dur) {
      const spot = s.ball.to
      const rc = s.receivers[s.ball.target]
      const near = Math.min(...s.defenders.filter((x) => x.mark >= 0).map((x) => dist(x.p, spot)))
      if (near < PICK_DIST && rand() < 0.5) end(s, { kind: 'int' }, 'pick')
      else if (near < BREAKUP_DIST && rand() < 0.6) end(s, { kind: 'incomplete' }, 'breakup')
      else if (dist(rc.p, spot) > s.r.catchRadius || spot.x < 0 || spot.x > FIELD_WIDTH) end(s, { kind: 'incomplete' }, 'drop')
      else {
        s.phase = 'run'
        s.carrier = s.ball.target
        s.ball = null
        s.events.push('catch')
      }
    }
  }

  if (s.phase === 'run') {
    const c = carrierPos(s)
    const next = { x: c.x + steer * run * 0.85, y: c.y + run * (1 - Math.abs(steer) * 0.3) }
    if (s.carrier === 'qb') s.qb = next
    else s.receivers[s.carrier as number].p = next
    for (const df of s.defenders) {
      // Pursuit: aim a little ahead of the runner.
      df.p = moveToward(df.p, { x: next.x + steer * 1.2, y: next.y + 1.5 }, defStep * (df.mark === -1 ? 0.95 : 1))
    }
    const gained = Math.round(next.y - s.los)
    if (next.y >= 100) end(s, { kind: 'td', yards: Math.round(100 - s.los) }, 'td')
    else if (next.x < 0 || next.x > FIELD_WIDTH) end(s, { kind: 'gain', yards: gained }, 'out')
    else if (s.defenders.some((df) => dist(df.p, next) < TACKLE_DIST)) end(s, { kind: 'gain', yards: gained }, 'tackle')
  }

  // end() may have changed the phase above, so read it fresh.
  if ((s.phase as PlayState['phase']) !== 'over' && s.t > MAX_PLAY_S) {
    end(s, s.phase === 'run' ? { kind: 'gain', yards: Math.round(carrierPos(s).y - s.los) } : { kind: 'incomplete' }, 'whistle')
  }
  return s
}

/** Three play cards to pick from for this down, different each time but the same for the same seed. */
export function dealCards(rand: () => number): PlayCard[] {
  const pool = [...PLAYBOOK]
  const out: PlayCard[] = []
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0])
  return out
}

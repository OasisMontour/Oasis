import { useEffect, useRef, useState } from 'react'

// Game polish: confetti, short sounds, counting numbers, streak tiers. Oasis's own look ("night oasis"):
// lanterns, sand and water colors. Everything here respects the reduced-motion setting and can be muted.

/** True when the person asked for less motion (Oasis setting or the device setting). */
export function reducedMotion(): boolean {
  if (typeof document === 'undefined') return true
  if (document.documentElement.dataset.motion === 'reduce') return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// ---------------------------------------------------------------- confetti

const COLORS = ['#f6c453', '#5cc4b9', '#f08a5d', '#9fe3d6', '#ffe7a3', '#e86f8a']

/** A burst of paper lanterns and sand sparkles from a point (defaults to the top middle of the screen). */
export function burst(opts: { x?: number; y?: number; count?: number; spread?: number } = {}) {
  if (reducedMotion() || typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.className = 'fx-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = window.innerWidth * dpr
  canvas.height = window.innerHeight * dpr
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas.remove()
  ctx.scale(dpr, dpr)
  const ox = opts.x ?? window.innerWidth / 2
  const oy = opts.y ?? window.innerHeight * 0.3
  const spread = opts.spread ?? 1
  const parts = Array.from({ length: opts.count ?? 90 }, () => {
    const a = Math.random() * Math.PI * 2
    const v = (4 + Math.random() * 8) * spread
    return {
      x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6 * spread,
      r: 3 + Math.random() * 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      c: COLORS[(Math.random() * COLORS.length) | 0], shape: Math.random() < 0.3 ? 1 : 0,
    }
  })
  let frame = 0
  const tick = () => {
    frame++
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
    for (const p of parts) {
      p.vy += 0.28
      p.vx *= 0.985
      p.x += p.vx
      p.y += p.vy
      p.rot += p.vr
      ctx.save()
      ctx.globalAlpha = Math.max(0, 1 - frame / 110)
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillStyle = p.c
      if (p.shape) {
        ctx.beginPath()
        ctx.arc(0, 0, p.r * 0.7, 0, Math.PI * 2)
        ctx.fill()
      } else ctx.fillRect(-p.r, -p.r / 2.5, p.r * 2, p.r / 1.25)
      ctx.restore()
    }
    if (frame < 110) requestAnimationFrame(tick)
    else canvas.remove()
  }
  requestAnimationFrame(tick)
}

// ---------------------------------------------------------------- sound

const SOUND_KEY = 'oasis.games.sound'
let audio: AudioContext | null = null

export function soundOn(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === 'on'
  } catch {
    return false
  }
}
export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch {
    /* private mode: stays off */
  }
}

type Note = [freq: number, at: number, len: number, type?: OscillatorType]
const SOUNDS: Record<string, Note[]> = {
  tick: [[880, 0, 0.05, 'square']],
  lock: [[520, 0, 0.07, 'triangle'], [780, 0.06, 0.09, 'triangle']],
  right: [[523, 0, 0.1, 'triangle'], [659, 0.09, 0.1, 'triangle'], [784, 0.18, 0.18, 'triangle']],
  wrong: [[300, 0, 0.14, 'sawtooth'], [220, 0.12, 0.22, 'sawtooth']],
  start: [[392, 0, 0.12, 'triangle'], [523, 0.12, 0.12, 'triangle'], [659, 0.24, 0.12, 'triangle'], [784, 0.36, 0.3, 'triangle']],
  win: [[523, 0, 0.12, 'triangle'], [659, 0.12, 0.12, 'triangle'], [784, 0.24, 0.12, 'triangle'], [1047, 0.36, 0.45, 'triangle']],
  join: [[660, 0, 0.06, 'sine'], [990, 0.05, 0.08, 'sine']],
}

/** A short original chime. Silent unless the player turned sound on. */
export function sfx(name: keyof typeof SOUNDS) {
  if (!soundOn() || typeof window === 'undefined') return
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    audio ??= new Ctx()
    const t0 = audio.currentTime
    for (const [f, at, len, type] of SOUNDS[name]) {
      const o = audio.createOscillator()
      const g = audio.createGain()
      o.type = type ?? 'sine'
      o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t0 + at)
      g.gain.exponentialRampToValueAtTime(0.12, t0 + at + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len)
      o.connect(g).connect(audio.destination)
      o.start(t0 + at)
      o.stop(t0 + at + len + 0.02)
    }
  } catch {
    /* no audio: fine */
  }
}

// ---------------------------------------------------------------- numbers and streaks

/** Counts up (or down) to `value` over ~600 ms; jumps straight there with reduced motion. */
export function useCountUp(value: number, ms = 600): number {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = from.current
    if (start === value || reducedMotion()) {
      from.current = value
      setShown(value)
      return
    }
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      const v = Math.round(start + (value - start) * (1 - Math.pow(1 - k, 3)))
      setShown(v)
      from.current = v
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, ms])
  return shown
}

/** Streak tiers: 0 none, 1 warm (2-3 in a row), 2 hot (4-6), 3 blazing (7+). */
export function streakTier(n: number): 0 | 1 | 2 | 3 {
  return n >= 7 ? 3 : n >= 4 ? 2 : n >= 2 ? 1 : 0
}

/** Top three for the podium, in display order: 2nd, 1st, 3rd (missing places left out). */
export function podiumOrder<T extends { rank: number }>(rows: T[]): T[] {
  const top = rows.filter((r) => r.rank <= 3).slice(0, 3)
  const by = (k: number) => top.find((r) => r.rank === k)
  return [by(2), by(1), by(3)].filter((r): r is T => Boolean(r))
}

/** Seconds-left ring: 0..1 of the time limit left. */
export function ringFraction(msLeft: number, limitS: number): number {
  return limitS > 0 ? Math.max(0, Math.min(1, msLeft / (limitS * 1000))) : 0
}

/** Practice stars: 1 for finishing, 2 for 60% right, 3 for 90% right. */
export function practiceStars(right: number, total: number): 1 | 2 | 3 {
  const f = total > 0 ? right / total : 0
  return f >= 0.9 ? 3 : f >= 0.6 ? 2 : 1
}

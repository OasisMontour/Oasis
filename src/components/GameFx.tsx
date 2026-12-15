import { useState } from 'react'
import { podiumOrder, ringFraction, setSoundOn, soundOn, streakTier, useCountUp } from '../lib/gameFx'
import { teamColor } from '../lib/games'
import { locale, tx } from '../i18n'

/** Countdown ring: the number in the middle, the ring drains, and it pulses in the last 5 seconds. */
export function TimerRing({ msLeft, limitS }: { msLeft: number; limitS: number }) {
  const s = Math.ceil(msLeft / 1000)
  const f = ringFraction(msLeft, limitS)
  return (
    <span className={`fx-ring${msLeft <= 5000 ? ' low' : ''}`} style={{ ['--f' as string]: f }}
      role="timer" aria-label={tx('{n} seconds left', { n: s })}>
      <span aria-hidden="true">{s}</span>
    </span>
  )
}

/** A score that counts up when it changes. */
export function Score({ value, label }: { value: number; label?: (v: string) => string }) {
  const v = useCountUp(value)
  const text = v.toLocaleString(locale())
  return <span className="fx-score">{label ? label(text) : text}</span>
}

/** "3 in a row" chip that heats up with the streak. */
export function Streak({ n }: { n: number }) {
  const tier = streakTier(n)
  if (!tier) return null
  return (
    <span className={`fx-streak t${tier}`} aria-label={tx('{n} in a row', { n })}>
      <span aria-hidden="true">{tier === 3 ? '☀' : tier === 2 ? '✦' : '✧'}</span> {tx('{n} in a row', { n })}
    </span>
  )
}

/** Top three on stepped dunes: 2nd, 1st, 3rd. */
export function Podium({ rows, me }: { rows: { student_id: string; name: string; score: number; rank: number; team: number | null }[]; me?: string }) {
  const top = podiumOrder(rows)
  if (!top.length) return null
  return (
    <ol className="fx-podium" aria-label={tx('Top three')}>
      {top.map((r) => (
        <li key={r.student_id} className={`p${r.rank}${r.student_id === me ? ' me' : ''}`}>
          <span className="fx-pod-name">
            {r.team && <span className="g-team-dot" style={{ background: teamColor(r.team) }} />}
            {r.name}
          </span>
          <span className="fx-pod-score">{r.score.toLocaleString(locale())}</span>
          <span className="fx-pod-step"><span className="fx-pod-rank">{r.rank}</span></span>
        </li>
      ))}
    </ol>
  )
}

/** Sound on/off, remembered on this device. Off by default so a room full of laptops stays quiet. */
export function SoundToggle() {
  const [on, setOn] = useState(soundOn)
  return (
    <button type="button" className="fx-sound" aria-pressed={on} onClick={() => { setSoundOn(!on); setOn(!on) }}
      aria-label={on ? tx('Sound on. Press to mute.') : tx('Sound off. Press to turn on.')}>
      <span aria-hidden="true">{on ? '🔊' : '🔈'}</span>
    </button>
  )
}

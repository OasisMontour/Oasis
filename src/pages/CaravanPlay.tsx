import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { StudentShell } from '../components/StudentShell'
import { CaravanMap } from '../components/CaravanMap'
import { CaravanTeams } from './CaravanHost'
import {
  canAsk, caravanApi, clock, inCamp, KEY_DIRS, MAX_PATH, nextStepTo, spotOf, STEP_MS, stepFrom, SYNC_MS, tileAt, walkable,
  type CaravanAnswer, type CaravanState, type Dir,
} from '../lib/caravan'
import { CHOICE_CLASSES, CHOICE_SHAPES, gameError, teamColor, teamName } from '../lib/games'
import { useNow } from '../lib/usePoll'
import { tx, txn } from '../i18n'
import '../games.css'

type Me = { x: number; y: number; water: number; carrying: boolean }

/**
 * Student: a Caravan game in progress. Walks on the student's own screen at once (arrow keys / WASD, or tap a
 * tile to walk there) and sends the steps to the server about once a second; everyone else glides along.
 */
export function CaravanPlay({ id }: { id: string }) {
  const [s, setS] = useState<CaravanState | null>(null)
  const [map, setMap] = useState<string[] | null>(null)
  const [me, setMe] = useState<Me | null>(null)
  const [failures, setFailures] = useState(0)
  const failRef = useRef(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<(CaravanAnswer & { choices: string[] }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [receivedAt, setReceivedAt] = useState(0)
  const now = useNow()

  // Mutable game-loop state, read by timers and key handlers without re-subscribing them.
  const loop = useRef({
    me: null as Me | null,
    path: '', // steps not yet sent
    ask: false,
    held: null as Dir | null,
    target: null as [number, number] | null,
    syncing: false,
    state: null as CaravanState | null,
    map: null as string[] | null,
  })

  const sync = useCallback(async () => {
    const L = loop.current
    if (L.syncing) return
    L.syncing = true
    const sent = L.path.slice(0, MAX_PATH)
    const ask = L.ask
    const sentAt = L.me ? { ...L.me } : null
    try {
      const st = await caravanApi.sync(id, sent, ask, !L.map)
      if (st.map) {
        L.map = st.map
        setMap(st.map)
      }
      L.path = L.path.slice(sent.length)
      if (ask) L.ask = false
      L.state = st
      const srv = st.me
      if (srv.x !== null && srv.y !== null && srv.water !== null) {
        // Where we were when we sent these steps should be where the server put us. If not, snap to the server.
        const agreed = sentAt && sentAt.x === srv.x && sentAt.y === srv.y
        if (!L.me || !agreed) {
          L.me = { x: srv.x, y: srv.y, water: srv.water, carrying: !!srv.carrying }
          L.path = ''
          L.target = null
        } else {
          L.me = { ...L.me, water: srv.water - L.path.length, carrying: L.path ? L.me.carrying : !!srv.carrying }
        }
        setMe({ ...L.me })
      }
      setS(st)
      setReceivedAt(performance.now())
      failRef.current = 0
      setFailures(0)
      setError(null)
    } catch (e) {
      failRef.current += 1
      setFailures(failRef.current)
      // One blip is normal on school Wi-Fi; say something only if it keeps failing.
      if (failRef.current > 2) setError(gameError(e as Error))
    } finally {
      L.syncing = false
    }
  }, [id])

  // Sync once a second (and right away when asked).
  useEffect(() => {
    let stop = false
    let t: number | undefined
    const tick = async () => {
      if (document.visibilityState === 'visible') await sync()
      if (!stop) t = window.setTimeout(tick, SYNC_MS)
    }
    void tick()
    return () => {
      stop = true
      window.clearTimeout(t)
    }
  }, [sync])

  // Walking: one step every STEP_MS while a key is held or a tapped tile isn't reached yet.
  useEffect(() => {
    const t = window.setInterval(() => {
      const L = loop.current
      const st = L.state
      if (!L.me || !L.map || !st || st.status !== 'play' || st.paused || st.me.question) return
      let d: Dir | null = L.held
      if (!d && L.target) {
        d = nextStepTo(L.map, L.me.x, L.me.y, L.target[0], L.target[1])
        if (!d) L.target = null
      }
      if (!d || L.me.water < 1 || L.path.length >= MAX_PATH) return
      const [nx, ny] = stepFrom(L.me.x, L.me.y, d)
      if (!walkable(L.map, nx, ny)) return
      const next: Me = { ...L.me, x: nx, y: ny, water: L.me.water - 1 }
      // Guess pickups and deliveries for instant feedback; the next sync confirms them.
      if (!next.carrying && tileAt(L.map, nx, ny) === 'R' && st.relics.includes(spotOf(L.map, nx, ny))) next.carrying = true
      else if (next.carrying && inCamp(L.map, st.me.team, nx, ny)) next.carrying = false
      L.me = next
      L.path += d
      if (L.target && nx === L.target[0] && ny === L.target[1]) L.target = null
      setMe({ ...next })
      // Arrived at a well we can use: stop and ask now.
      if (canAsk(L.map, nx, ny, next.water, st.me.last_well) && tileAt(L.map, nx, ny) === 'W') {
        L.target = null
        L.held = null
        L.ask = true
        void sync()
      }
    }, STEP_MS)
    return () => window.clearInterval(t)
  }, [sync])

  // Keys: arrows / WASD walk.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const d = KEY_DIRS[e.key]
      if (d) {
        e.preventDefault()
        loop.current.held = d
        loop.current.target = null
      }
    }
    const up = (e: KeyboardEvent) => {
      if (KEY_DIRS[e.key] === loop.current.held) loop.current.held = null
    }
    const blur = () => (loop.current.held = null)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  const answer = async (choice: number) => {
    const q = s?.me.question
    if (!q || busy) return
    setBusy(true)
    setError(null)
    try {
      const a = await caravanApi.answer(id, choice)
      setResult({ ...a, choices: q.choices })
      window.setTimeout(() => setResult(null), 1600)
      await sync()
    } catch (e) {
      setError(gameError(e as Error))
      await sync()
    } finally {
      setBusy(false)
    }
  }

  const askHere = () => {
    loop.current.ask = true
    void sync()
  }

  if (!s || !map || (s.status === 'play' && !me))
    return (
      <StudentShell>
        {failures > 0 ? <p className="s-alert" role="alert">{tx('Lost connection to Oasis. Retrying…')}</p> : <p className="s-muted">{tx('Loading…')}</p>}
      </StudentShell>
    )

  const msLeft = s.paused ? s.ms_left : Math.max(0, s.ms_left - (now - receivedAt))
  const q = s.me.question
  const qLeft = q ? Math.max(0, q.ms_left - (now - receivedAt)) : 0
  const onWell = me && tileAt(map, me.x, me.y) === 'W'
  const dryWell = onWell && me && s.me.last_well === spotOf(map, me.x, me.y) && me.water > 0

  if (s.status === 'done')
    return (
      <StudentShell>
        <section className="stack">
          <div className="g-result none">
            <p className="g-big">{tx('Game over!')}</p>
            <p>{txn(s.me.relics, 'You brought home {n} relic.', 'You brought home {n} relics.')}</p>
          </div>
          <CaravanTeams teams={s.teams} mine={s.me.team} />
          <Link className="s-btn" to="/student/games">{tx('Back to games')}</Link>
        </section>
      </StudentShell>
    )

  return (
    <StudentShell>
      <div className="cv-hud">
        <span className="s-pill" style={{ background: teamColor(s.me.team) }}>{teamName(s.me.team)}</span>
        <span className="cv-stat" title={tx('Water')}>💧 {me?.water ?? 0}</span>
        <span className="cv-stat">{me?.carrying ? tx('🏺 Carrying a relic') : tx('🏺 {n} home', { n: s.me.relics })}</span>
        <span className="grow" />
        <span className="g-timer cv-clock" aria-label={tx('{n} seconds left', { n: Math.ceil(msLeft / 1000) })}>{clock(msLeft)}</span>
      </div>
      {failures > 2 && <p className="s-alert" role="alert">{tx('Lost connection to Oasis. Retrying…')}</p>}
      {error && <p className="s-alert" role="alert">{error}</p>}

      <div className="cv-stage">
        <CaravanMap map={map} teamCount={s.team_count} players={s.players} relics={s.relics} meId={s.me.id}
          meAt={me} view={{ cols: 15, rows: 9 }}
          onTile={(x, y) => { loop.current.target = [x, y]; loop.current.held = null }}
          label={tx('Desert map. Use the arrow keys or tap a tile to walk.')} />

        {s.paused && <div className="cv-over"><p className="g-big">{tx('Paused by your teacher')}</p></div>}

        {!s.paused && q && !result && (
          <div className="cv-q" role="dialog" aria-label={tx('Question')}>
            <div className="row">
              <strong className="grow">{onWell ? tx('Well: answer for +{n} water', { n: 5 }) : tx('Canteen: answer for +{n} water', { n: 5 })}</strong>
              <span className={qLeft <= 5000 ? 'g-timer low' : 'g-timer'} style={{ fontSize: '1.6rem' }}>{Math.ceil(qLeft / 1000)}</span>
            </div>
            <p className="cv-prompt">{q.prompt}</p>
            <div className="g-choices">
              {q.choices.map((c, i) => (
                <button key={i} className={`g-choice ${CHOICE_CLASSES[i]}`} disabled={busy || qLeft <= 0} onClick={() => answer(i)}>
                  <span className="g-shape" aria-hidden="true">{CHOICE_SHAPES[i]}</span>
                  <span>{c}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {result && (
          <div className={result.correct ? 'cv-q g-result right' : 'cv-q g-result wrong'} role="status">
            <p className="g-big">{result.correct ? tx('Right! +{n} water', { n: 5 }) : tx('Not quite')}</p>
            {!result.correct && <p>{tx('Right answer:')} <strong>{CHOICE_SHAPES[result.correct_index]} {result.choices[result.correct_index]}</strong></p>}
          </div>
        )}
      </div>

      {!q && !s.paused && me && (
        <p className="s-muted cv-tip" aria-live="polite">
          {me.water < 1 ? (
            <>
              {tx('Out of water!')} <button className="s-btn" onClick={askHere}>{tx('Answer a question for water')}</button>
            </>
          ) : dryWell ? (
            tx('You just drank here. Find a different well for your next question.')
          ) : me.carrying ? (
            tx('Bring the relic back to your camp to score it.')
          ) : (
            tx('Walk to a 🏺 relic and carry it home. Wells give water when you answer right.')
          )}
        </p>
      )}
      {onWell && !q && !dryWell && me && me.water > 0 && canAsk(map, me.x, me.y, me.water, s.me.last_well) && (
        <button className="s-btn" onClick={askHere}>{tx('Draw water')}</button>
      )}
    </StudentShell>
  )
}

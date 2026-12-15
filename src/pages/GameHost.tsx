import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Brand from '../components/Brand'
import { useGamesBase } from '../lib/useGamesBase'
import { api, CHOICE_CLASSES, CHOICE_SHAPES, formatCode, gameError, modeName, msLeftNow, POLL_MS, teamColor, teamName, type BoardRow, type HostState, type TeamRow } from '../lib/games'
import { useNow, usePoll } from '../lib/usePoll'
import { locale, tx, txn } from '../i18n'
import { CaravanHost } from './CaravanHost'
import { caravanApi, GAME_MINUTES } from '../lib/caravan'
import { Podium, SoundToggle, TimerRing } from '../components/GameFx'
import { burst, sfx } from '../lib/gameFx'
import '../games.css'
import '../game-arena.css'

/** Teacher: the projected game screen. Code and lobby, then each question, its reveal, and the final standings. */
export function GameHost() {
  const { id } = useParams()
  const base = useGamesBase()
  // Once a Caravan game starts, its own screen takes over (and its own polling).
  const [caravan, setCaravan] = useState(false)
  const poll = usePoll<HostState>(id && !caravan ? () => api.hostState(id) : null, POLL_MS)
  const g = poll.value
  const [minutes, setMinutes] = useState(8)
  useEffect(() => {
    if (g?.mode === 'caravan' && g.status !== 'lobby') setCaravan(true)
  }, [g?.mode, g?.status])
  const now = useNow()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const autoRevealed = useRef(-1)

  const msLeft = g ? msLeftNow(g.ms_left, poll.receivedAt, now) : 0

  const act = async (fn: () => Promise<unknown>) => {
    setError(null)
    setBusy(true)
    try {
      await fn()
      poll.refresh()
    } catch (e) {
      setError(gameError(e as Error))
    } finally {
      setBusy(false)
    }
  }

  // Reveal on its own when time is up or everyone has answered. game_advance ignores it if the host got there first.
  useEffect(() => {
    if (!g || !id || g.status !== 'question' || autoRevealed.current === g.index) return
    const everyone = g.players.length > 0 && g.answered >= g.players.length
    if (msLeft <= 0 || everyone) {
      autoRevealed.current = g.index
      void act(() => api.advance(id, 'question', g.index))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, msLeft, id])

  // The projected screen sets the mood: a chime per question, a fanfare and confetti at the end, a blip per new player.
  const moment = useRef('')
  const lastPlayers = useRef(0)
  useEffect(() => {
    if (!g) return
    const key = `${g.status}:${g.index}`
    if (g.status === 'lobby' && g.players.length > lastPlayers.current && lastPlayers.current > 0) sfx('join')
    lastPlayers.current = g.players.length
    if (moment.current === key) return
    const first = moment.current === ''
    moment.current = key
    if (first) return
    if (g.status === 'question') sfx(g.index === 0 ? 'start' : 'tick')
    if (g.status === 'reveal') sfx('right')
    if (g.status === 'done') {
      sfx('win')
      burst({ count: 180, spread: 1.4 })
    }
  }, [g])

  if (!id) return null
  if (caravan) return <CaravanHost id={id} />
  if (!g)
    return (
      <main className="g-host">
        {poll.failures > 0 ? (
          <>
            <p className="error" role="alert">{gameError(poll.lastError)}</p>
            <Link className="button" to={base}>{tx('Back to games')}</Link>
          </>
        ) : (
          <p className="muted">{tx('Loading…')}</p>
        )}
      </main>
    )

  const joinUrl = `${window.location.host}/student/join`
  const next = () => act(() => api.advance(id, g.status, g.index))
  const end = () => {
    if (window.confirm(tx('End the game for everyone?'))) void act(() => api.end(id))
  }

  return (
    <main className="g-host arena">
      <div className="g-host-top">
        <Brand />
        <span className="grow">
          <strong>{g.title}</strong> · {modeName(g.mode)}
          {g.status !== 'lobby' && g.status !== 'done' && <> · {tx('Question {n} of {total}', { n: g.index + 1, total: g.total })}</>}
        </span>
        <span className="muted">{txn(g.players.length, '{n} player', '{n} players')}</span>
        <SoundToggle />
        {g.status !== 'done' && <button onClick={end} disabled={busy}>{tx('End game')}</button>}
        {g.status === 'done' && <Link className="button" to={base}>{tx('Back to games')}</Link>}
      </div>
      {poll.failures > 2 && <p className="error" role="alert">{tx('Lost connection to Oasis. Retrying…')}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {g.status === 'lobby' && (
        <>
          <div className="g-code-box">
            <div className="fx-lobby-orb" aria-hidden="true" />
            <p className="g-big">{tx('Go to {url} and enter', { url: joinUrl })}</p>
            <div className="g-code" aria-label={tx('Game code {code}', { code: g.code.split('').join(' ') })}>{formatCode(g.code)}</div>
            <p className="muted">
              {g.class_id
                ? tx('Students sign in with their school account. Only students in this class can join.')
                : tx('Players sign in to Oasis with their school account. Anyone with the code can join.')}
            </p>
          </div>
          <div className="row">
            <h2 className="grow" style={{ margin: 0 }}>{tx('Who’s in')}</h2>
            {g.mode === 'caravan' && (
              <label className="row">
                {tx('Game length')}
                <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                  {GAME_MINUTES.map((m) => (
                    <option key={m} value={m}>{txn(m, '{n} minute', '{n} minutes')}</option>
                  ))}
                </select>
              </label>
            )}
            <button className="primary" disabled={busy || g.players.length === 0}
              onClick={g.mode === 'caravan' ? () => act(() => caravanApi.start(id, minutes)) : next}>{tx('Start the game')}</button>
          </div>
          {g.players.length === 0 ? (
            <p className="muted">{tx('Waiting for players…')}</p>
          ) : (
            <ul className="g-players" aria-live="polite">
              {g.players.map((p) => (
                <li key={p.student_id}>
                  {p.team && <span className="g-team-dot" style={{ background: teamColor(p.team) }} title={teamName(p.team)} />}
                  {p.name}
                  <button onClick={() => act(() => api.removePlayer(id, p.student_id))} aria-label={tx('Remove {name}', { name: p.name })} title={tx('Remove')}>×</button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {(g.status === 'question' || g.status === 'reveal') && g.question && (
        <>
          <div className="fx-hud">
            <div className="fx-question grow" key={g.index}>
              <p className="fx-qnum">{tx('Question {n} of {total}', { n: g.index + 1, total: g.total })}</p>
              <p className="g-big">{g.question.prompt}</p>
            </div>
            {g.status === 'question' && <TimerRing msLeft={msLeft} limitS={g.question.time_limit_s} />}
          </div>
          <div className="g-choices">
            {g.question.choices.map((c, i) => (
              <div key={i} className={`g-choice ${CHOICE_CLASSES[i]}${g.status === 'reveal' && i !== g.question!.correct_index ? ' dim' : ''}${g.status === 'reveal' && i === g.question!.correct_index ? ' right' : ''}`}>
                <span className="g-shape" aria-hidden="true">{CHOICE_SHAPES[i]}</span>
                <span>{c}</span>
                {g.status === 'reveal' && i === g.question!.correct_index && <span className="sr-only">{tx('(correct answer)')}</span>}
              </div>
            ))}
          </div>
          {g.status === 'question' ? (
            <div className="row">
              <p className="g-big grow">{tx('{answered} of {total} answered', { answered: g.answered, total: g.players.length })}</p>
              <button onClick={next} disabled={busy}>{tx('Show the answer now')}</button>
            </div>
          ) : (
            <div className="teacher-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24 }}>
              <section>
                <h2>{tx('Answers')}</h2>
                <Counts counts={g.counts ?? []} correct={g.question.correct_index} />
              </section>
              <section>
                <h2>{g.teams ? tx('Teams') : tx('Top players')}</h2>
                {g.teams ? <Teams teams={g.teams} /> : <Board rows={g.board.slice(0, 5)} />}
              </section>
            </div>
          )}
          {g.status === 'reveal' && (
            <div className="row">
              <span className="grow" />
              <button className="primary" onClick={next} disabled={busy}>
                {g.index + 1 >= g.total ? tx('See final results') : tx('Next question')}
              </button>
            </div>
          )}
        </>
      )}

      {g.status === 'done' && (
        <>
          <div className="fx-banner right"><p className="g-big">{tx('Final results')}</p></div>
          {!g.teams && <Podium rows={g.board} />}
          {g.teams && (
            <section>
              <h2>{tx('Teams')}</h2>
              <Teams teams={g.teams} />
            </section>
          )}
          {g.board.length === 0 ? <p className="muted">{tx('Nobody played.')}</p> : <Board rows={g.board.slice(0, 10)} />}
        </>
      )}
    </main>
  )
}

function Counts({ counts, correct }: { counts: number[]; correct: number }) {
  const max = Math.max(1, ...counts)
  return (
    <div className="g-counts">
      {counts.map((n, i) => (
        <div key={i} className="g-count">
          <span aria-hidden="true">{CHOICE_SHAPES[i]}</span>
          <span className={`g-fill g-choice ${CHOICE_CLASSES[i]}${i === correct ? '' : ' dim'}`} style={{ width: `${(n / max) * 100}%`, minHeight: 0, padding: 0 }} />
          <strong>{n}</strong>
        </div>
      ))}
    </div>
  )
}

export function Board({ rows, me }: { rows: BoardRow[]; me?: string }) {
  return (
    <ol className="g-board">
      {rows.map((r) => (
        <li key={r.student_id} className={r.student_id === me ? 'me' : undefined}>
          <span className="g-rank">{r.rank}</span>
          <span>
            {r.team && <span className="g-team-dot" style={{ background: teamColor(r.team) }} title={teamName(r.team)} />}
            {r.name}
          </span>
          <span className="g-score">{r.score.toLocaleString(locale())}</span>
        </li>
      ))}
    </ol>
  )
}

export function Teams({ teams, mine }: { teams: TeamRow[]; mine?: number | null }) {
  return (
    <ol className="g-board">
      {teams.map((t, i) => (
        <li key={t.team} className={t.team === mine ? 'me' : undefined}>
          <span className="g-rank">{i + 1}</span>
          <span>
            <span className="g-team-dot" style={{ background: teamColor(t.team) }} />
            {teamName(t.team)} <span className="muted small">· {txn(t.members, '{n} player', '{n} players')}</span>
          </span>
          <span className="g-score">{t.score.toLocaleString(locale())}</span>
        </li>
      ))}
    </ol>
  )
}

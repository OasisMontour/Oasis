import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { StudentShell } from '../components/StudentShell'
import { useAuth } from '../auth/AuthProvider'
import { Board, Teams } from './GameHost'
import {
  api, CHOICE_CLASSES, CHOICE_SHAPES, gameError, modeName, msLeftNow, ordinal, POLL_MS, POWER_UPS, powerUpBlurb, powerUpName,
  teamColor, teamName, type PlayerState, type PowerUp,
} from '../lib/games'
import { useNow, usePoll } from '../lib/usePoll'
import { locale, tx, txn } from '../i18n'
import { CaravanPlay } from './CaravanPlay'
import '../games.css'

/** Student: a live game. Waits in the lobby, answers each question, sees how they did and where they stand. */
export function StudentGame() {
  const { id } = useParams()
  const { profile } = useAuth()
  // Once a Caravan game starts, the map screen takes over (it syncs on its own).
  const [caravan, setCaravan] = useState(false)
  const poll = usePoll<PlayerState>(id && !caravan ? () => api.state(id) : null, POLL_MS)
  const g = poll.value
  useEffect(() => {
    if (g?.mode === 'caravan' && g.status !== 'lobby') setCaravan(true)
  }, [g?.mode, g?.status])
  const now = useNow()
  const [sent, setSent] = useState<{ index: number; choice: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // A new question clears the last one's sent answer and any error.
  const qIndex = g?.index ?? -1
  useEffect(() => {
    setError(null)
  }, [qIndex, g?.status])

  if (!id) return null
  if (caravan) return <CaravanPlay id={id} />
  if (!g)
    return (
      <StudentShell>
        {poll.failures > 0 ? (
          <div className="s-card">
            <p className="s-alert" role="alert">{gameError(poll.lastError)}</p>
            <Link className="s-btn" to="/student/games">{tx('Back to games')}</Link>
          </div>
        ) : (
          <p className="s-muted">{tx('Loading…')}</p>
        )}
      </StudentShell>
    )

  const msLeft = msLeftNow(g.ms_left, poll.receivedAt, now)
  const mine = g.my_answer?.choice ?? (sent && sent.index === g.index ? sent.choice : null)

  const answer = async (choice: number) => {
    if (busy || mine !== null) return
    setBusy(true)
    setSent({ index: g.index, choice })
    try {
      await api.answer(id, g.index, choice)
      poll.refresh()
    } catch (e) {
      setSent(null)
      setError(gameError(e as Error))
    } finally {
      setBusy(false)
    }
  }

  const buy = async (item: PowerUp) => {
    setBusy(true)
    setError(null)
    try {
      await api.buy(id, item)
      poll.refresh()
    } catch (e) {
      setError(gameError(e as Error))
    } finally {
      setBusy(false)
    }
  }

  const coins = g.mode === 'coins'
  const scoreLabel = coins ? tx('{n} coins', { n: g.me.score.toLocaleString(locale()) }) : tx('{n} points', { n: g.me.score.toLocaleString(locale()) })

  return (
    <StudentShell>
      <div className="row">
        <h1 className="grow" style={{ margin: 0 }}>{g.title}</h1>
        <span className="s-pill">{modeName(g.mode)}</span>
      </div>
      <p className="s-muted">
        {g.me.team && (
          <>
            <span className="g-team-dot" style={{ background: teamColor(g.me.team) }} />
            {teamName(g.me.team)} ·{' '}
          </>
        )}
        {g.me.name} · {scoreLabel}
        {g.status !== 'lobby' && <> · {tx('Place {rank} of {players}', { rank: g.me.rank, players: g.players })}</>}
        {coins && g.me.streak > 1 && <> · {tx('Streak {n}', { n: g.me.streak })}</>}
      </p>
      {poll.failures > 2 && <p className="s-alert" role="alert">{tx('Lost connection to Oasis. Retrying…')}</p>}
      {error && <p className="s-alert" role="alert">{error}</p>}

      {g.status === 'lobby' && (
        <section className="s-card" aria-live="polite">
          <p className="g-big">{tx("You're in!")}</p>
          <p>{tx('Watch the board. The game starts when your teacher is ready.')}</p>
          <p className="s-muted">{txn(g.players, '{n} player has joined', '{n} players have joined')}</p>
        </section>
      )}

      {g.status === 'question' && g.question && (
        <section className="stack" aria-live="polite">
          <div className="row">
            <p className="s-muted grow">{tx('Question {n} of {total}', { n: g.index + 1, total: g.total })}</p>
            <span className={msLeft <= 5000 ? 'g-timer low' : 'g-timer'} aria-label={tx('{n} seconds left', { n: Math.ceil(msLeft / 1000) })}>
              {Math.ceil(msLeft / 1000)}
            </span>
          </div>
          <div className="g-bar" aria-hidden="true"><span style={{ width: `${(msLeft / (g.question.time_limit_s * 1000)) * 100}%` }} /></div>
          <p className="g-big">{g.question.prompt}</p>
          {(g.me.double_next || g.me.shield_next) && (
            <p className="s-muted">
              {tx('Active:')} {[g.me.double_next && powerUpName('double'), g.me.shield_next && powerUpName('shield')].filter(Boolean).join(', ')}
            </p>
          )}
          <div className="g-choices">
            {g.question.choices.map((c, i) => (
              <button key={i} className={`g-choice ${CHOICE_CLASSES[i]}${mine !== null && mine !== i ? ' dim' : ''}${mine === i ? ' picked' : ''}`}
                disabled={mine !== null || busy || msLeft <= 0} onClick={() => answer(i)} aria-pressed={mine === i}>
                <span className="g-shape" aria-hidden="true">{CHOICE_SHAPES[i]}</span>
                <span>{c}</span>
              </button>
            ))}
          </div>
          {mine !== null && <p className="g-big" role="status">{tx('Answer locked in. Watch the board!')}</p>}
          {mine === null && msLeft <= 0 && <p className="s-muted" role="status">{tx("Time's up.")}</p>}
        </section>
      )}

      {g.status === 'reveal' && g.question && (
        <section className="stack" aria-live="polite">
          <Result g={g} />
          <p className="s-muted">{g.question.prompt}</p>
          <p>
            {tx('Right answer:')} <strong>{CHOICE_SHAPES[g.question.correct_index ?? 0]} {g.question.choices[g.question.correct_index ?? 0]}</strong>
          </p>
          {coins && (
            <div className="stack-tight">
              <h2>{tx('Power-ups')}</h2>
              <div className="g-shop">
                {POWER_UPS.map((p) => {
                  const have = p.id === 'double' ? g.me.double_next : g.me.shield_next
                  return (
                    <div key={p.id} className="s-card stack-tight">
                      <strong>{powerUpName(p.id)}</strong>
                      <span className="s-muted">{powerUpBlurb(p.id)}</span>
                      <button className="s-btn" disabled={busy || have || g.me.score < p.cost} onClick={() => buy(p.id)}>
                        {have ? tx('Ready for the next question') : tx('Buy for {n} coins', { n: p.cost })}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {g.teams ? <Teams teams={g.teams} mine={g.me.team} /> : g.board && <Board rows={g.board} me={profile?.id} />}
          <p className="s-muted">{g.index + 1 >= g.total ? tx('That was the last question.') : tx('Next question coming up…')}</p>
        </section>
      )}

      {g.status === 'done' && (
        <section className="stack">
          <div className="g-result none">
            <p className="g-big">{tx('Game over!')}</p>
            <p>{tx('You finished {place} with {score}.', { place: ordinal(g.me.rank), score: scoreLabel })}</p>
          </div>
          {g.teams && <Teams teams={g.teams} mine={g.me.team} />}
          {g.board && <Board rows={g.board} me={profile?.id} />}
          <Link className="s-btn" to="/student/games">{tx('Back to games')}</Link>
        </section>
      )}
    </StudentShell>
  )
}

function Result({ g }: { g: PlayerState }) {
  const a = g.my_answer
  if (!a) return <div className="g-result none"><p className="g-big">{tx('No answer this time')}</p></div>
  return (
    <div className={a.correct ? 'g-result right' : 'g-result wrong'}>
      <p className="g-big">{a.correct ? tx('Correct!') : tx('Not quite')}</p>
      {a.correct && <p>{tx('+{n}', { n: (a.points ?? 0).toLocaleString(locale()) })}</p>}
    </div>
  )
}

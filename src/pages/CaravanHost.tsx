import { useState } from 'react'
import { Link } from 'react-router-dom'
import Brand from '../components/Brand'
import { CaravanMap } from '../components/CaravanMap'
import { caravanApi, clock, type CaravanHostState, type CaravanTeam } from '../lib/caravan'
import { api, gameError, msLeftNow, POLL_MS, teamColor, teamName } from '../lib/games'
import { useGamesBase } from '../lib/useGamesBase'
import { useNow, usePoll } from '../lib/usePoll'
import { locale, tx, txn } from '../i18n'
import '../games.css'

/** Teacher: the projected Caravan screen. The whole map live, team scores, how the class is answering. */
export function CaravanHost({ id }: { id: string }) {
  const base = useGamesBase()
  const poll = usePoll<CaravanHostState>(() => caravanApi.hostState(id), POLL_MS)
  const g = poll.value
  const now = useNow()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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

  if (!g) return <main className="g-host"><p className="muted">{tx('Loading…')}</p></main>

  const msLeft = g.paused ? g.ms_left : msLeftNow(g.ms_left, poll.receivedAt, now)
  const pct = g.answers.total ? Math.round((g.answers.right / g.answers.total) * 100) : null
  const done = g.status === 'done'
  const end = () => {
    if (window.confirm(tx('End the game for everyone?'))) void act(() => api.end(id))
  }

  return (
    <main className="g-host">
      <div className="g-host-top">
        <Brand />
        <span className="grow"><strong>{g.title}</strong> · {tx('Caravan')}</span>
        <span className="muted">{txn(g.players.length, '{n} player', '{n} players')}</span>
        {!done && (
          <>
            <span className={msLeft <= 30000 ? 'g-timer low' : 'g-timer'} style={{ fontSize: '2.2rem' }}>{clock(msLeft)}</span>
            <button onClick={() => act(() => caravanApi.pause(id, !g.paused))} disabled={busy}>
              {g.paused ? tx('Resume') : tx('Pause')}
            </button>
            <button onClick={end} disabled={busy}>{tx('End game')}</button>
          </>
        )}
        {done && <Link className="button" to={base}>{tx('Back to games')}</Link>}
      </div>
      {poll.failures > 2 && <p className="error" role="alert">{tx('Lost connection to Oasis. Retrying…')}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <div className="cv-host">
        <div className="cv-stage">
          <CaravanMap map={g.map} teamCount={g.team_count} players={g.players} relics={g.relics} labels="all"
            label={tx('Desert map with every player')} />
          {g.paused && !done && <div className="cv-over"><p className="g-big">{tx('Paused')}</p></div>}
          {done && <div className="cv-over"><p className="g-big">{tx('Final results')}</p></div>}
        </div>
        <aside className="stack">
          <h2>{tx('Relics at camp')}</h2>
          <CaravanTeams teams={g.teams} />
          <p className="muted">
            {pct === null ? tx('No answers yet.') : tx('Class accuracy so far: {pct}% ({right} of {total})', { pct, right: g.answers.right, total: g.answers.total })}
          </p>
          {g.hardest && (
            <div className="cv-hard">
              <strong>{tx('Hardest question so far')}</strong>
              <span>{g.hardest.prompt}</span>
              <span className="muted">{tx('{right} of {total} right', { right: g.hardest.right, total: g.hardest.total })}</span>
            </div>
          )}
          <p className="muted small">{tx('Players answer questions at wells to get water for walking, then carry relics back to their camp.')}</p>
        </aside>
      </div>
    </main>
  )
}

export function CaravanTeams({ teams, mine }: { teams: CaravanTeam[]; mine?: number }) {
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

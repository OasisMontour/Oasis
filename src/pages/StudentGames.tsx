import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { StudentShell } from '../components/StudentShell'
import { JoinGameForm } from '../components/JoinGameForm'
import { HostDialog, SetItem, type SetRow } from '../components/GameSets'
import { GameUnlockCard } from '../components/GameUnlock'
import { useGameUnlock } from '../lib/useGameUnlock'
import { supabase } from '../lib/supabase'
import { api, gameError, type PracticeSet } from '../lib/games'
import { locale, tx, txn } from '../i18n'
import '../games.css'

/** Student: join a live game, practice a set the teacher opened, or make your own set and host it. */
export function StudentGames() {
  const navigate = useNavigate()
  const [practice, setPractice] = useState<PracticeSet[] | null>(null)
  const [practiceError, setPracticeError] = useState(false)
  const [mine, setMine] = useState<SetRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [hosting, setHosting] = useState<SetRow | null>(null)
  const unlock = useGameUnlock()

  const loadMine = useCallback(async () => {
    const { data, error } = await supabase
      .from('game_sets')
      .select('id, title, updated_at, game_questions(count), game_practice(class_id)')
      .order('updated_at', { ascending: false })
    if (error) setError(tx("Couldn't load your games. Check your connection and refresh."))
    else setMine(data as SetRow[])
  }, [])

  useEffect(() => {
    api.practiceSets().then(setPractice, () => setPracticeError(true))
    void loadMine()
  }, [loadMine])

  const run = async (fn: () => Promise<unknown>) => {
    setError(null)
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError(gameError(e as Error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <StudentShell>
      <h1>{tx('Games')}</h1>
      <GameUnlockCard state={unlock} />
      <Link className="s-arcade" to="/student/football">
        <span className="s-arcade-ball" aria-hidden="true" />
        <span>
          <strong>Dune League Football</strong>
          <span>{tx('Build a team, call plays, win the Oasis Cup. Your season saves as you play.')}</span>
        </span>
        <span className="s-btn primary">{unlock && !unlock.unlocked ? '🔒 ' + tx('Locked') : tx('Play')}</span>
      </Link>

      <section className="s-card">
        <h2>{tx('Join a game')}</h2>
        <JoinGameForm />
      </section>

      <section className="s-card">
        <h2>{tx('Practice')}</h2>
        {practiceError && <p className="s-alert">{tx("Couldn't load practice sets. Check your Wi-Fi.")}</p>}
        {practice === null && !practiceError && <p className="s-muted">{tx('Loading…')}</p>}
        {practice?.length === 0 && <p className="s-muted">{tx('Nothing to practice yet. When your teacher opens a question set for practice, it shows up here.')}</p>}
        {Boolean(practice?.length) && <ul className="s-list">
          {practice?.map((s) => (
            <li key={s.set_id}>
              <Link className="s-row" to={`/student/practice/${s.set_id}`}>
                <span className="s-row-text">
                  <strong>{s.title}</strong>
                  <span className="s-muted">
                    {s.class_name} · {txn(s.questions, '{n} question', '{n} questions')}
                    {s.best !== null && <> · {tx('Best: {score}', { score: s.best.toLocaleString(locale()) })}</>}
                  </span>
                </span>
                <span className="s-btn">{tx('Play')}</span>
              </Link>
            </li>
          ))}
        </ul>}
      </section>

      <section className="s-card">
        <div className="row">
          <h2 className="grow" style={{ margin: 0 }}>{tx('My question sets')}</h2>
          <Link className="s-btn primary" to="/student/games/sets/new">{tx('Make a set')}</Link>
        </div>
        <p className="s-muted">{tx('Write your own questions, then host a game: your friends join with the code. Keep it school-appropriate.')}</p>
        {error && <p className="s-alert" role="alert">{error}</p>}
        {mine?.length === 0 && <p className="s-muted">{tx("You haven't made any question sets yet.")}</p>}
        <ul className="g-set-list">
          {mine?.map((s) => (
            <SetItem key={s.id} base="/student/games" teacher={false} set={s} classes={[]} busy={busy} onHost={() => setHosting(s)} run={run} reload={loadMine} />
          ))}
        </ul>
      </section>

      {hosting && (
        <HostDialog
          teacher={false}
          set={hosting}
          classes={[]}
          busy={busy}
          onClose={() => setHosting(null)}
          onStart={(_, mode, teams) =>
            run(async () => {
              const g = await api.createGame(hosting.id, null, mode, teams)
              navigate(`/student/games/host/${g.id}`)
            })
          }
        />
      )}
    </StudentShell>
  )
}

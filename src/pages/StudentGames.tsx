import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { StudentShell } from '../components/StudentShell'
import { JoinGameForm } from '../components/JoinGameForm'
import { api, type PracticeSet } from '../lib/games'
import { locale, tx, txn } from '../i18n'
import '../games.css'

/** Student: join a live game with the code on the board, or practice a set the teacher opened. */
export function StudentGames() {
  const [sets, setSets] = useState<PracticeSet[] | null>(null)
  const [setsError, setSetsError] = useState(false)

  useEffect(() => {
    api.practiceSets().then(setSets, () => setSetsError(true))
  }, [])

  return (
    <StudentShell>
      <h1>{tx('Games')}</h1>
      <section className="s-card">
        <h2>{tx('Join a game')}</h2>
        <JoinGameForm />
      </section>

      <section className="s-card">
        <h2>{tx('Practice')}</h2>
        {setsError && <p className="s-alert">{tx("Couldn't load practice sets. Check your Wi-Fi.")}</p>}
        {sets === null && !setsError && <p className="s-muted">{tx('Loading…')}</p>}
        {sets?.length === 0 && <p className="s-muted">{tx('Nothing to practice yet. When your teacher opens a question set for practice, it shows up here.')}</p>}
        <ul className="s-list">
          {sets?.map((s) => (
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
        </ul>
      </section>
    </StudentShell>
  )
}

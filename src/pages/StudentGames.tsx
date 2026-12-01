import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { StudentShell } from '../components/StudentShell'
import { api, cleanCode, gameError, type PracticeSet } from '../lib/games'
import { locale, tx, txn } from '../i18n'
import '../games.css'

/** Student: join a live game with the code on the board, or practice a set the teacher opened. */
export function StudentGames() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [sets, setSets] = useState<PracticeSet[] | null>(null)
  const [setsError, setSetsError] = useState(false)

  useEffect(() => {
    api.practiceSets().then(setSets, () => setSetsError(true))
  }, [])

  const join = async (e: FormEvent) => {
    e.preventDefault()
    const c = cleanCode(code)
    if (!c) return setError(tx('Game codes are 6 numbers.'))
    setError(null)
    setJoining(true)
    try {
      navigate(`/student/games/${await api.join(c)}`)
    } catch (err) {
      setError(gameError(err as Error))
      setJoining(false)
    }
  }

  return (
    <StudentShell>
      <h1>{tx('Games')}</h1>
      <section className="s-card">
        <h2>{tx('Join a game')}</h2>
        <form className="row" onSubmit={join}>
          <input className="text" inputMode="numeric" autoComplete="off" maxLength={9} value={code} onChange={(e) => setCode(e.target.value)}
            placeholder="123 456" aria-label={tx('Game code')} style={{ fontSize: '1.4rem', width: '9ch', letterSpacing: '.12em' }} />
          <button className="s-btn primary" disabled={joining}>{joining ? tx('Joining…') : tx('Join')}</button>
        </form>
        <p className="s-muted">{tx('Type the code your teacher shows on the board.')}</p>
        {error && <p className="s-alert" role="alert">{error}</p>}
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

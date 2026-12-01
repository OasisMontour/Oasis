import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { TeacherBar } from '../components/TeacherBar'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { api, gameError, MODES, modeBlurb, modeName, type GameMode } from '../lib/games'
import { locale, tx, txn } from '../i18n'
import '../games.css'

type SetRow = {
  id: string
  title: string
  updated_at: string
  game_questions: { count: number }[]
  game_practice: { class_id: string }[]
}
type ClassRow = { id: string; name: string }
type LessonRow = { id: string; title: string }

/** Teacher: question sets for class games. Host a live game, or open a set for solo practice. */
export function TeacherGames() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [sets, setSets] = useState<SetRow[] | null>(null)
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [lessons, setLessons] = useState<LessonRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [hosting, setHosting] = useState<SetRow | null>(null)
  const [fromLesson, setFromLesson] = useState('')

  const load = useCallback(async () => {
    if (!profile) return
    const [s, c, l] = await Promise.all([
      supabase.from('game_sets').select('id, title, updated_at, game_questions(count), game_practice(class_id)').order('updated_at', { ascending: false }),
      supabase.from('classes').select('id, name').eq('teacher_id', profile.id).order('name'),
      supabase.from('lessons').select('id, title').eq('teacher_id', profile.id).order('created_at', { ascending: false }),
    ])
    if (s.error || c.error || l.error) return setError(tx("Couldn't load your games. Check your connection and refresh."))
    setSets(s.data as SetRow[])
    setClasses(c.data as ClassRow[])
    setLessons(l.data as LessonRow[])
  }, [profile])

  useEffect(() => {
    void load()
  }, [load])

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

  const makeFromLesson = () =>
    run(async () => {
      const id = await api.setFromLesson(fromLesson)
      navigate(`/teacher/games/sets/${id}`)
    })

  return (
    <main className="page wide">
      <TeacherBar />
      <div className="dash-head">
        <div>
          <h1>{tx('Class games')}</h1>
          <p className="muted">{tx('Turn questions into a live game students join with a code, or open them for practice any time.')}</p>
        </div>
        <Link className="button primary" to="/teacher/games/sets/new">{tx('New question set')}</Link>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      <section className="card stack">
        <h2>{tx('Make a set from a lesson')}</h2>
        <p className="muted small">{tx("Copies the lesson's multiple-choice questions. Multi-select and short-answer questions are skipped. You can edit the set afterwards.")}</p>
        <div className="row">
          <select className="grow" value={fromLesson} onChange={(e) => setFromLesson(e.target.value)} aria-label={tx('Lesson')}>
            <option value="">{tx('Choose a lesson…')}</option>
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>{l.title}</option>
            ))}
          </select>
          <button onClick={makeFromLesson} disabled={!fromLesson || busy}>{tx('Make set')}</button>
        </div>
      </section>

      <section className="stack">
        <h2>{tx('Your question sets')}</h2>
        {sets === null && !error && <p className="muted">{tx('Loading…')}</p>}
        {sets?.length === 0 && <p className="muted">{tx('No question sets yet. Make one from a lesson, or start a new one.')}</p>}
        <ul className="g-set-list">
          {sets?.map((s) => (
            <SetItem key={s.id} set={s} classes={classes} busy={busy} onHost={() => setHosting(s)} run={run} reload={load} />
          ))}
        </ul>
      </section>

      {hosting && (
        <HostDialog
          set={hosting}
          classes={classes}
          onClose={() => setHosting(null)}
          onStart={(classId, mode, teams) =>
            run(async () => {
              const g = await api.createGame(hosting.id, classId, mode, teams)
              navigate(`/teacher/games/host/${g.id}`)
            })
          }
          busy={busy}
        />
      )}
    </main>
  )
}

function SetItem({
  set,
  classes,
  busy,
  onHost,
  run,
  reload,
}: {
  set: SetRow
  classes: ClassRow[]
  busy: boolean
  onHost: () => void
  run: (fn: () => Promise<unknown>) => Promise<void>
  reload: () => Promise<void>
}) {
  const n = set.game_questions[0]?.count ?? 0
  const practicing = new Set(set.game_practice.map((p) => p.class_id))
  const [results, setResults] = useState<Awaited<ReturnType<typeof api.practiceResults>> | null>(null)

  const togglePractice = (classId: string, on: boolean) =>
    run(async () => {
      await api.setPractice(set.id, classId, on)
      await reload()
    })

  const remove = () => {
    if (!window.confirm(tx('Delete “{title}”? Past games keep their results.', { title: set.title }))) return
    void run(async () => {
      await api.deleteSet(set.id)
      await reload()
    })
  }

  return (
    <li>
      <div className="g-set-head">
        <div className="grow">
          <strong>{set.title}</strong>
          <div className={n === 0 ? 'error small' : 'muted small'}>{txn(n, '{n} question', '{n} questions')}</div>
        </div>
        <button className="primary" onClick={onHost} disabled={busy || n === 0 || classes.length === 0}>{tx('Host a game')}</button>
        <Link className="button" to={`/teacher/games/sets/${set.id}`}>{tx('Edit')}</Link>
        <button className="danger" onClick={remove} disabled={busy}>{tx('Delete')}</button>
      </div>
      {classes.length > 0 && n > 0 && (
        <details>
          <summary>{practicing.size ? txn(practicing.size, 'Open for practice in {n} class', 'Open for practice in {n} classes') : tx('Practice: off')}</summary>
          <div className="stack-tight" style={{ marginTop: 8 }}>
            <p className="muted small">{tx('Students in these classes can play this set on their own, any time, from Games.')}</p>
            {classes.map((c) => (
              <label key={c.id} className="check">
                <input type="checkbox" checked={practicing.has(c.id)} disabled={busy} onChange={(e) => togglePractice(c.id, e.target.checked)} />
                {c.name}
              </label>
            ))}
            {practicing.size > 0 && (
              <button className="link" onClick={() => run(async () => setResults(await api.practiceResults(set.id)))}>
                {tx('Show practice results')}
              </button>
            )}
            {results && (results.length === 0 ? (
              <p className="muted small">{tx('Nobody has finished a practice run yet.')}</p>
            ) : (
              <div className="table-wrap">
                <table className="results-table">
                  <thead>
                    <tr><th>{tx('Student')}</th><th>{tx('Runs')}</th><th>{tx('Best score')}</th><th>{tx('Most right')}</th><th>{tx('Last played')}</th></tr>
                  </thead>
                  <tbody>
                    {results.map((r) => (
                      <tr key={r.email}>
                        <td>{r.name || r.email}</td>
                        <td>{r.runs}</td>
                        <td>{r.best.toLocaleString(locale())}</td>
                        <td>{tx('{right} of {total}', { right: r.best_right, total: n })}</td>
                        <td>{new Date(r.last).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </details>
      )}
    </li>
  )
}

function HostDialog({
  set,
  classes,
  busy,
  onClose,
  onStart,
}: {
  set: SetRow
  classes: ClassRow[]
  busy: boolean
  onClose: () => void
  onStart: (classId: string, mode: GameMode, teams: number) => void
}) {
  const [classId, setClassId] = useState(classes.length === 1 ? classes[0].id : '')
  const [mode, setMode] = useState<GameMode>('race')
  const [teams, setTeams] = useState(2)
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card" role="dialog" aria-modal="true" aria-labelledby="host-h">
        <h2 id="host-h">{tx('Host “{title}”', { title: set.title })}</h2>
        <label className="stack-tight">
          {tx('Class')}
          <select value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">{tx('Choose a class…')}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <span className="muted small">{tx('Only students in this class can join.')}</span>
        </label>
        <fieldset className="plain g-modes">
          <legend className="label">{tx('Game mode')}</legend>
          {MODES.map((m) => (
            <label key={m} className="g-mode">
              <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} />
              <span>
                <strong>{modeName(m)}</strong>
                <br />
                <span className="muted small">{modeBlurb(m)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {mode === 'teams' && (
          <label className="row">
            {tx('Number of teams')}
            <select value={teams} onChange={(e) => setTeams(Number(e.target.value))}>
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
        )}
        <div className="row">
          <button onClick={onClose}>{tx('Cancel')}</button>
          <button className="primary" disabled={!classId || busy} onClick={() => onStart(classId, mode, teams)}>{tx('Open the game')}</button>
        </div>
      </div>
    </div>
  )
}

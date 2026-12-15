import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { TeacherBar } from '../components/TeacherBar'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { api, gameError } from '../lib/games'
import { HostDialog, SetItem, type ClassRow, type SetRow } from '../components/GameSets'
import { tx } from '../i18n'
import '../games.css'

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
        <div className="row">
          <Link className="button" to="/teacher/games/sets/new?import=1">{tx('Import from Kahoot, Wayground, Quizlet or Blooket')}</Link>
          <Link className="button primary" to="/teacher/games/sets/new">{tx('New question set')}</Link>
        </div>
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
            <SetItem key={s.id} base="/teacher/games" teacher set={s} classes={classes} busy={busy} onHost={() => setHosting(s)} run={run} reload={load} />
          ))}
        </ul>
      </section>

      {hosting && (
        <HostDialog
          teacher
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

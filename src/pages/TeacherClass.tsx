import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/games'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { ROSTER_SYNC_EVENT } from '../lib/useClassroomSync'
import { AssignDialog } from '../components/AssignDialog'
import { TeacherBar } from '../components/TeacherBar'
import { checkClassroomPost, makeClassroomDraft, type AssignmentLink } from '../lib/assign'
import { ClassroomBadge } from './TeacherHome'
import { locale, tx, txn } from '../i18n'

type ClassInfo = { id: string; name: string; google_synced_at: string | null; game_unlock_score: number }
type Work = AssignmentLink & { lessons: { id: string; title: string } | null }
type LessonPick = { id: string; title: string; class_id: string | null; questions: { count: number }[]; assignments: { class_id: string }[] }
type Person = { email: string; name: string; signedIn: boolean }

/** One class (beta item 1): its assigned work, its students, and assigning any of the teacher's lessons to it. */
export function TeacherClass() {
  const { id = '' } = useParams()
  const { profile } = useAuth()
  const [cls, setCls] = useState<ClassInfo | null>(null)
  const [work, setWork] = useState<Work[]>([])
  const [lessons, setLessons] = useState<LessonPick[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [assigning, setAssigning] = useState<LessonPick | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!profile) return
    const [c, a, l, r, e] = await Promise.all([
      supabase.from('classes').select('id, name, google_synced_at, game_unlock_score').eq('id', id).eq('teacher_id', profile.id).maybeSingle(),
      supabase
        .from('assignments')
        .select('id, class_id, due_at, created_at, google_coursework_id, google_coursework_state, google_coursework_url, lessons(id, title)')
        .eq('class_id', id)
        .order('created_at', { ascending: false }),
      supabase.from('lessons').select('id, title, class_id, questions(count), assignments(class_id)').eq('teacher_id', profile.id).order('created_at', { ascending: false }),
      supabase.from('roster_entries').select('email, name').eq('class_id', id).order('name'),
      supabase.from('enrollments').select('profiles(email)').eq('class_id', id),
    ])
    if (!c.data) return setMissing(!c.error)
    setCls(c.data as ClassInfo)
    setWork((a.data as unknown as Work[]) ?? [])
    setLessons((l.data as LessonPick[]) ?? [])
    const signed = new Set(((e.data ?? []) as unknown as { profiles: { email: string } | null }[]).map((x) => x.profiles?.email))
    setPeople(((r.data ?? []) as { email: string; name: string }[]).map((p) => ({ ...p, signedIn: signed.has(p.email) })))
    setError(a.error?.message ?? l.error?.message ?? r.error?.message ?? null)
  }, [id, profile])

  useEffect(() => {
    load()
    const onSync = () => void load()
    window.addEventListener(ROSTER_SYNC_EVENT, onSync)
    return () => window.removeEventListener(ROSTER_SYNC_EVENT, onSync)
  }, [load])

  const run = async (fn: () => Promise<{ ok: boolean; message?: string }>, what: string) => {
    setError(null)
    setBusy(true)
    const r = await fn()
    setBusy(false)
    if (!r.ok) setError(`${what} ${r.message ?? ''}`)
    void load()
  }

  if (missing)
    return (
      <main className="page wide">
        <TeacherBar />
        <p className="error" role="alert">{tx("Couldn't open that class. It may not be one of yours, or it was removed from Google Classroom.")}</p>
        <Link className="button" to="/teacher">{tx("Back to your lessons")}</Link>
      </main>
    )

  const assignedHere = new Set(work.map((w) => w.lessons?.id))
  const available = lessons.filter((l) => !assignedHere.has(l.id))
  const signedIn = people.filter((p) => p.signedIn).length

  return (
    <main className="page wide">
      <TeacherBar />
      <p className="crumbs"><Link to="/teacher">{tx("← Home")}</Link></p>
      <div className="dash-head">
        <div>
          <p className="eyebrow">{tx("Class")}</p>
          <h1>{cls?.name ?? 'Loading…'}</h1>
          {cls && (
            <p className="muted small">
              {txn(people.length, '{n} student in Google Classroom', '{n} students in Google Classroom')} · {tx('{n} signed in to Oasis', { n: signedIn })}{cls.google_synced_at && ' · ' + tx('synced {time}', { time: new Date(cls.google_synced_at).toLocaleTimeString(locale(), { timeStyle: 'short' }) })}
            </p>
          )}
        </div>
        <Link className="button primary" to={`/teacher/lessons/new?class=${id}`}>{tx("New lesson for this class")}</Link>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {cls && <GameUnlockSetting classId={cls.id} score={cls.game_unlock_score} onSaved={(n) => setCls({ ...cls, game_unlock_score: n })} />}

      <div className="dash-grid">
        <section aria-labelledby="work-h">
          <h2 id="work-h">{tx("Assigned work ")}{work.length > 0 && <span className="count">{work.length}</span>}</h2>
          {cls && work.length === 0 && <p className="empty">{tx("Nothing assigned to this class yet. Pick one of your lessons below.")}</p>}
          <ul className="lesson-list" hidden={work.length === 0}>
            {work.map((w) => (
              <li key={w.id} className="lesson-item no-thumb">
                <div className="lesson-main">
                  <Link className="lesson-title" to={`/teacher/assignments/${w.id}`}>{w.lessons?.title ?? tx("Lesson")}</Link>
                  <div className="assigned small plain">
                    <span className="row">
                      {w.due_at ? <span className="muted">{tx("due ")}{new Date(w.due_at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</span> : <span className="muted">{tx("no due date")}</span>}
                      <ClassroomBadge
                        a={w}
                        busy={busy}
                        onDraft={() => void run(() => makeClassroomDraft(w.id), tx("The Google Classroom draft wasn't made."))}
                        onCheck={() => void run(() => checkClassroomPost(w.id), tx("Couldn't check Google Classroom."))}
                      />
                    </span>
                  </div>
                </div>
                <div className="lesson-actions">
                  <Link className="button" to={`/teacher/assignments/${w.id}`}>{tx("Results")}</Link>
                </div>
              </li>
            ))}
          </ul>

          <h2 className="spaced">{tx("Assign one of your lessons")}</h2>
          {lessons.length === 0 ? (
            <p className="muted">{tx("You haven't made any lessons yet.")}</p>
          ) : available.length === 0 ? (
            <p className="muted">{tx("Every one of your lessons is already assigned here.")}</p>
          ) : (
            <ul className="pick-list">
              {available.map((l) => (
                <li key={l.id}>
                  <span>
                    {l.title}
                    {l.class_id === id && <span className="tag">{tx("made for this class")}</span>}
                  </span>
                  <button onClick={() => setAssigning(l)}>{tx("Assign here…")}</button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside aria-labelledby="people-h" className="dash-classes">
          <h2 id="people-h">{tx("Students")}</h2>
          {people.length === 0 ? (
            <p className="muted small">{tx("No students on the Google Classroom roster yet.")}</p>
          ) : (
            <ul className="class-list people">
              {people.map((p) => (
                <li key={p.email}>
                  <span>{p.name || p.email}</span>
                  <span className={`small ${p.signedIn ? 'ok' : 'muted'}`}>{p.signedIn ? tx("Signed in") : tx("Not yet")}</span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      {assigning && cls && (
        <AssignDialog
          lesson={{ id: assigning.id, title: assigning.title, questionCount: assigning.questions[0]?.count ?? 0 }}
          classes={[{ id: cls.id, name: cls.name }]}
          assignedClassIds={new Set()}
          initialClassId={cls.id}
          onClose={() => setAssigning(null)}
          onAssigned={() => void load()}
        />
      )}
    </main>
  )
}

/** Learn first, then play: the score students need on this class's latest assignment before games unlock. */
function GameUnlockSetting({ classId, score, onSaved }: { classId: string; score: number; onSaved: (n: number) => void }) {
  const [value, setValue] = useState(String(score))
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const n = Number(value)
  const valid = value.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 100
  const save = async (next: number) => {
    setState('saving')
    try {
      await api.setGameUnlockScore(classId, next)
      onSaved(next)
      setValue(String(next))
      setState('saved')
    } catch {
      setState('error')
    }
  }
  return (
    <section className="card stack-tight" aria-labelledby="unlock-h">
      <h2 id="unlock-h" style={{ margin: 0 }}>{tx('Learn first, then play')}</h2>
      <p className="muted small">
        {score > 0
          ? tx('Students unlock games by scoring {n}% or higher on the latest assignment you gave this class. A new assignment locks games again until it is done. Your live class games and practice sets are always open.', { n: score })
          : tx('Off: students in this class can play games without finishing an assignment first.')}
      </p>
      <div className="row">
        <label className="row small">
          {tx('Score needed')}
          <input className="text" style={{ width: '5em' }} type="number" min={0} max={100} step={1} value={value}
            onChange={(e) => { setValue(e.target.value); setState('idle') }} aria-invalid={!valid} />
          %
        </label>
        <button className="small" disabled={!valid || n === score || state === 'saving'} onClick={() => save(n)}>{tx('Save')}</button>
        {score > 0 ? (
          <button className="small link" disabled={state === 'saving'} onClick={() => save(0)}>{tx('Turn off')}</button>
        ) : (
          <button className="small link" disabled={state === 'saving'} onClick={() => save(95)}>{tx('Turn on at 95%')}</button>
        )}
        {state === 'saved' && <span className="muted small" role="status">{tx('Saved.')}</span>}
        {state === 'error' && <span className="error small" role="alert">{tx("Couldn't save. Try again.")}</span>}
      </div>
    </section>
  )
}

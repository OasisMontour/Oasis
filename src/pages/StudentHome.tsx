import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { listMyAssignments } from '../lib/studentApi'
import { supabase } from '../lib/supabase'
import { REMOVED_TEXT, type MyRequest } from '../lib/teacherSignup'
import { assignmentStatus, dueLabel, progressPct, splitAssignments, type StudentAssignmentRow } from '../lib/player'
import { formatTime } from '../lib/time'
import { lessonVideo, thumbnailUrl } from '../lib/videoFile'
import { StudentShell } from '../components/StudentShell'
import { tx } from '../i18n'

// Most students arrive straight from the Classroom link and never see this. It's a to-do list.
// Classes come from the teacher's Google Classroom roster, so there's nothing to join.
export function StudentHome() {
  const { profile, signOut } = useAuth()
  const [rows, setRows] = useState<StudentAssignmentRow[] | null>(null)
  const [classCount, setClassCount] = useState(0)
  const [error, setError] = useState<string | null>(null)
  // A teacher whose access an admin removed lands here as a student. Tell them, instead of "no classes, personal Gmail?".
  const [removed, setRemoved] = useState(false)
  // Same for a teacher whose sign-up is still waiting for an admin: RequireRole sends them here from /teacher.
  const [pending, setPending] = useState(false)
  useEffect(() => {
    supabase.rpc('my_teacher_request').then(({ data }) => {
      const r = data as MyRequest | null
      setRemoved(r?.removed === true)
      setPending(r?.status === 'pending' && !r.removed && !r.blocked)
    })
  }, [])

  const load = useCallback(() => {
    setError(null)
    listMyAssignments()
      .then((r) => {
        setRows(r.rows)
        setClassCount(r.classCount)
      })
      .catch((e: Error) => setError(e.message))
  }, [])
  useEffect(load, [load])

  const { todo, done } = splitAssignments(rows ?? [])

  return (
    <StudentShell>
        <h1>{tx("Hi, ")}{profile?.name?.split(' ')[0] || 'there'}</h1>

        {removed && (
          <div className="s-alert" role="alert">
            <strong>{tx("Teacher access removed.")}</strong> {REMOVED_TEXT}{' '}
            <Link to="/report?from=%2Fstudent">{tx("Report a bug")}</Link>
          </div>
        )}

        {pending && (
          <div className="s-alert" role="status">
            <strong>{tx("Your teacher sign-up is waiting for a quick check.")}</strong>{tx(" The Oasis team approves new teachers by hand. Once you're approved, sign in again and you'll go straight to your teacher dashboard.")}{' '}
            <Link to="/teacher/signup">{tx("See your sign-up")}</Link>
          </div>
        )}

        {error && (
          <p className="s-alert" role="alert">
            {tx("Couldn't load your assignments. Check your Wi-Fi.")}{' '}
            <button className="s-btn" onClick={load}>
              {tx("Try again")}</button>
          </p>
        )}
        {!rows && !error && <p className="s-muted">{tx("Loading…")}</p>}

        {rows && classCount === 0 && !removed && !pending && (
          <div className="s-empty">
            <h2>{tx("No classes found")}</h2>
            <p>
              {tx("Oasis didn't find any classes for this account. If you signed in with a personal Gmail, sign out and use your school account. ")}<Link to="/student/settings">{tx("Settings")}</Link>{tx(" shows which account you're using.")}</p>
            <p>{tx("If it is your school account, your teacher may not have synced their Google Classroom yet. Check back later.")}</p>
            <button className="s-btn primary" onClick={signOut}>
              {tx("Sign out")}</button>
            <p className="s-muted">
              {tx("Teacher? ")}<Link to="/teacher/signup">{tx("Set up a teacher account with Google Classroom")}</Link>.
            </p>
          </div>
        )}

        {rows && classCount > 0 && (
          <>
            <section aria-labelledby="todo-h">
              <h2 id="todo-h">{tx("To do")}</h2>
              {todo.length === 0 ? (
                <p className="s-muted">{tx("Nothing to do right now. New assignments show up here and in Google Classroom.")}</p>
              ) : (
                <ul className="s-list">
                  {todo.map((a) => (
                    <AssignmentRow key={a.id} a={a} />
                  ))}
                </ul>
              )}
            </section>
            {done.length > 0 && (
              <section aria-labelledby="done-h">
                <h2 id="done-h">{tx("Done")}</h2>
                <ul className="s-list">
                  {done.map((a) => (
                    <AssignmentRow key={a.id} a={a} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
    </StudentShell>
  )
}

export function AssignmentRow({ a }: { a: StudentAssignmentRow }) {
  const status = assignmentStatus(a)
  const due = status === 'done' ? null : dueLabel(a.due_at)
  const pct = progressPct(a)
  const thumb = a.lessons ? thumbnailUrl(lessonVideo(a.lessons)) : null
  return (
    <li>
      <Link to={`/student/assignments/${a.id}`} className={`s-row ${status}`}>
        {thumb ? <img className="s-thumb" src={thumb} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <span className="s-thumb" />}
        <span className="s-row-text">
          <strong>{a.lessons?.title ?? tx("Video lesson")}</strong>
          <span className="s-muted">
            {[a.classes?.name, a.lessons ? formatTime(a.lessons.duration_s) : null].filter(Boolean).join(' · ')}
            {due && <span className={due.late ? 's-late' : ''}> · {due.text}</span>}
          </span>
          {status === 'in_progress' && (
            <span className="s-progress" aria-label={`${pct}% watched`}>
              <span style={{ width: `${pct}%` }} />
            </span>
          )}
        </span>
        <span className={`s-pill ${status}`}>{status === 'done' ? tx("Done") : status === 'in_progress' ? tx("Keep going") : tx("Start")}</span>
      </Link>
    </li>
  )
}

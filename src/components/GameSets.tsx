import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, maxTeams, MODES, modeBlurb, modeName, teamModes, type GameMode } from '../lib/games'
import { locale, tx, txn } from '../i18n'
import '../games.css'

export type SetRow = {
  id: string
  title: string
  updated_at: string
  game_questions: { count: number }[]
  game_practice: { class_id: string }[]
}
export type ClassRow = { id: string; name: string }

/** Shared by the teacher's and the student's Games pages. Teachers also get practice; students host with no class. */
export function SetItem({
  set,
  classes,
  busy,
  onHost,
  run,
  reload,
  base,
  teacher,
}: {
  base: string
  teacher: boolean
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
        <button className="primary" onClick={onHost} disabled={busy || n === 0 || (teacher && classes.length === 0)}>{tx('Host a game')}</button>
        <Link className="button" to={`${base}/sets/${set.id}`}>{tx('Edit')}</Link>
        <button className="danger" onClick={remove} disabled={busy}>{tx('Delete')}</button>
      </div>
      {teacher && classes.length > 0 && n > 0 && (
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

export function HostDialog({
  set,
  classes,
  busy,
  onClose,
  onStart,
  teacher,
}: {
  teacher: boolean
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
        {teacher ? (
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
        ) : (
          <p className="muted">{tx('Anyone signed in to Oasis with the code can join your game.')}</p>
        )}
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
        {teamModes(mode) && (
          <label className="row">
            {tx('Number of teams')}
            <select value={Math.min(teams, maxTeams(mode))} onChange={(e) => setTeams(Number(e.target.value))}>
              {[2, 3, 4, 5, 6].filter((n) => n <= maxTeams(mode)).map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
        )}
        <div className="row">
          <button onClick={onClose}>{tx('Cancel')}</button>
          <button className="primary" disabled={(teacher && !classId) || busy} onClick={() => onStart(classId, mode, Math.min(teams, maxTeams(mode)))}>{tx('Open the game')}</button>
        </div>
      </div>
    </div>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { TeacherBar } from '../components/TeacherBar'
import { CharacterArt } from '../components/CharacterArt'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { characterLabel, isBadName } from '../lib/characterArt'
import { characterApi, characterError, type Character, type RosterStudent } from '../lib/characters'
import { locale, tx, txn } from '../i18n'
import '../characters.css'

type ClassRow = { id: string; name: string }

/** Teacher: every character the students in a class have saved. Only teachers can remove characters. */
export function TeacherCharacters() {
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const [classes, setClasses] = useState<ClassRow[] | null>(null)
  const [roster, setRoster] = useState<RosterStudent[] | null>(null)
  const [view, setView] = useState<'current' | 'all'>('current')
  const [armed, setArmed] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const classId = params.get('class') ?? classes?.[0]?.id ?? ''

  useEffect(() => {
    if (!profile) return
    supabase.from('classes').select('id, name').eq('teacher_id', profile.id).order('name').then(({ data, error }) => {
      if (error) setError(tx("Couldn't load your classes. Check your connection and refresh."))
      else setClasses(data as ClassRow[])
    })
  }, [profile])

  const loadRoster = useCallback(async () => {
    if (!classId) return
    try {
      setRoster(await characterApi.classRoster(classId))
    } catch (e) {
      setError(characterError(e as Error))
    }
  }, [classId])

  useEffect(() => {
    setRoster(null)
    setArmed(null)
    void loadRoster()
  }, [loadRoster])

  const remove = async (c: Character) => {
    if (armed !== c.id) return setArmed(c.id)
    setArmed(null)
    setBusy(true)
    setError(null)
    try {
      await characterApi.remove(c.id)
      await loadRoster()
    } catch (e) {
      setError(characterError(e as Error))
    } finally {
      setBusy(false)
    }
  }

  const withChars = roster?.filter((s) => s.characters.length) ?? []
  const total = withChars.reduce((n, s) => n + s.characters.length, 0)
  const studentName = (s: RosterStudent) => s.name || s.email

  const card = (s: RosterStudent, c: Character, playing: boolean) => (
    <li key={c.id} className="ch-rtile">
      <CharacterArt c={c} className="ch-rart" />
      {view === 'all' && playing && <span className="ch-badge">{tx('Playing')}</span>}
      <strong>{isBadName(c.nickname) ? tx('Name hidden') : c.nickname}</strong>
      <span className="s-muted small">{characterLabel(c)} · {studentName(s)}</span>
      <span className="s-muted small">{new Date(c.created_at).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
      {view === 'current' && s.characters.length > 1 && (
        <span className="s-muted small">{txn(s.characters.length - 1, '{n} other saved', '{n} others saved')}</span>
      )}
      <button className={'ch-del' + (armed === c.id ? ' armed' : '')} disabled={busy} onClick={() => remove(c)}>
        {armed === c.id ? tx('Click again to remove') : tx('Remove')}
      </button>
    </li>
  )

  return (
    <main className="page wide">
      <TeacherBar />
      <div className="dash-head">
        <div>
          <h1>{tx('Characters')}</h1>
          <p className="muted">{tx('The characters your students made. Students can only add characters and switch between their own; only teachers can remove them.')}</p>
        </div>
        {classes && classes.length > 0 && (
          <select value={classId} aria-label={tx('Class')} onChange={(e) => setParams({ class: e.target.value })}>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {classes?.length === 0 && <p className="muted">{tx('No classes yet. Import your classes from Google Classroom on the Home page first.')}</p>}

      {roster && (
        <>
          <div className="ch-chips">
            <button className="ch-chip" aria-pressed={view === 'current'} onClick={() => { setView('current'); setArmed(null) }}>{tx('Playing now')}</button>
            <button className="ch-chip" aria-pressed={view === 'all'} onClick={() => { setView('all'); setArmed(null) }}>{tx('All saves')}</button>
          </div>
          <p className="muted">
            {view === 'current'
              ? tx('{made} of {students} students have made a character. Each card is the one they play as.', { made: withChars.length, students: roster.length })
              : txn(total, '{n} saved character', '{n} saved characters')}
          </p>
          <ul className="ch-roster">
            {view === 'current'
              ? withChars.map((s) => card(s, s.characters.find((c) => c.id === s.active) ?? s.characters[0], true))
              : withChars.flatMap((s) => s.characters.map((c) => card(s, c, c.id === s.active)))}
          </ul>
          {view === 'current' && roster.length > withChars.length && (
            <p className="muted small">
              {tx('No character yet:')} {roster.filter((s) => !s.characters.length).map(studentName).join(', ')}
            </p>
          )}
        </>
      )}
      {classId && roster === null && !error && <p className="muted">{tx('Loading…')}</p>}
    </main>
  )
}

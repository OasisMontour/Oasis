import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { GamesShell } from '../components/GamesShell'
import { ImportQuestions } from '../components/ImportQuestions'
import { useGamesBase } from '../lib/useGamesBase'
import { supabase } from '../lib/supabase'
import { api, blankSetQuestion, CHOICE_SHAPES, gameError, MAX_CHOICES, removeSetChoice, setProblems, TIME_LIMITS, type SetQuestion } from '../lib/games'
import { tx, txn } from '../i18n'
import '../games.css'

/** Teacher: write or edit a question set for class games. Multiple choice only, one right answer, a time limit each. */
export function GameSetEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const base = useGamesBase()
  const [title, setTitle] = useState('')
  const [questions, setQuestions] = useState<SetQuestion[]>(id ? [] : [blankSetQuestion()])
  const [loading, setLoading] = useState(Boolean(id))
  const [missing, setMissing] = useState(false)
  const [params] = useSearchParams()
  const [importing, setImporting] = useState(params.get('import') === '1')
  const [status, setStatus] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (!id) return
    let active = true
    void supabase
      .from('game_sets')
      .select('title, game_questions(prompt, choices, correct_index, time_limit_s, position)')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        setLoading(false)
        if (error || !data) return setMissing(true)
        setTitle(data.title)
        const qs = [...(data.game_questions as (SetQuestion & { position: number })[])].sort((a, b) => a.position - b.position)
        setQuestions(qs.length ? qs.map(({ prompt, choices, correct_index, time_limit_s }) => ({ prompt, choices, correct_index, time_limit_s })) : [blankSetQuestion()])
      })
    return () => {
      active = false
    }
  }, [id])

  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const edit = (i: number, q: SetQuestion) => {
    setQuestions((qs) => qs.map((x, j) => (j === i ? q : x)))
    setDirty(true)
    setStatus(null)
  }
  const move = (i: number, d: -1 | 1) => {
    setQuestions((qs) => {
      const out = [...qs]
      ;[out[i], out[i + d]] = [out[i + d], out[i]]
      return out
    })
    setDirty(true)
  }

  const save = async () => {
    const p = setProblems(title, questions)
    if (p.length) return setStatus({ kind: 'error', text: p.join(' ') })
    setSaving(true)
    try {
      const sid = await api.saveSet({ id, title: title.trim() }, questions)
      setDirty(false)
      setStatus({ kind: 'ok', text: tx('Saved.') })
      if (!id) navigate(`${base}/sets/${sid}`, { replace: true })
    } catch (e) {
      setStatus({ kind: 'error', text: gameError(e as Error) })
    } finally {
      setSaving(false)
    }
  }

  if (missing)
    return (
      <GamesShell>
        <p className="error" role="alert">{tx("Couldn't open that question set. It may have been deleted, or it belongs to someone else.")}</p>
        <Link className="button" to={base}>{tx('Back to games')}</Link>
      </GamesShell>
    )

  return (
    <GamesShell>
      <p className="crumbs"><Link to={base}>{tx('← Games')}</Link></p>
      <div className="dash-head">
        <h1>{id ? tx('Edit question set') : tx('New question set')}</h1>
        <button className="primary" onClick={save} disabled={saving || loading}>{saving ? tx('Saving…') : tx('Save')}</button>
      </div>
      {status && <p className={status.kind === 'error' ? 'error' : 'muted'} role={status.kind === 'error' ? 'alert' : 'status'}>{status.text}</p>}
      {loading ? (
        <p className="muted">{tx('Loading…')}</p>
      ) : (
        <div className="stack">
          <label className="stack-tight">
            {tx('Title')}
            <input className="text" value={title} maxLength={120} onChange={(e) => { setTitle(e.target.value); setDirty(true) }} placeholder={tx('e.g. Cell structures review')} />
          </label>
          {importing ? (
            <ImportQuestions
              onClose={() => setImporting(false)}
              onAdd={(qs, importedTitle) => {
                if (!title.trim() && importedTitle) setTitle(importedTitle)
                // A brand-new set starts with one empty question: replace it rather than keep it.
                setQuestions((cur) => [...cur.filter((q) => q.prompt.trim() || q.choices.some((c) => c.trim())), ...qs].slice(0, 100))
                setDirty(true)
                setImporting(false)
                setStatus({ kind: 'ok', text: txn(qs.length, 'Added {n} question. Check it, then save.', 'Added {n} questions. Check them, then save.') })
              }}
            />
          ) : (
            <button className="link" style={{ justifySelf: 'start' }} onClick={() => setImporting(true)}>{tx('Import from a link: Kahoot, Wayground, Quizlet, Blooket…')}</button>
          )}
          <p className="muted small">{txn(questions.length, '{n} question', '{n} questions')} · {tx('Pick the right answer with the circle. Students see the choices in the same order.')}</p>
          {questions.map((q, i) => (
            <QuestionEditor
              key={i}
              n={i + 1}
              q={q}
              onChange={(nq) => edit(i, nq)}
              onRemove={questions.length > 1 ? () => { setQuestions((qs) => qs.filter((_, j) => j !== i)); setDirty(true) } : undefined}
              onUp={i > 0 ? () => move(i, -1) : undefined}
              onDown={i < questions.length - 1 ? () => move(i, 1) : undefined}
            />
          ))}
          <div className="row">
            <button onClick={() => { setQuestions((qs) => [...qs, blankSetQuestion()]); setDirty(true) }} disabled={questions.length >= 100}>{tx('+ Add question')}</button>
            <span className="grow" />
            <button className="primary" onClick={save} disabled={saving}>{saving ? tx('Saving…') : tx('Save')}</button>
          </div>
        </div>
      )}
    </GamesShell>
  )
}

function QuestionEditor({
  n,
  q,
  onChange,
  onRemove,
  onUp,
  onDown,
}: {
  n: number
  q: SetQuestion
  onChange: (q: SetQuestion) => void
  onRemove?: () => void
  onUp?: () => void
  onDown?: () => void
}) {
  return (
    <fieldset className="g-q-edit plain">
      <legend className="sr-only">{tx('Question {n}', { n })}</legend>
      <div className="row">
        <strong className="grow">{tx('Question {n}', { n })}</strong>
        <label className="row">
          {tx('Time')}
          <select value={q.time_limit_s} onChange={(e) => onChange({ ...q, time_limit_s: Number(e.target.value) })}>
            {TIME_LIMITS.map((s) => (
              <option key={s} value={s}>{tx('{n} s', { n: s })}</option>
            ))}
          </select>
        </label>
        <button className="small" onClick={onUp} disabled={!onUp} aria-label={tx('Move question {n} up', { n })}>↑</button>
        <button className="small" onClick={onDown} disabled={!onDown} aria-label={tx('Move question {n} down', { n })}>↓</button>
        <button className="small danger" onClick={onRemove} disabled={!onRemove}>{tx('Delete')}</button>
      </div>
      <textarea className="text" rows={2} maxLength={500} value={q.prompt} placeholder={tx('Type the question')} aria-label={tx('Question {n}', { n })}
        onChange={(e) => onChange({ ...q, prompt: e.target.value })} />
      {q.choices.map((c, i) => (
        <div key={i} className="g-choice-row">
          <input type="radio" name={`right-${n}`} checked={q.correct_index === i} onChange={() => onChange({ ...q, correct_index: i })}
            aria-label={tx('Choice {v0} is correct', { v0: i + 1 })} />
          <span aria-hidden="true">{CHOICE_SHAPES[i]}</span>
          <input className="text grow" value={c} maxLength={200} placeholder={tx('Choice {v0}', { v0: i + 1 })}
            onChange={(e) => onChange({ ...q, choices: q.choices.map((x, j) => (j === i ? e.target.value : x)) })} />
          <button className="small" onClick={() => onChange(removeSetChoice(q, i))} disabled={q.choices.length <= 2} aria-label={tx('Remove choice')}>×</button>
        </div>
      ))}
      {q.choices.length < MAX_CHOICES && (
        <button className="link" style={{ justifySelf: 'start' }} onClick={() => onChange({ ...q, choices: [...q.choices, ''] })}>{tx('+ Add choice')}</button>
      )}
    </fieldset>
  )
}

import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { StudentShell } from '../components/StudentShell'
import { api, CHOICE_CLASSES, CHOICE_SHAPES, gameError, type SoloQuestion, type SoloResult } from '../lib/games'
import { useNow } from '../lib/usePoll'
import { locale, tx } from '../i18n'
import '../games.css'

/** Student: play a practice set alone. Right/wrong shows right after each answer; faster right answers score more. */
export function StudentPractice() {
  const { setId } = useParams()
  const [run, setRun] = useState<{ id: string; title: string; total: number } | null>(null)
  const [question, setQuestion] = useState<SoloQuestion | null>(null)
  const [shownAt, setShownAt] = useState(0)
  const [last, setLast] = useState<(SoloResult & { picked: number }) | null>(null)
  const [score, setScore] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)
  const [summary, setSummary] = useState<{ right: number } | null>(null)
  const now = useNow()

  useEffect(() => {
    if (!setId) return
    let active = true
    setRun(null)
    setLast(null)
    setScore(0)
    setError(null)
    setSummary(null)
    api.soloStart(setId).then(
      (r) => {
        if (!active) return
        setRun({ id: r.run_id, title: r.title, total: r.total })
        setQuestion(r.question)
        setShownAt(performance.now())
      },
      (e) => active && setError(gameError(e)),
    )
    return () => {
      active = false
    }
  }, [setId, round])

  const answer = async (choice: number) => {
    if (!run || !question || busy || last) return
    setBusy(true)
    try {
      const r = await api.soloAnswer(run.id, question.index, choice)
      setLast({ ...r, picked: choice })
      setScore(r.score)
    } catch (e) {
      setError(gameError(e as Error))
    } finally {
      setBusy(false)
    }
  }

  const next = () => {
    if (!last) return
    if (last.done) setSummary({ right: last.right })
    setQuestion(last.question)
    setLast(null)
    setShownAt(performance.now())
  }

  const msLeft = question ? Math.max(0, question.time_limit_s * 1000 - (now - shownAt)) : 0
  const finished = summary !== null

  return (
    <StudentShell>
      <p className="s-crumbs"><Link to="/student/games">{tx('← Games')}</Link></p>
      {error && (
        <div className="s-alert" role="alert">
          {error} <Link className="s-btn" to="/student/games">{tx('Back to games')}</Link>
        </div>
      )}
      {!run && !error && <p className="s-muted">{tx('Loading…')}</p>}
      {run && (
        <>
          <div className="row">
            <h1 className="grow" style={{ margin: 0 }}>{run.title}</h1>
            <span className="s-pill">{tx('{n} points', { n: score.toLocaleString(locale()) })}</span>
          </div>
          {question && !finished && (
            <section className="stack" aria-live="polite">
              <div className="row">
                <p className="s-muted grow">{tx('Question {n} of {total}', { n: question.index + 1, total: run.total })}</p>
                {!last && <span className="s-muted" aria-hidden="true">{Math.ceil(msLeft / 1000)}</span>}
              </div>
              {!last && <div className="g-bar" aria-hidden="true"><span style={{ width: `${(msLeft / (question.time_limit_s * 1000)) * 100}%` }} /></div>}
              <p className="g-big">{question.prompt}</p>
              <div className="g-choices">
                {question.choices.map((c, i) => {
                  const cls = last ? (i === last.correct_index ? ' right' : i === last.picked ? ' picked' : ' dim') : ''
                  return (
                    <button key={i} className={`g-choice ${CHOICE_CLASSES[i]}${cls}`} disabled={Boolean(last) || busy} onClick={() => answer(i)}>
                      <span className="g-shape" aria-hidden="true">{CHOICE_SHAPES[i]}</span>
                      <span>{c}</span>
                      {last && i === last.correct_index && <span className="sr-only">{tx('(correct answer)')}</span>}
                    </button>
                  )
                })}
              </div>
              {!last && <p className="s-muted small">{tx('Answer faster for more points. You can still answer after the bar runs out.')}</p>}
              {last && (
                <div className="row" role="status">
                  <p className={last.correct ? 'g-result right grow' : 'g-result wrong grow'} style={{ margin: 0, padding: 12 }}>
                    <strong>{last.correct ? tx('Correct! +{n}', { n: last.points }) : tx('Not quite. The right answer is marked.')}</strong>
                  </p>
                  <button className="s-btn primary big" onClick={next} autoFocus>
                    {last.done ? tx('See my score') : tx('Next question')}
                  </button>
                </div>
              )}
            </section>
          )}
          {finished && (
            <section className="s-card stack" aria-live="polite">
              <p className="g-big">{tx('Practice done!')}</p>
              <p>{tx('{right} of {total} right · {score} points', { right: summary.right, total: run.total, score: score.toLocaleString(locale()) })}</p>
              <div className="row">
                <button className="s-btn primary" onClick={() => setRound((r) => r + 1)}>{tx('Play again')}</button>
                <Link className="s-btn" to="/student/games">{tx('Back to games')}</Link>
              </div>
            </section>
          )}
        </>
      )}
    </StudentShell>
  )
}

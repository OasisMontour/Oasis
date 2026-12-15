import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { StudentShell } from '../components/StudentShell'
import { api, CHOICE_CLASSES, CHOICE_SHAPES, gameError, type SoloQuestion, type SoloResult } from '../lib/games'
import { useNow } from '../lib/usePoll'
import { locale, tx } from '../i18n'
import { Score, SoundToggle, Streak, TimerRing } from '../components/GameFx'
import { burst, practiceStars, sfx } from '../lib/gameFx'
import '../games.css'
import '../game-arena.css'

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
  const [streak, setStreak] = useState(0)
  const now = useNow()

  useEffect(() => {
    if (!setId) return
    let active = true
    setRun(null)
    setLast(null)
    setScore(0)
    setError(null)
    setSummary(null)
    setStreak(0)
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
      setStreak((n) => (r.correct ? n + 1 : 0))
      if (r.correct) {
        sfx('right')
        burst({ count: 40 })
      } else sfx('wrong')
    } catch (e) {
      setError(gameError(e as Error))
    } finally {
      setBusy(false)
    }
  }

  const next = () => {
    if (!last) return
    if (last.done) {
      setSummary({ right: last.right })
      const stars = practiceStars(last.right, run?.total ?? 1)
      sfx('win')
      if (stars >= 2) burst({ count: 70 + stars * 40, spread: 1.2 })
    }
    setQuestion(last.question)
    setLast(null)
    setShownAt(performance.now())
  }

  const msLeft = question ? Math.max(0, question.time_limit_s * 1000 - (now - shownAt)) : 0
  const finished = summary !== null

  return (
    <StudentShell>
      <p className="s-crumbs"><Link to="/student/games">{tx('← Games')}</Link></p>
      <div className="arena">
      {error && (
        <div className="s-alert" role="alert">
          {error} <Link className="s-btn" to="/student/games">{tx('Back to games')}</Link>
        </div>
      )}
      {!run && !error && <p className="s-muted">{tx('Loading…')}</p>}
      {run && (
        <>
          <div className="fx-hud">
            <h1 className="grow">{run.title}</h1>
            <Streak n={streak} />
            <span className="fx-chip gold" aria-label={tx('{n} points', { n: score.toLocaleString(locale()) })}>
              <Score value={score} label={(v) => tx('{n} points', { n: v })} />
            </span>
            <SoundToggle />
          </div>
          {question && !finished && (
            <section className="stack" aria-live="polite">
              <div className="fx-hud">
                <div className="fx-question grow" key={question.index}>
                  <p className="fx-qnum">{tx('Question {n} of {total}', { n: question.index + 1, total: run.total })}</p>
                  <p className="g-big">{question.prompt}</p>
                </div>
                {!last && <TimerRing msLeft={msLeft} limitS={question.time_limit_s} />}
              </div>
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
                  <div className={`fx-banner grow ${last.correct ? 'right' : 'wrong'}`} style={{ padding: 14 }}>
                    <strong>{last.correct ? tx('Correct!') : tx('Not quite. The right answer is marked.')}</strong>
                    {last.correct && <> <span className="fx-points" style={{ fontSize: '1.4rem' }}>{tx('+{n}', { n: last.points })}</span></>}
                  </div>
                  <button className="s-btn primary big" onClick={next} autoFocus>
                    {last.done ? tx('See my score') : tx('Next question')}
                  </button>
                </div>
              )}
            </section>
          )}
          {finished && (
            <section className="s-card stack fx-banner none" aria-live="polite">
              <div className="fx-stars" role="img" aria-label={tx('{n} of 3 stars', { n: practiceStars(summary.right, run.total) })}>
                {[1, 2, 3].map((k) => <span key={k} className={k <= practiceStars(summary.right, run.total) ? 'on' : ''}>★</span>)}
              </div>
              <p className="g-big">{tx('Practice done!')}</p>
              <p>{tx('{right} of {total} right · {score} points', { right: summary.right, total: run.total, score: score.toLocaleString(locale()) })}</p>
              <p className="s-muted">{practiceStars(summary.right, run.total) < 3 ? tx('Get 90% right for 3 stars.') : tx('Perfect run. Can you beat your score?')}</p>
              <div className="row" style={{ justifyContent: 'center' }}>
                <button className="s-btn primary" onClick={() => setRound((r) => r + 1)}>{tx('Play again')}</button>
                <Link className="s-btn" to="/student/games">{tx('Back to games')}</Link>
              </div>
            </section>
          )}
        </>
      )}
      </div>
    </StudentShell>
  )
}

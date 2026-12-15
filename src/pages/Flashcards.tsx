import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { StudentShell } from '../components/StudentShell'
import { TeacherBar } from '../components/TeacherBar'
import { supabase } from '../lib/supabase'
import {
  answerLearn, buildTest, checkTyped, dueCards, flashApi, formatTime, gradeTest, isPair, learnDone, learnProgress, learnQuestion,
  matchBoard, nextRound, parseCards, roundDone, shuffle, startLearn, type Card, type DeckRow, type DeckStats, type LearnState,
  type Progress, type TestAnswer, type TestQuestion, type Tile,
} from '../lib/flashcards'
import { tx, txn } from '../i18n'
import '../flash.css'

// Flashcards: decks list, deck editor, and the study page (Cards, Learn, Match, Test, Review).
// Teachers make decks and open them to classes; students study them and can make their own.

function useBase() {
  const { profile } = useAuth()
  return profile?.role === 'teacher' ? '/teacher/flashcards' : '/student/flashcards'
}

function Shell({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  if (profile?.role === 'teacher')
    return (
      <main className="page wide">
        <TeacherBar />
        <div className="fc">{children}</div>
      </main>
    )
  return (
    <StudentShell>
      <div className="fc">{children}</div>
    </StudentShell>
  )
}

const errText = (e: unknown) => {
  const m = (e as Error)?.message ?? ''
  if (/fetch|network/i.test(m)) return tx("Couldn't reach Oasis. Check your Wi-Fi, then try again.")
  const t = tx(m.replace(/^card \d+: /, ''))
  return t ? t[0].toUpperCase() + t.slice(1) : tx('Something went wrong. Try again.')
}

// ---------------------------------------------------------------- list

export function FlashDecks() {
  const base = useBase()
  const { profile } = useAuth()
  const teacher = profile?.role === 'teacher'
  const [decks, setDecks] = useState<DeckRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    flashApi.myDecks().then(setDecks, (e) => setError(errText(e)))
  }, [])
  const due = decks?.reduce((n, d) => n + d.due, 0) ?? 0
  const mine = decks?.filter((d) => d.mine) ?? []
  const shared = decks?.filter((d) => !d.mine) ?? []
  return (
    <Shell>
      <div className="fc-head">
        <div>
          <p className="fc-eyebrow">{tx('Study')}</p>
          <h1>{tx('Flashcards')}</h1>
        </div>
        <Link className="fc-btn primary" to={`${base}/new`}>{tx('Make a deck')}</Link>
      </div>
      {error && <p className="fc-alert" role="alert">{error}</p>}
      {!teacher && due > 0 && (
        <section className="fc-due">
          <span className="fc-due-num">{due}</span>
          <div className="grow">
            <strong>{txn(due, '{n} card to review today', '{n} cards to review today')}</strong>
            <p>{tx('Spaced review brings each card back just before you would forget it. A few minutes a day beats cramming.')}</p>
          </div>
        </section>
      )}
      {decks === null && !error && <p className="fc-muted">{tx('Loading…')}</p>}
      {!teacher && (
        <DeckList title={tx('From your classes')} decks={shared} base={base}
          empty={tx('When your teacher opens a flashcard deck to your class, it shows up here.')} />
      )}
      <DeckList title={teacher ? tx('Your decks') : tx('Your own decks')} decks={mine} base={base}
        empty={teacher ? tx('Make a deck, then open it to a class so students can study it.') : tx('Make your own deck to study anything you want.')} />
    </Shell>
  )
}

function DeckList({ title, decks, base, empty }: { title: string; decks: DeckRow[]; base: string; empty: string }) {
  return (
    <section className="fc-section">
      <h2>{title}</h2>
      {decks.length === 0 ? <p className="fc-muted">{empty}</p> : (
        <ul className="fc-decks">
          {decks.map((d) => (
            <li key={d.id}>
              <Link to={`${base}/${d.id}`} className="fc-deck">
                <span className="fc-deck-stack" aria-hidden="true"><i /><i /><i /></span>
                <strong>{d.title}</strong>
                <span className="fc-muted small">
                  {txn(d.cards, '{n} card', '{n} cards')}
                  {d.class_names && <> · {d.class_names}</>}
                </span>
                <span className="fc-meter" aria-label={tx('{n} of {total} mastered', { n: d.mastered, total: d.cards })}>
                  <i style={{ width: `${d.cards ? (100 * d.mastered) / d.cards : 0}%` }} />
                </span>
                {d.due > 0 && <span className="fc-pill">{txn(d.due, '{n} due', '{n} due')}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- editor

type EditCard = { id?: string; term: string; definition: string }

export function FlashDeckEditor() {
  const { id } = useParams()
  const base = useBase()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const [title, setTitle] = useState('')
  const [cards, setCards] = useState<EditCard[]>([{ term: '', definition: '' }, { term: '', definition: '' }])
  const [paste, setPaste] = useState('')
  const [fromSet, setFromSet] = useState<{ id: string; title: string }[]>([])
  const [status, setStatus] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (id)
      flashApi.deck(id).then((d) => {
        if (!d) return setStatus({ kind: 'error', text: tx("Couldn't open that deck.") })
        setTitle(d.deck.title)
        setCards(d.cards.map((c) => ({ id: c.id, term: c.term, definition: c.definition })))
      }, (e) => setStatus({ kind: 'error', text: errText(e) }))
    // Your own game sets can become decks: question -> right answer.
    if (profile)
      void supabase.from('game_sets').select('id, title').eq('owner_id', profile.id).order('updated_at', { ascending: false })
        .then(({ data }) => setFromSet((data ?? []) as { id: string; title: string }[]))
  }, [id, profile])

  const pasted = useMemo(() => parseCards(paste), [paste])
  const filled = cards.filter((c) => c.term.trim() || c.definition.trim())

  const addFromSet = async (setId: string) => {
    const { data } = await supabase.from('game_questions').select('prompt, choices, correct_index').eq('set_id', setId).order('position')
    const add = ((data ?? []) as { prompt: string; choices: string[]; correct_index: number | null }[])
      .filter((q) => q.correct_index !== null)
      .map((q) => ({ term: q.choices[q.correct_index!], definition: q.prompt }))
    setCards((cs) => [...cs.filter((c) => c.term.trim() || c.definition.trim()), ...add].slice(0, 300))
    if (!title.trim()) setTitle(fromSet.find((s) => s.id === setId)?.title ?? '')
  }

  const save = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const did = await flashApi.save({ id, title: title.trim() }, filled.map((c) => ({ ...c, term: c.term.trim(), definition: c.definition.trim() })))
      navigate(`${base}/${did}`)
    } catch (e) {
      setStatus({ kind: 'error', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell>
      <p className="fc-crumbs"><Link to={base}>{tx('← Flashcards')}</Link></p>
      <div className="fc-head">
        <h1>{id ? tx('Edit deck') : tx('New deck')}</h1>
        <button className="fc-btn primary" onClick={save} disabled={busy || !title.trim() || filled.length === 0}>{busy ? tx('Saving…') : tx('Save')}</button>
      </div>
      {status && <p className={status.kind === 'error' ? 'fc-alert' : 'fc-muted'} role="alert">{status.text}</p>}
      <label className="fc-label">
        {tx('Title')}
        <input className="fc-input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={tx('e.g. Cell parts')} />
      </label>

      <details className="fc-paste">
        <summary>{tx('Paste a list or bring in a question set')}</summary>
        <p className="fc-muted small">{tx("One card per line: the term, then a tab, a dash, a colon or a comma, then the definition. Quizlet's Export text works as it is.")}</p>
        <textarea className="fc-input" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Nucleus\tHolds the DNA\nRibosome - Makes proteins'} />
        <div className="row">
          <button className="fc-btn" disabled={!pasted.length} onClick={() => {
            setCards((cs) => [...cs.filter((c) => c.term.trim() || c.definition.trim()), ...pasted].slice(0, 300))
            setPaste('')
          }}>{pasted.length ? txn(pasted.length, 'Add {n} card', 'Add {n} cards') : tx('Add cards')}</button>
          {fromSet.length > 0 && (
            <select className="fc-input" defaultValue="" onChange={(e) => { if (e.target.value) void addFromSet(e.target.value); e.target.value = '' }} aria-label={tx('Bring in a question set')}>
              <option value="">{tx('Bring in a question set…')}</option>
              {fromSet.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          )}
        </div>
      </details>

      <ol className="fc-edit-list">
        {cards.map((c, i) => (
          <li key={i} className="fc-edit-card">
            <span className="fc-num">{i + 1}</span>
            <label>
              <span className="fc-muted small">{tx('Term')}</span>
              <input className="fc-input" value={c.term} maxLength={300} onChange={(e) => setCards((cs) => cs.map((x, j) => (j === i ? { ...x, term: e.target.value } : x)))} />
            </label>
            <label>
              <span className="fc-muted small">{tx('Definition')}</span>
              <textarea className="fc-input" rows={2} value={c.definition} maxLength={1000} onChange={(e) => setCards((cs) => cs.map((x, j) => (j === i ? { ...x, definition: e.target.value } : x)))} />
            </label>
            <button className="fc-icon" aria-label={tx('Remove card {n}', { n: i + 1 })} onClick={() => setCards((cs) => cs.filter((_, j) => j !== i))}>×</button>
          </li>
        ))}
      </ol>
      <button className="fc-btn" onClick={() => setCards((cs) => [...cs, { term: '', definition: '' }])} disabled={cards.length >= 300}>{tx('+ Add card')}</button>
    </Shell>
  )
}

// ---------------------------------------------------------------- study page

type Mode = 'cards' | 'learn' | 'match' | 'test' | 'review'
type Loaded = { deck: { id: string; title: string; owner_id: string }; cards: Card[]; progress: Record<string, Progress>; stats: DeckStats }

export function FlashStudy() {
  const { id } = useParams()
  const base = useBase()
  const { profile } = useAuth()
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('cards')
  const load = useCallback(() => {
    flashApi.deck(id!).then((d) => (d ? setData(d) : setError(tx("Couldn't open that deck. It may have been deleted, or it isn't open to your class."))), (e) => setError(errText(e)))
  }, [id])
  useEffect(load, [load])

  if (error) return <Shell><p className="fc-alert" role="alert">{error}</p><Link to={base}>{tx('← Flashcards')}</Link></Shell>
  if (!data) return <Shell><p className="fc-muted">{tx('Loading…')}</p></Shell>

  const mine = data.deck.owner_id === profile?.id
  const due = dueCards(data.cards, data.progress)
  const setProgress = (cardId: string, p: Partial<Progress>) =>
    setData((d) => d && { ...d, progress: { ...d.progress, [cardId]: { ...(d.progress[cardId] ?? { card_id: cardId, box: 0, due_at: new Date().toISOString(), reviews: 0, correct: 0, starred: false }), ...p } } })
  // Every answer feeds spaced review. Teachers trying their own deck aren't tracked.
  const review = (card: Card, right: boolean) => {
    if (profile?.role !== 'student') return
    flashApi.review(card.id, right).then((r) => setProgress(card.id, { box: r.box, due_at: r.due_at, reviews: (data.progress[card.id]?.reviews ?? 0) + 1 }), () => undefined)
  }

  const tabs: [Mode, string][] = [
    ['cards', tx('Cards')], ['learn', tx('Learn')], ['match', tx('Match')], ['test', tx('Test')],
    ['review', due.length ? tx('Review ({n})', { n: due.length }) : tx('Review')],
  ]
  return (
    <Shell>
      <p className="fc-crumbs"><Link to={base}>{tx('← Flashcards')}</Link></p>
      <div className="fc-head">
        <div>
          <h1>{data.deck.title}</h1>
          <p className="fc-muted">
            {txn(data.cards.length, '{n} card', '{n} cards')}
            {data.stats.best_match_ms && <> · {tx('Best match {t}', { t: formatTime(data.stats.best_match_ms) })}</>}
            {data.stats.best_test !== null && <> · {tx('Best test {n}%', { n: data.stats.best_test })}</>}
          </p>
        </div>
        {mine && <Link className="fc-btn" to={`${base}/${data.deck.id}/edit`}>{tx('Edit')}</Link>}
      </div>
      {mine && profile?.role === 'teacher' && <OpenToClasses deckId={data.deck.id} />}
      <nav className="fc-tabs" aria-label={tx('Study modes')}>
        {tabs.map(([m, label]) => (
          <button key={m} className={m === mode ? 'on' : ''} aria-pressed={m === mode} onClick={() => setMode(m)}>{label}</button>
        ))}
      </nav>
      {data.cards.length === 0 ? <p className="fc-muted">{tx('This deck has no cards yet.')}</p>
        : mode === 'cards' ? <CardsMode cards={data.cards} progress={data.progress} onStar={(c, on) => { setProgress(c.id, { starred: on }); if (profile?.role === 'student') void flashApi.star(c.id, on) }} />
        : mode === 'learn' ? <LearnMode cards={data.cards} onAnswer={review} />
        : mode === 'match' ? <MatchMode cards={data.cards} best={data.stats.best_match_ms} onDone={(ms) => profile?.role === 'student' && flashApi.record(data.deck.id, ms, null).then((s) => setData((d) => d && { ...d, stats: s }), () => undefined)} />
        : mode === 'test' ? <TestMode cards={data.cards} title={data.deck.title} onDone={(score, right, qs) => {
            qs.forEach((q, i) => review(q.card, right[i]))
            if (profile?.role === 'student') flashApi.record(data.deck.id, null, score).then((s) => setData((d) => d && { ...d, stats: s }), () => undefined)
          }} />
        : <ReviewMode due={due} onAnswer={review} />}
    </Shell>
  )
}

function OpenToClasses({ deckId }: { deckId: string }) {
  const { profile } = useAuth()
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([])
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [progress, setProgress] = useState<{ cls: string; rows: Awaited<ReturnType<typeof flashApi.classProgress>> } | null>(null)
  useEffect(() => {
    if (!profile) return
    supabase.from('classes').select('id, name').eq('teacher_id', profile.id).order('name').then(({ data }) => setClasses((data ?? []) as { id: string; name: string }[]))
    supabase.from('flash_deck_classes').select('class_id').eq('deck_id', deckId).then(({ data }) => setOpen(new Set(((data ?? []) as { class_id: string }[]).map((x) => x.class_id))))
  }, [deckId, profile])
  if (!classes.length) return null
  return (
    <section className="fc-section fc-open">
      <h2>{tx('Open to classes')}</h2>
      <div className="row">
        {classes.map((c) => (
          <label key={c.id} className="fc-check">
            <input type="checkbox" checked={open.has(c.id)} onChange={async (e) => {
              const on = e.target.checked
              await flashApi.openToClass(deckId, c.id, on)
              setOpen((s) => { const n = new Set(s); if (on) n.add(c.id); else n.delete(c.id); return n })
            }} />
            {c.name}
          </label>
        ))}
      </div>
      <div className="row">
        {[...open].map((cid) => (
          <button key={cid} className="fc-btn small" onClick={() => flashApi.classProgress(deckId, cid).then((rows) => setProgress({ cls: cid, rows }))}>
            {tx('Progress: {name}', { name: classes.find((c) => c.id === cid)?.name ?? '' })}
          </button>
        ))}
      </div>
      {progress && (
        <table className="fc-table">
          <thead><tr><th>{tx('Student')}</th><th>{tx('Studied')}</th><th>{tx('Mastered')}</th><th>{tx('Due')}</th></tr></thead>
          <tbody>
            {progress.rows.map((r) => (
              <tr key={r.email}><td>{r.name || r.email}</td><td>{r.studied}</td><td>{r.mastered}</td><td>{r.due}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- Cards: flip, shuffle, star

function CardsMode({ cards, progress, onStar }: { cards: Card[]; progress: Record<string, Progress>; onStar: (c: Card, on: boolean) => void }) {
  const [order, setOrder] = useState(cards)
  const [i, setI] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [starredOnly, setStarredOnly] = useState(false)
  const [defFirst, setDefFirst] = useState(false)
  const list = starredOnly ? order.filter((c) => progress[c.id]?.starred) : order
  const card = list[Math.min(i, list.length - 1)]
  const go = (d: number) => { setFlipped(false); setI((n) => Math.max(0, Math.min(list.length - 1, n + d))) }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === ' ') { e.preventDefault(); setFlipped((f) => !f) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  const front = defFirst ? card?.definition : card?.term
  const back = defFirst ? card?.term : card?.definition
  return (
    <div className="fc-study">
      <div className="row fc-tools">
        <button className="fc-btn small" onClick={() => { setOrder(shuffle(cards)); setI(0); setFlipped(false) }}>{tx('Shuffle')}</button>
        <button className="fc-btn small" onClick={() => { setOrder(cards); setI(0); setFlipped(false) }}>{tx('In order')}</button>
        <label className="fc-check"><input type="checkbox" checked={starredOnly} onChange={(e) => { setStarredOnly(e.target.checked); setI(0) }} />{tx('Starred only')}</label>
        <label className="fc-check"><input type="checkbox" checked={defFirst} onChange={(e) => setDefFirst(e.target.checked)} />{tx('Definition first')}</label>
      </div>
      {!card ? <p className="fc-muted">{tx('No starred cards yet. Star the ones you find hard.')}</p> : (
        <>
          <button className={`fc-flip ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped((f) => !f)} aria-label={flipped ? tx('Showing the back. Press to flip.') : tx('Showing the front. Press to flip.')}>
            <span className="fc-face front"><span>{front}</span></span>
            <span className="fc-face back"><span>{back}</span></span>
          </button>
          <div className="row fc-nav">
            <button className="fc-btn" onClick={() => go(-1)} disabled={i === 0} aria-label={tx('Previous card')}>←</button>
            <span className="fc-muted">{tx('{n} of {total}', { n: Math.min(i, list.length - 1) + 1, total: list.length })}</span>
            <button className="fc-btn" onClick={() => go(1)} disabled={i >= list.length - 1} aria-label={tx('Next card')}>→</button>
            <button className={`fc-star ${progress[card.id]?.starred ? 'on' : ''}`} aria-pressed={Boolean(progress[card.id]?.starred)}
              onClick={() => onStar(card, !progress[card.id]?.starred)}>{progress[card.id]?.starred ? '★' : '☆'} {tx('Star')}</button>
          </div>
          <p className="fc-muted small">{tx('Space flips the card, ← → move between cards.')}</p>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Learn

function LearnMode({ cards, onAnswer }: { cards: Card[]; onAnswer: (c: Card, right: boolean) => void }) {
  const [state, setState] = useState<LearnState>(() => startLearn(cards, Math.random))
  const q = useMemo(() => learnQuestion(state, cards, Math.random), [state, cards])
  const [feedback, setFeedback] = useState<{ right: boolean; close?: boolean; answer: string } | null>(null)
  const [typed, setTyped] = useState('')

  const answer = (right: boolean, close = false) => {
    if (!q) return
    onAnswer(q.card, right)
    setFeedback({ right, close, answer: q.card.term })
  }
  const next = () => {
    const s = answerLearn(state, feedback!.right)
    setFeedback(null)
    setTyped('')
    setState(roundDone(s) && !learnDone(s) ? nextRound(s, Math.random) : s)
  }

  const pct = Math.round(learnProgress(state) * 100)
  if (learnDone(state))
    return (
      <div className="fc-study fc-done">
        <p className="fc-big">🎉</p>
        <h2>{tx('You learned all {n} cards!', { n: cards.length })}</h2>
        <p className="fc-muted">{tx('They will come back in Review over the next days, so they stick.')}</p>
        <button className="fc-btn primary" onClick={() => setState(startLearn(cards, Math.random))}>{tx('Learn again')}</button>
      </div>
    )
  if (!q) return null
  return (
    <div className="fc-study">
      <div className="fc-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={tx('Learned')}><i style={{ width: `${pct}%` }} /></div>
      <p className="fc-muted small">{tx('Round {n} · {done} of {total} learned', { n: state.rounds, done: state.cards.filter((c) => c.stage === 2).length, total: cards.length })}</p>
      <div className="fc-q">
        <p className="fc-eyebrow">{q.kind === 'choice' ? tx('Choose the term') : tx('Type the term')}</p>
        <p className="fc-prompt">{q.card.definition}</p>
      </div>
      {q.kind === 'choice' ? (
        <div className="fc-choices">
          {q.choices.map((c, i) => (
            <button key={i} disabled={Boolean(feedback)}
              className={feedback ? (i === q.answer ? 'right' : '') : ''}
              onClick={() => answer(i === q.answer)}>{c}</button>
          ))}
        </div>
      ) : (
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (feedback) return next(); const r = checkTyped(typed, q.card.term); answer(r !== 'wrong', r === 'close') }}>
          <input className="fc-input grow" autoFocus value={typed} disabled={Boolean(feedback)} onChange={(e) => setTyped(e.target.value)} aria-label={tx('Your answer')} />
          {!feedback && <button className="fc-btn primary" type="submit">{tx('Check')}</button>}
          {!feedback && <button className="fc-btn" type="button" onClick={() => answer(false)}>{tx("I don't know")}</button>}
        </form>
      )}
      {feedback && (
        <div className={`fc-feedback ${feedback.right ? 'right' : 'wrong'}`} role="status">
          <strong>{feedback.right ? (feedback.close ? tx('Almost: check the spelling.') : tx('Right!')) : tx('Not quite.')}</strong>
          {(!feedback.right || feedback.close) && <span> {tx('Answer: {a}', { a: feedback.answer })}</span>}
          <button className="fc-btn primary" autoFocus onClick={next}>{tx('Continue')}</button>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Match

function MatchMode({ cards, best, onDone }: { cards: Card[]; best: number | null; onDone: (ms: number) => void }) {
  const [tiles, setTiles] = useState<Tile[]>(() => matchBoard(cards, Math.random))
  const [gone, setGone] = useState<Set<string>>(new Set())
  const [picked, setPicked] = useState<Tile | null>(null)
  const [miss, setMiss] = useState<string | null>(null)
  const [start, setStart] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [result, setResult] = useState<number | null>(null)
  const [penalty, setPenalty] = useState(0)

  useEffect(() => {
    if (start === null || result !== null) return
    const t = window.setInterval(() => setNow(Date.now()), 100)
    return () => window.clearInterval(t)
  }, [start, result])

  const restart = () => { setTiles(matchBoard(cards, Math.random)); setGone(new Set()); setPicked(null); setStart(null); setResult(null); setPenalty(0) }
  const tap = (t: Tile) => {
    if (gone.has(t.key) || result !== null) return
    if (start === null) setStart(Date.now())
    if (!picked) return setPicked(t)
    if (picked.key === t.key) return setPicked(null)
    if (isPair(picked, t)) {
      const g = new Set(gone).add(picked.key).add(t.key)
      setGone(g)
      setPicked(null)
      if (g.size === tiles.length) {
        const ms = Date.now() - (start ?? Date.now()) + penalty
        setResult(ms)
        onDone(ms)
      }
    } else {
      // A wrong pair costs a second, so guessing doesn't pay.
      setPenalty((p) => p + 1000)
      setMiss(t.key)
      setPicked(null)
      window.setTimeout(() => setMiss(null), 400)
    }
  }
  const elapsed = result ?? (start === null ? 0 : now - start + penalty)
  return (
    <div className="fc-study">
      <div className="row fc-tools">
        <span className="fc-timer">{formatTime(Math.max(0, elapsed))}</span>
        {best && <span className="fc-muted">{tx('Best: {t}', { t: formatTime(best) })}</span>}
        <span className="grow" />
        <button className="fc-btn small" onClick={restart}>{tx('New board')}</button>
      </div>
      {result !== null ? (
        <div className="fc-done">
          <p className="fc-big">⏱ {formatTime(result)}</p>
          <p>{best === null || result < best ? tx('New best time!') : tx('Your best is {t}.', { t: formatTime(best) })}</p>
          <button className="fc-btn primary" onClick={restart}>{tx('Play again')}</button>
        </div>
      ) : (
        <>
          <p className="fc-muted small">{tx('Tap a term, then its definition. Wrong pairs add a second.')}</p>
          <div className="fc-match">
            {tiles.map((t) => (
              <button key={t.key} className={`${t.side} ${picked?.key === t.key ? 'picked' : ''} ${gone.has(t.key) ? 'gone' : ''} ${miss === t.key ? 'miss' : ''}`}
                disabled={gone.has(t.key)} onClick={() => tap(t)}>{t.text}</button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Test

function TestMode({ cards, title, onDone }: { cards: Card[]; title: string; onDone: (score: number, right: boolean[], qs: TestQuestion[]) => void }) {
  const [count, setCount] = useState(Math.min(10, cards.length))
  const [qs, setQs] = useState<TestQuestion[] | null>(null)
  const [answers, setAnswers] = useState<TestAnswer[]>([])
  const [graded, setGraded] = useState<{ right: boolean[]; score: number } | null>(null)
  const set = (i: number, a: TestAnswer) => setAnswers((as) => as.map((x, j) => (j === i ? a : x)))

  if (!qs)
    return (
      <div className="fc-study">
        <h2>{tx('Practice test')}</h2>
        <p className="fc-muted">{tx('A mix of multiple choice, true or false, and typed answers. Your answers also count toward spaced review.')}</p>
        <label className="fc-check">
          {tx('Questions')}
          <input className="fc-input" type="number" min={1} max={cards.length} value={count} onChange={(e) => setCount(Math.max(1, Math.min(cards.length, Number(e.target.value) || 1)))} style={{ width: '5em' }} />
        </label>
        <button className="fc-btn primary" onClick={() => { const t = buildTest(cards, count, Math.random); setQs(t); setAnswers(t.map(() => null)); setGraded(null) }}>{tx('Start test')}</button>
      </div>
    )
  return (
    <div className="fc-study fc-test">
      <div className="fc-print-title"><h2>{title}</h2><p>{tx('Name')}: ____________________</p></div>
      <ol>
        {qs.map((q, i) => (
          <li key={i} className={graded ? (graded.right[i] ? 'right' : 'wrong') : ''}>
            <p className="fc-prompt small">{q.prompt}</p>
            {q.kind === 'choice' && (
              <div className="fc-choices compact">
                {q.choices.map((c, k) => (
                  <label key={k} className={graded && k === q.answer ? 'right' : ''}>
                    <input type="radio" name={`q${i}`} checked={answers[i] === k} disabled={Boolean(graded)} onChange={() => set(i, k)} /> {c}
                  </label>
                ))}
              </div>
            )}
            {q.kind === 'truefalse' && (
              <div className="row">
                <span><strong>{q.shown}</strong>?</span>
                {[true, false].map((v) => (
                  <label key={String(v)} className="fc-check">
                    <input type="radio" name={`q${i}`} checked={answers[i] === v} disabled={Boolean(graded)} onChange={() => set(i, v)} />
                    {v ? tx('True') : tx('False')}
                  </label>
                ))}
                {graded && !graded.right[i] && <span className="fc-muted">{tx('Answer: {a}', { a: q.card.term })}</span>}
              </div>
            )}
            {q.kind === 'typed' && (
              <div className="row">
                <input className="fc-input grow" value={(answers[i] as string) ?? ''} disabled={Boolean(graded)} onChange={(e) => set(i, e.target.value)} aria-label={tx('Answer to question {n}', { n: i + 1 })} />
                {graded && !graded.right[i] && <span className="fc-muted">{tx('Answer: {a}', { a: q.answer })}</span>}
              </div>
            )}
          </li>
        ))}
      </ol>
      {graded ? (
        <div className="fc-done">
          <p className="fc-big">{graded.score}%</p>
          <div className="row">
            <button className="fc-btn primary" onClick={() => setQs(null)}>{tx('New test')}</button>
            <button className="fc-btn" onClick={() => window.print()}>{tx('Print')}</button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button className="fc-btn primary" onClick={() => { const g = gradeTest(qs, answers); setGraded(g); onDone(g.score, g.right, qs) }}>{tx('Check my answers')}</button>
          <button className="fc-btn" onClick={() => window.print()}>{tx('Print a blank copy')}</button>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Review (spaced)

function ReviewMode({ due, onAnswer }: { due: Card[]; onAnswer: (c: Card, right: boolean) => void }) {
  const [queue] = useState(() => shuffle(due))
  const [i, setI] = useState(0)
  const [shown, setShown] = useState(false)
  const [right, setRight] = useState(0)
  if (queue.length === 0)
    return (
      <div className="fc-study fc-done">
        <p className="fc-big">✓</p>
        <h2>{tx('Nothing to review right now.')}</h2>
        <p className="fc-muted">{tx('Cards you study come back here when it is time to see them again: the next day, then after 3 days, a week, two weeks, a month.')}</p>
      </div>
    )
  if (i >= queue.length)
    return (
      <div className="fc-study fc-done">
        <p className="fc-big">🌱</p>
        <h2>{tx('Review done: {right} of {total} remembered.', { right, total: queue.length })}</h2>
        <p className="fc-muted">{tx('The ones you missed will come back soon.')}</p>
      </div>
    )
  const card = queue[i]
  const grade = (ok: boolean) => { onAnswer(card, ok); if (ok) setRight((n) => n + 1); setShown(false); setI((n) => n + 1) }
  return (
    <div className="fc-study">
      <p className="fc-muted small">{tx('{n} of {total}', { n: i + 1, total: queue.length })}</p>
      <div className="fc-q">
        <p className="fc-prompt">{card.definition}</p>
        {shown && <p className="fc-answer">{card.term}</p>}
      </div>
      {!shown ? (
        <button className="fc-btn primary" autoFocus onClick={() => setShown(true)}>{tx('Show answer')}</button>
      ) : (
        <div className="row">
          <button className="fc-btn good" onClick={() => grade(true)}>{tx('I knew it')}</button>
          <button className="fc-btn bad" onClick={() => grade(false)}>{tx('Not yet')}</button>
        </div>
      )}
    </div>
  )
}

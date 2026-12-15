import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { FORMAT_NAMES, importQuestions } from '../lib/quizImport'
import { AI_FORMAT_MAX, AI_FORMAT_MIN, formatWithAi, importFlashcards, importFromLink, linkSite, quizLinkError, SITE_NAMES, type LinkImport, type QuizSite } from '../lib/quizLink'
import type { SetQuestion } from '../lib/games'
import { tx, txn } from '../i18n'

/** What to do for a site whose sets Oasis can't read from a link. */
function pasteHelp(site: QuizSite | null): string | null {
  if (site === 'quizlet')
    return tx("Quizlet doesn't let other sites read its sets. In Quizlet, open the set, choose ⋯ (More) → Export, press Copy text, and paste it below. Each card becomes a multiple-choice question.")
  if (site === 'blooket')
    return tx("Blooket doesn't let other sites read its sets. Open the set in Blooket, select all the questions on the page (Ctrl+A or ⌘A), copy them, paste them below, then press Format with AI.")
  return null
}

/**
 * Set editor panel: bring questions in from another quiz site.
 *   1. A Kahoot or Wayground (Quizizz) link: Oasis reads the quiz and copies it question for question.
 *   2. Quizlet's Export text, or a Kahoot/Blooket/Gimkit spreadsheet (CSV file or pasted cells): read here.
 *   3. Anything else pasted (a Blooket page, a Word doc): the AI puts it in the right shape.
 */
export function ImportQuestions({ onAdd, onClose }: { onAdd: (qs: SetQuestion[], title: string) => void; onClose: () => void }) {
  const [link, setLink] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)
  const [pasteSite, setPasteSite] = useState<QuizSite | null>(null)
  const [fromServer, setFromServer] = useState<LinkImport | null>(null)
  const [text, setText] = useState('')
  const [fileError, setFileError] = useState<string | null>(null)
  const [aiOk, setAiOk] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)

  const typedSite = linkSite(link)
  const sheet = useMemo(() => (text.trim() ? importQuestions(text) : null), [text])
  const cards = useMemo(() => (text.trim() && sheet?.error ? importFlashcards(text) : null), [text, sheet])

  // What's ready to add: a link or AI result, else the pasted spreadsheet, else the pasted flashcards.
  const ready: (LinkImport & { label: string }) | null = fromServer
    ? {
        ...fromServer,
        label: fromServer.site
          ? txn(fromServer.questions.length, 'Found {n} question in "{title}" from {site}.', 'Found {n} questions in "{title}" from {site}.', { title: fromServer.title || tx('Untitled'), site: SITE_NAMES[fromServer.site] })
          : txn(fromServer.questions.length, 'The AI found {n} question. Check it against the original before saving.', 'The AI found {n} questions. Check them against the original before saving.'),
      }
    : sheet && !sheet.error
      ? {
          site: null,
          title: '',
          questions: sheet.questions,
          warnings: sheet.warnings,
          label: sheet.format && FORMAT_NAMES[sheet.format]
            ? txn(sheet.questions.length, 'Found {n} question in the {site} template.', 'Found {n} questions in the {site} template.', { site: FORMAT_NAMES[sheet.format] })
            : txn(sheet.questions.length, 'Found {n} question.', 'Found {n} questions.'),
        }
      : cards
        ? { site: 'quizlet', title: '', questions: cards.questions, warnings: cards.warnings, label: txn(cards.questions.length, 'Found {n} flashcard. It becomes a multiple-choice question.', 'Found {n} flashcards. Each becomes a multiple-choice question.') }
        : null

  const fetchLink = async (e: FormEvent) => {
    e.preventDefault()
    setLinkError(null)
    setFromServer(null)
    if (!link.trim()) return
    if (typedSite === 'quizlet' || typedSite === 'blooket') return setPasteSite(typedSite)
    setLinkBusy(true)
    const r = await importFromLink(link)
    setLinkBusy(false)
    if (r.ok) return setFromServer(r)
    if (r.error === 'paste_needed') return setPasteSite(r.site ?? typedSite)
    setLinkError(quizLinkError(r.error, r.site ?? typedSite))
  }

  const runAi = async () => {
    setAiError(null)
    setFromServer(null)
    setAiBusy(true)
    const r = await formatWithAi(text)
    setAiBusy(false)
    if (r.ok) setFromServer(r)
    else setAiError(quizLinkError(r.error))
  }

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    setFileError(null)
    if (!f) return
    if (/\.(xlsx|xls|ods|numbers)$/i.test(f.name))
      return setFileError(tx('That is a spreadsheet file. Save it as CSV first (File → Download → CSV in Google Sheets, or Save As → CSV in Excel), or select the cells and paste them below.'))
    if (f.size > 2_000_000) return setFileError(tx('That file is too big. Questions files are usually small: check it is the right one.'))
    setFromServer(null)
    setText(await f.text())
  }

  const help = pasteHelp(pasteSite)
  const n = ready?.questions.length ?? 0
  const textLen = text.trim().length
  const showAi = Boolean(text.trim()) && !ready && !aiBusy

  return (
    <section className="card stack" aria-labelledby="import-h">
      <div className="row">
        <h2 id="import-h" className="grow" style={{ margin: 0 }}>{tx('Import questions')}</h2>
        <button className="small" onClick={onClose}>{tx('Close')}</button>
      </div>

      <form className="stack-tight" onSubmit={fetchLink}>
        <label className="stack-tight">
          <span>{tx('Paste a link to your quiz')}</span>
          <span className="muted small">{tx('Kahoot and Wayground (Quizizz) quizzes are copied question for question. For Quizlet and Blooket, Oasis shows you how to paste the set.')}</span>
          <div className="row">
            <input className="text grow" type="url" inputMode="url" value={link} disabled={linkBusy}
              onChange={(e) => { setLink(e.target.value); setLinkError(null); setPasteSite(null) }}
              placeholder="https://create.kahoot.it/details/…" aria-describedby={linkError ? 'link-err' : undefined} />
            <button className="primary" type="submit" disabled={linkBusy || !link.trim()}>{linkBusy ? tx('Getting questions…') : tx('Get questions')}</button>
          </div>
        </label>
        {typedSite && !linkBusy && !linkError && !help && <span className="muted small">{SITE_NAMES[typedSite]}</span>}
        {linkError && <p id="link-err" className="error" role="alert">{linkError}</p>}
        {help && <p className="notice" role="status">{help}</p>}
      </form>

      <details open={Boolean(help) || Boolean(text)}>
        <summary>{tx('Or paste the questions, or choose a spreadsheet file')}</summary>
        <div className="stack-tight" style={{ marginTop: 8 }}>
          <p className="muted small">
            {tx("Paste Quizlet's Export text, cells copied from a Kahoot, Blooket or Gimkit spreadsheet template (include the header row), or any quiz copied from a page or document.")}
          </p>
          <label className="stack-tight">
            <span>{tx('CSV file')}</span>
            <input type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,.xlsx,.xls" onChange={pickFile} />
          </label>
          {fileError && <p className="error" role="alert">{fileError}</p>}
          <label className="stack-tight">
            <span>{tx('Paste here')}</span>
            <textarea className="text" rows={7} value={text} spellCheck={false} disabled={aiBusy}
              onChange={(e) => { setText(e.target.value); setFromServer(null); setAiError(null) }}
              placeholder={'Mitochondria\tPowerhouse of the cell\nNucleus\tHolds the DNA\nRibosome\tMakes proteins'} />
          </label>
          {showAi && (
            <div className="stack-tight">
              <p className="muted small">{tx("Oasis couldn't read this as a spreadsheet or Quizlet export. The AI can put it in the right shape: it copies your questions and answers, it doesn't write new ones.")}</p>
              <label className="row small">
                <input type="checkbox" checked={aiOk} onChange={(e) => setAiOk(e.target.checked)} />
                {tx("This quiz is OK to send to a free AI service: it has no student names or personal details, and I'm allowed to use it.")}
              </label>
              <div className="row">
                <button onClick={runAi} disabled={!aiOk || textLen < AI_FORMAT_MIN || textLen > AI_FORMAT_MAX}>{tx('Format with AI')}</button>
                <span className="muted small">{tx('Uses one of your daily AI drafts.')}</span>
              </div>
            </div>
          )}
          {aiBusy && <p className="muted" role="status">{tx('The AI is formatting your quiz…')}</p>}
          {aiError && <p className="error" role="alert">{aiError}</p>}
        </div>
      </details>

      {ready && (
        <div className="stack-tight" role="status">
          <p>
            <strong>{ready.label}</strong>{' '}
            <span className="muted">{tx('Images and other question types are not brought over.')}</span>
          </p>
          {ready.warnings.length > 0 && (
            <ul className="muted small">
              {ready.warnings.slice(0, 20).map((w, i) => (
                <li key={i}>{w}</li>
              ))}
              {ready.warnings.length > 20 && <li>{tx('…and {n} more.', { n: ready.warnings.length - 20 })}</li>}
            </ul>
          )}
          <div className="row">
            <button className="primary" onClick={() => { onAdd(ready.questions, ready.title); setText(''); setLink(''); setFromServer(null) }}>
              {txn(n, 'Add {n} question', 'Add {n} questions')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

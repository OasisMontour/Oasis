import { useMemo, useState, type ChangeEvent } from 'react'
import { FORMAT_NAMES, importQuestions } from '../lib/quizImport'
import type { SetQuestion } from '../lib/games'
import { tx, txn } from '../i18n'

/** Set editor panel: bring questions in from a Kahoot, Blooket or Gimkit spreadsheet (CSV file or pasted cells). */
export function ImportQuestions({ onAdd, onClose }: { onAdd: (qs: SetQuestion[]) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const [fileError, setFileError] = useState<string | null>(null)
  const result = useMemo(() => (text.trim() ? importQuestions(text) : null), [text])

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    setFileError(null)
    if (!f) return
    if (/\.(xlsx|xls|ods|numbers)$/i.test(f.name))
      return setFileError(tx('That is a spreadsheet file. Save it as CSV first (File → Download → CSV in Google Sheets, or Save As → CSV in Excel), or select the cells and paste them below.'))
    if (f.size > 2_000_000) return setFileError(tx('That file is too big. Questions files are usually small: check it is the right one.'))
    setText(await f.text())
  }

  const n = result?.questions.length ?? 0
  return (
    <section className="card stack" aria-labelledby="import-h">
      <div className="row">
        <h2 id="import-h" className="grow" style={{ margin: 0 }}>{tx('Import questions')}</h2>
        <button className="small" onClick={onClose}>{tx('Close')}</button>
      </div>
      <p className="muted small">
        {tx('Use the spreadsheet template from Kahoot, Blooket or Gimkit (or any sheet with a Question column, answer columns and a correct-answer column). Choose the file saved as CSV, or select the cells in Google Sheets or Excel, copy, and paste them here. Include the header row.')}
      </p>
      <label className="stack-tight">
        <span>{tx('CSV file')}</span>
        <input type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,.xlsx,.xls" onChange={pickFile} />
      </label>
      {fileError && <p className="error" role="alert">{fileError}</p>}
      <label className="stack-tight">
        <span>{tx('Or paste the cells')}</span>
        <textarea className="text" rows={6} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
          placeholder={'Question\tAnswer 1\tAnswer 2\tAnswer 3\tAnswer 4\tTime limit\tCorrect answer\nPowerhouse of the cell?\tNucleus\tMitochondria\t\t\t20\t2'} />
      </label>
      {result?.error && <p className="error" role="alert">{result.error}</p>}
      {result && !result.error && (
        <div className="stack-tight" role="status">
          <p>
            <strong>
              {result.format && FORMAT_NAMES[result.format]
                ? txn(n, 'Found {n} question in the {site} template.', 'Found {n} questions in the {site} template.', { site: FORMAT_NAMES[result.format] })
                : txn(n, 'Found {n} question.', 'Found {n} questions.')}
            </strong>{' '}
            <span className="muted">{tx('Images and other question types are not brought over.')}</span>
          </p>
          {result.warnings.length > 0 && (
            <ul className="muted small">
              {result.warnings.slice(0, 20).map((w, i) => (
                <li key={i}>{w}</li>
              ))}
              {result.warnings.length > 20 && <li>{tx('…and {n} more.', { n: result.warnings.length - 20 })}</li>}
            </ul>
          )}
          <div className="row">
            <button className="primary" onClick={() => { onAdd(result.questions); setText('') }}>
              {txn(n, 'Add {n} question', 'Add {n} questions')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

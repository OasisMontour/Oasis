import { useState } from 'react'
import type { DraftQuestion } from '../lib/bulkPaste'
import { AI_MATERIAL_MAX, AI_MATERIAL_MIN, aiDraftError, draftQuestionsWithAi, type AiDraftKind } from '../lib/aiDraft'
import { trimTranscript } from '../lib/youtubeHandoff'
import { tx, txn } from '../i18n'

/**
 * "Draft questions with AI" in the lesson builder. The teacher pastes material they're allowed to share (a
 * transcript, notes, a reading), and gets editable drafts with answer keys and pause points. Nothing is saved
 * until they press Save, and writing questions by hand keeps working whatever happens here.
 */
export function AiDraftPanel({
  durationS,
  open,
  initialMaterial,
  onDrafts,
}: {
  durationS: number | null
  open?: boolean
  /** Pre-fill, e.g. the transcript the Send to Oasis extension brought over. Read on first render only. */
  initialMaterial?: string
  onDrafts: (qs: DraftQuestion[]) => void
}) {
  const [material, setMaterial] = useState(initialMaterial ?? '')
  const [count, setCount] = useState(5)
  const [kinds, setKinds] = useState<Set<AiDraftKind>>(new Set(['mc', 'short']))
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  const len = material.trim().length
  const toggle = (k: AiDraftKind) =>
    setKinds((s) => {
      const n = new Set(s)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })

  const why =
    !durationS ? tx("Load the video first, so the questions fit its length.")
    : len < AI_MATERIAL_MIN ? tx("Paste at least {AI_MATERIAL_MIN} characters of material.", { AI_MATERIAL_MIN })
    : len > AI_MATERIAL_MAX ? tx("That's over {v0} characters. Trim it down.", { v0: AI_MATERIAL_MAX.toLocaleString() })
    : !kinds.size ? tx("Pick at least one question type.")
    : !ok ? tx("Tick the box to confirm this material is OK to send.")
    : null

  const run = async () => {
    if (why || !durationS || busy) return
    setBusy(true)
    setMsg({ kind: 'ok', text: tx("Drafting questions… this can take up to a minute.") })
    const r = await draftQuestionsWithAi({ material: material.trim(), durationS, count, kinds: [...kinds] })
    setBusy(false)
    if (!r.ok) return setMsg({ kind: 'error', text: aiDraftError(r.error) })
    onDrafts(r.questions)
    const n = r.questions.length
    setMsg({
      kind: 'ok',
      text:
        txn(n, 'Added {n} draft question. Check every question, answer and time before you save.', 'Added {n} draft questions. Check every question, answer and time before you save.') +
        (r.timed ? tx(" Pause points follow the timestamps in your material.") : tx(" Your material had no timestamps, so pause points are spread evenly: move them to the right spots.")) +
        ' ' + txn(r.left_today, '{n} AI draft left today.', '{n} AI drafts left today.'),
    })
  }

  return (
    <details className="card ai-draft" open={open || undefined}>
      <summary>
        {tx("Draft questions with AI ")}<span className="muted small">{tx("For a sub plan in minutes")}</span>
      </summary>
      <div className="stack small">
        <p className="muted">
          {tx("Paste the video's transcript (on YouTube: ⋯ under the video, then Show transcript, and copy it with the timestamps) or your own notes. Oasis drafts questions, answer keys and pause points. You edit them, then save.")}</p>
        <textarea
          aria-label={tx("Material for AI")}
          rows={8}
          maxLength={AI_MATERIAL_MAX + 500}
          value={material}
          onChange={(e) => setMaterial(e.target.value)}
          placeholder={tx("0:00 Today we look at how cells get energy…\n1:12 The mitochondria…")}
          disabled={busy}
        />
        <p className="muted">
          {len.toLocaleString()} / {AI_MATERIAL_MAX.toLocaleString()}{tx(" characters")}
          {len > AI_MATERIAL_MAX && (
            <>
              {' '}
              <button type="button" className="link" onClick={() => setMaterial(trimTranscript(material.trim(), AI_MATERIAL_MAX))} disabled={busy}>
                {tx('Keep the first {n}', { n: AI_MATERIAL_MAX.toLocaleString() })}
              </button>
            </>
          )}
        </p>
        <div className="row">
          <label>
            {tx("Questions")}{' '}
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={busy}>
              {[3, 5, 8, 10].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={kinds.has('mc')} onChange={() => toggle('mc')} disabled={busy} />{tx(" Multiple choice")}</label>
          <label className="check">
            <input type="checkbox" checked={kinds.has('multi')} onChange={() => toggle('multi')} disabled={busy} />{tx(" Multi-select")}</label>
          <label className="check">
            <input type="checkbox" checked={kinds.has('short')} onChange={() => toggle('short')} disabled={busy} />{tx(" Short answer")}</label>
        </div>
        <label className="check">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} disabled={busy} />
          {tx("This material is OK to send to a free AI service: it has no student names or personal details, and I'm allowed to share it.")}</label>
        <p className="muted">
          {tx("It goes to Cloudflare, Groq or Cerebras, which don't train on it or keep it. Emails and phone numbers are removed before sending.")}</p>
        <div className="row">
          <button className="primary" onClick={() => void run()} disabled={!!why || busy}>
            {busy ? 'Drafting…' : tx("Draft questions")}
          </button>
          {why && !busy && <span className="muted">{why}</span>}
        </div>
        {msg && (
          <p className={msg.kind} role={msg.kind === 'error' ? 'alert' : 'status'}>
            {msg.text}
          </p>
        )}
      </div>
    </details>
  )
}

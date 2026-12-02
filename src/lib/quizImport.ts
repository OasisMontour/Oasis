// Brings questions in from the spreadsheet templates other quiz sites use, so teachers can reuse what they
// already made. Works on a CSV/TSV file, or cells copied from Google Sheets or Excel (which paste as TSV).
//
//   Kahoot:  Question | Answer 1..4 | Time limit (sec) | Correct answer(s)  (numbers, e.g. "2" or "1,3")
//   Blooket: Question # | Question Text | Answer 1..4 | Time Limit (sec) | Correct Answer(s)
//   Gimkit:  Question | Correct Answer | Incorrect Answer 1..3            (answers as text)
//   Other:   a "question" column, answer/choice/option columns (or A-F), and a correct-answer column
//
// Oasis games have one right answer and 2-6 choices; anything else is fixed up with a warning.
import { MAX_CHOICES, TIME_LIMITS, type SetQuestion } from './games'
import { tx } from '../i18n'

export type ImportFormat = 'kahoot' | 'blooket' | 'gimkit' | 'generic'
export type ImportResult = { format: ImportFormat | null; questions: SetQuestion[]; warnings: string[]; error: string | null }

/** CSV or TSV to rows of cells. Handles quoted cells with commas, tabs, doubled quotes and line breaks. */
export function parseDelimited(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const firstLines = src.split('\n').filter((l) => l.trim()).slice(0, 15).join('\n')
  const delim = (firstLines.match(/\t/g)?.length ?? 0) >= (firstLines.match(/,/g)?.length ?? 0) / 2 && firstLines.includes('\t') ? '\t' : firstLines.includes(';') && !firstLines.includes(',') ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === delim) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ''))
}

const norm = (h: string) => h.toLowerCase().replace(/\s+/g, ' ').trim()

type Columns = { question: number; answers: number[]; correct: number; incorrect: number[]; time: number; correctIsText: boolean }

/** Finds the header row (within the first 12 rows) and what each column holds. */
function findColumns(rows: string[][]): { header: number; cols: Columns; format: ImportFormat } | null {
  for (let h = 0; h < Math.min(rows.length, 12); h++) {
    const hs = rows[h].map(norm)
    const question = hs.findIndex((x) => /^question text\b/.test(x)) >= 0
      ? hs.findIndex((x) => /^question text\b/.test(x))
      : hs.findIndex((x) => /^(question|questions|prompt|term)\b/.test(x) && !/#|number|type|no\.?$/.test(x))
    if (question < 0) continue
    const incorrect = hs.map((x, i) => (/^(incorrect|wrong) answer/.test(x) ? i : -1)).filter((i) => i >= 0)
    const answers = hs.map((x, i) => (i !== question && /^(answer|choice|option) ?\(?[1-9a-f]\b/.test(x) ? i : -1)).filter((i) => i >= 0)
    const letters = hs.map((x, i) => (/^[a-f]\)?$/.test(x) ? i : -1)).filter((i) => i >= 0)
    const correct = hs.findIndex((x) => /^(correct|right) (answer|option|choice)|^answer\(?s?\)?$|^correct$|^key$/.test(x))
    const time = hs.findIndex((x) => /^time/.test(x))
    const format: ImportFormat = incorrect.length ? 'gimkit'
      : hs.some((x) => /^question #/.test(x)) ? 'blooket'
      : hs[question].startsWith('question - max') || hs.some((x) => /^answer 1 - max/.test(x)) ? 'kahoot'
      : 'generic'
    const choiceCols = answers.length ? answers : letters
    if (format === 'gimkit') {
      if (correct < 0) continue
      return { header: h, format, cols: { question, answers: [], correct, incorrect, time, correctIsText: true } }
    }
    if (choiceCols.length < 2 || correct < 0) continue
    return { header: h, format, cols: { question, answers: choiceCols, correct, incorrect: [], time, correctIsText: false } }
  }
  return null
}

/** "2", "1,3", "B", "Answer 2", or the answer's own text -> choice indexes (0-based). */
function correctIndexes(value: string, choices: string[]): number[] {
  const v = value.trim()
  if (!v) return []
  const byText = choices.findIndex((c) => c.toLowerCase() === v.toLowerCase())
  if (byText >= 0 && !/^\d+$/.test(v)) return [byText]
  const parts = v.split(/[,;/&+]|\band\b|\s+/i).map((p) => p.replace(/^(answer|choice|option)\s*/i, '').replace(/[().]/g, '').trim()).filter(Boolean)
  const out: number[] = []
  for (const p of parts) {
    if (/^\d+$/.test(p)) out.push(Number(p) - 1)
    else if (/^[a-f]$/i.test(p)) out.push(p.toLowerCase().charCodeAt(0) - 97)
  }
  const valid = [...new Set(out)].filter((i) => i >= 0 && i < choices.length && choices[i])
  // A number that isn't an answer position may be the answer itself ("4" for "2 + 2").
  return valid.length || byText < 0 ? valid : [byText]
}

/** The allowed Oasis time limit closest to what the other site used. */
export function nearestTimeLimit(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 20
  return TIME_LIMITS.reduce((best, t) => (Math.abs(t - seconds) < Math.abs(best - seconds) ? t : best), TIME_LIMITS[0])
}

/** Puts the right answer at a spot that depends on the question, so it isn't always first (Gimkit lists it first). */
function placeCorrect(prompt: string, correct: string, wrong: string[]): { choices: string[]; correct_index: number } {
  let h = 0
  for (const ch of prompt) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const at = h % (wrong.length + 1)
  const choices = [...wrong]
  choices.splice(at, 0, correct)
  return { choices, correct_index: at }
}

export const FORMAT_NAMES: Record<ImportFormat, string> = { kahoot: 'Kahoot', blooket: 'Blooket', gimkit: 'Gimkit', generic: '' }

export function importQuestions(text: string): ImportResult {
  const rows = parseDelimited(text)
  if (!rows.length) return { format: null, questions: [], warnings: [], error: tx('There is nothing to import. Choose a file or paste the cells.') }
  const found = findColumns(rows)
  if (!found)
    return {
      format: null,
      questions: [],
      warnings: [],
      error: tx('Oasis couldn\'t find the columns. Include the header row (the one with "Question", the answers and the correct answer), or use the Kahoot, Blooket or Gimkit spreadsheet template.'),
    }
  const { header, cols, format } = found
  const questions: SetQuestion[] = []
  const warnings: string[] = []
  for (let r = header + 1; r < rows.length; r++) {
    const row = rows[r]
    const line = r + 1
    const prompt = (row[cols.question] ?? '').slice(0, 500)
    if (!prompt) continue
    let q: SetQuestion
    if (cols.correctIsText) {
      const correct = (row[cols.correct] ?? '').slice(0, 200)
      const wrong = cols.incorrect.map((i) => (row[i] ?? '').slice(0, 200)).filter(Boolean).slice(0, MAX_CHOICES - 1)
      if (!correct || !wrong.length) {
        warnings.push(tx('Row {line}: skipped, it needs a correct answer and at least one wrong answer.', { line }))
        continue
      }
      q = { prompt, ...placeCorrect(prompt, correct, wrong), time_limit_s: 20 }
    } else {
      const all = cols.answers.map((i) => (row[i] ?? '').slice(0, 200))
      const choices = all.filter(Boolean)
      if (choices.length < 2) {
        warnings.push(tx('Row {line}: skipped, it has fewer than 2 answers (Oasis games are multiple choice).', { line }))
        continue
      }
      if (choices.length > MAX_CHOICES) warnings.push(tx('Row {line}: kept the first {n} answers.', { line, n: MAX_CHOICES }))
      // Correct answers are numbered by column, so map them past any empty answer columns.
      const idx = correctIndexes(row[cols.correct] ?? '', all)
        .map((i) => choices.indexOf(all[i]))
        .filter((i) => i >= 0 && i < MAX_CHOICES)
      if (idx.length > 1) warnings.push(tx('Row {line}: had more than one right answer. Oasis games use one, so it kept the first. Check it.', { line }))
      if (!idx.length) warnings.push(tx('Row {line}: no right answer was marked. Pick one before saving.', { line }))
      const t = cols.time >= 0 ? Number((row[cols.time] ?? '').replace(/[^\d.]/g, '')) : NaN
      q = { prompt, choices: choices.slice(0, MAX_CHOICES), correct_index: idx.length ? idx[0] : null, time_limit_s: nearestTimeLimit(t) }
      if (Number.isFinite(t) && t > 0 && q.time_limit_s !== Math.round(t)) warnings.push(tx('Row {line}: time limit changed from {from} s to {to} s.', { line, from: t, to: q.time_limit_s }))
    }
    if (questions.length >= 100) {
      warnings.push(tx('Only the first 100 questions were imported.'))
      break
    }
    questions.push(q)
  }
  if (!questions.length) return { format, questions, warnings, error: tx('No questions found under the header row.') }
  return { format, questions, warnings, error: null }
}

import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))
import { importQuestions, nearestTimeLimit, parseDelimited } from './quizImport'

describe('parseDelimited', () => {
  it('reads CSV with quotes, commas and line breaks in cells', () => {
    expect(parseDelimited('a,"b, c","say ""hi""\nthere"\n\n1,2,3')).toEqual([['a', 'b, c', 'say "hi"\nthere'], ['1', '2', '3']])
  })
  it('reads cells pasted from a spreadsheet (tabs)', () => {
    expect(parseDelimited('Question\tAnswer 1\r\nWhat?\tThis, that\r\n')).toEqual([['Question', 'Answer 1'], ['What?', 'This, that']])
  })
})

describe('Kahoot spreadsheet template', () => {
  const csv = [
    'Quiz template,,,,,,,',
    'Add questions, at least two answer alternatives, time limit and choose correct answers (at least one).,,,,,,,',
    ',Question - max 120 characters,Answer 1 - max 75 characters,Answer 2 - max 75 characters,Answer 3 - max 75 characters,Answer 4 - max 75 characters,"Time limit (sec) – 5, 10, 20, 30, 60, 90, 120, or 240 secs",Correct answer(s) - choose at least one',
    '1,Powerhouse of the cell?,Nucleus,Mitochondria,Ribosome,,20,2',
    '2,Which are planets?,Mars,Moon,Venus,Sun,240,"1,3"',
    '3,True or false: water boils at 100 °C at sea level,True,False,,,10,1',
  ].join('\n')
  const r = importQuestions(csv)
  it('finds the header under the title rows and reads every question', () => {
    expect(r.error).toBeNull()
    expect(r.format).toBe('kahoot')
    expect(r.questions).toHaveLength(3)
    expect(r.questions[0]).toEqual({ prompt: 'Powerhouse of the cell?', choices: ['Nucleus', 'Mitochondria', 'Ribosome'], correct_index: 1, time_limit_s: 20 })
    expect(r.questions[2].choices).toEqual(['True', 'False'])
  })
  it('keeps one right answer and fits time limits, with warnings', () => {
    expect(r.questions[1].correct_index).toBe(0)
    expect(r.questions[1].time_limit_s).toBe(120)
    expect(r.warnings.join(' ')).toMatch(/Row 5: had more than one right answer/)
    expect(r.warnings.join(' ')).toMatch(/Row 5: time limit changed from 240 s to 120 s/)
  })
})

describe('Blooket CSV template', () => {
  const csv = [
    '"Blooket\nImport Template",,,,,,,,,,,,,,,,,,,,,,,,,',
    'Question #,Question Text,Answer 1,Answer 2,"Answer 3\n(Optional)","Answer 4\n(Optional)","Time Limit (sec)\n(Max: 300 seconds)","Correct Answer(s)\n(Only include Answer #)"',
    '1,What is 7 × 8?,54,56,58,,30,2',
    '2,Capital of France?,Paris,Rome,,,300,1',
  ].join('\n')
  it('uses "Question Text", not the question number', () => {
    const r = importQuestions(csv)
    expect(r.format).toBe('blooket')
    expect(r.questions.map((q) => q.prompt)).toEqual(['What is 7 × 8?', 'Capital of France?'])
    expect(r.questions[0]).toMatchObject({ choices: ['54', '56', '58'], correct_index: 1, time_limit_s: 30 })
    expect(r.questions[1]).toMatchObject({ choices: ['Paris', 'Rome'], correct_index: 0, time_limit_s: 120 })
  })
})

describe('Gimkit spreadsheet template', () => {
  const tsv = [
    'Gimkit Spreadsheet Import Template\t\t\t\t',
    'Question\tCorrect Answer\tIncorrect Answer 1\tIncorrect Answer 2 (Optional)\tIncorrect Answer 3 (Optional)',
    'Largest ocean?\tPacific\tAtlantic\tIndian\tArctic',
    'Opposite of hot?\tCold\tWarm\t\t',
    'Missing wrong answers\tYes\t\t\t',
  ].join('\n')
  const r = importQuestions(tsv)
  it('puts the right answer among the wrong ones and remembers where', () => {
    expect(r.format).toBe('gimkit')
    expect(r.questions).toHaveLength(2)
    for (const q of r.questions) expect(q.choices[q.correct_index!]).toBe(q.prompt === 'Largest ocean?' ? 'Pacific' : 'Cold')
    expect(r.questions[0].choices.sort()).toEqual(['Arctic', 'Atlantic', 'Indian', 'Pacific'])
  })
  it('skips a row with no wrong answers', () => {
    expect(r.warnings.join(' ')).toMatch(/Row 5: skipped/)
  })
})

describe('other spreadsheets', () => {
  it('reads A-D columns with a letter answer', () => {
    const r = importQuestions('Question,A,B,C,D,Answer\nBest color?,Red,Blue,Green,,B\nNo key here,x,y,,,')
    expect(r.format).toBe('generic')
    expect(r.questions[0]).toMatchObject({ choices: ['Red', 'Blue', 'Green'], correct_index: 1 })
    expect(r.questions[1].correct_index).toBeNull()
    expect(r.warnings.join(' ')).toMatch(/Row 3: no right answer was marked/)
  })
  it('accepts the answer written out', () => {
    const r = importQuestions('Question,Option 1,Option 2,Correct answer\n2+2?,3,4,4')
    expect(r.questions[0].correct_index).toBe(1)
  })
  it('maps answer numbers past empty answer columns', () => {
    const r = importQuestions('Question,Answer 1,Answer 2,Answer 3,Correct answer\nQ?,Yes,,No,3')
    expect(r.questions[0]).toMatchObject({ choices: ['Yes', 'No'], correct_index: 1 })
  })
  it('explains when it cannot find the columns', () => {
    expect(importQuestions('just some text\nmore text').error).toMatch(/couldn't find the columns/)
    expect(importQuestions('  ').error).toMatch(/nothing to import/)
  })
  it('rounds time limits to the ones Oasis offers', () => {
    expect(nearestTimeLimit(25)).toBe(20)
    expect(nearestTimeLimit(240)).toBe(120)
    expect(nearestTimeLimit(NaN)).toBe(20)
  })
})

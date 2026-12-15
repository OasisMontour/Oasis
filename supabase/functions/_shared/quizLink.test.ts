import { describe, expect, it, vi } from 'vitest'
import { apiUrl, convertKahoot, convertWayground, handleQuizLink, nearestTimeLimit, parseFormatted, parseQuizLink, plainText, type Deps } from './quizLink.ts'
import type { Provider } from './aiGrader.ts'

const KID = '0b5a8d2e-1f3c-4d6e-9a7b-8c9d0e1f2a3b'
const WID = '5d691f2f18f4a0001c4899d6'

const kahoot = {
  kahoot: {
    title: 'Cells &amp; energy',
    questions: [
      { type: 'quiz', question: 'Powerhouse of the <b>cell</b>?', time: 20000, choices: [{ answer: 'Nucleus', correct: false }, { answer: 'Mitochondria', correct: true }, { answer: 'Wall', correct: false }, { answer: 'Vacuole', correct: false }] },
      { type: 'quiz', question: 'Plants make oxygen.', time: 10000, choices: [{ answer: 'True', correct: true }, { answer: 'False', correct: false }] },
      { type: 'content', title: 'Break time' },
      { type: 'multiple_select_quiz', question: 'Which are organelles?', time: 60000, choices: [{ answer: 'Ribosome', correct: true }, { answer: 'Sugar', correct: false }, { answer: 'Nucleus', correct: true }] },
      { type: 'open_ended', question: 'Type the word', time: 30000, choices: [{ answer: 'ATP', correct: true }] },
      { type: 'quiz', question: 'Pick the picture', time: 20000, choices: [{ image: { id: 'x' }, correct: true }, { answer: 'B', correct: false }] },
      { type: 'quiz', question: '', time: 20000, choices: [{ answer: 'A', correct: true }, { answer: 'B', correct: false }] },
      { type: 'quiz', question: 'Not timed like Oasis', time: 240000, choices: [{ answer: 'A', correct: false }, { answer: 'B', correct: false }] },
    ],
  },
}

const wq = (type: string, text: string, options: string[], answer: unknown, time = 30000) => ({
  type,
  time,
  structure: { query: { text }, options: options.map((t) => ({ text: t, type: 'text' })), answer },
})
const wayground = {
  success: true,
  data: {
    quiz: {
      info: {
        name: 'Complex Numbers',
        questions: [
          wq('MCQ', 'Simplify:&nbsp;<br>(7 + 2i)(9 - 6i)', ['75-24i', '63 - 24i', '51 - 24i', '58 + 60i'], 0, 300000),
          wq('MCQ', 'What does i<sup>2</sup> = ?', ['-1', '√-1', '1', '-√1'], 0),
          wq('MSQ', 'Pick the reals', ['2', 'i', '-3'], [0, 2]),
          wq('BLANK', 'Fill in', [], 0),
          wq('MCQ', 'Seven options', ['a', 'b', 'c', 'd', 'e', 'f', 'g'], 6),
          wq('MCQ', 'Out of range key', ['a', 'b'], 5),
        ],
      },
    },
  },
}

describe('parseQuizLink', () => {
  it('finds Kahoot quiz ids in the links teachers copy', () => {
    for (const u of [
      `https://create.kahoot.it/details/cells-and-energy/${KID}`,
      `https://create.kahoot.it/share/cells/${KID}`,
      `https://play.kahoot.it/v2/?quizId=${KID}`,
      `create.kahoot.it/details/${KID.toUpperCase()}`,
    ])
      expect(parseQuizLink(u)).toEqual({ site: 'kahoot', id: KID })
  })
  it('finds Wayground and old Quizizz quiz ids', () => {
    for (const u of [
      `https://wayground.com/admin/quiz/${WID}/complex-numbers`,
      `https://quizizz.com/admin/quiz/${WID}`,
      `https://wayground.com/join/quiz/${WID}/start`,
      `https://wayground.com/print/quiz/${WID}`,
      `https://wayground.com/embed/quiz/${WID}`,
      `https://www.wayground.com/quiz/${WID}?x=1`,
    ])
      expect(parseQuizLink(u)).toEqual({ site: 'wayground', id: WID })
  })
  it('recognizes Quizlet and Blooket links', () => {
    expect(parseQuizLink('https://quizlet.com/123456789/cells-flash-cards/')).toEqual({ site: 'quizlet', id: '123456789' })
    expect(parseQuizLink('https://quizlet.com/gb/123456789/cells')).toEqual({ site: 'quizlet', id: '123456789' })
    expect(parseQuizLink(`https://dashboard.blooket.com/set/${WID}`)).toEqual({ site: 'blooket', id: WID })
  })
  it('rejects other sites, look-alikes and non-web links', () => {
    expect(parseQuizLink('https://example.com/kahoot.it/' + KID)).toBeNull()
    expect(parseQuizLink(`https://kahoot.it.evil.example/${KID}`)).toBeNull()
    expect(parseQuizLink(`https://notwayground.com/quiz/${WID}`)).toBeNull()
    expect(parseQuizLink('javascript:alert(1)')).toBeNull()
    expect(parseQuizLink('not a link')).toBeNull()
  })
  it('only ever builds fixed API URLs', () => {
    expect(apiUrl('kahoot', KID)).toBe(`https://create.kahoot.it/rest/kahoots/${KID}/card/?includeKahoot=true`)
    expect(apiUrl('wayground', WID)).toBe(`https://wayground.com/_api/main/quiz/${WID}`)
  })
})

describe('plainText', () => {
  it('strips tags and decodes entities, keeping simple powers readable', () => {
    expect(plainText('What does i<sup>2</sup> = ?')).toBe('What does i² = ?')
    expect(plainText('H<sub>2</sub>O &amp; CO<sub>2</sub>')).toBe('H₂O & CO₂')
    expect(plainText('<span style="color:red"></span><b>Bold</b>&nbsp;<br>next &#8730;2 &#x3c0;')).toBe('Bold next √2 π')
    expect(plainText('<script>alert(1)</script>ok')).toBe('alert(1)ok')
    expect(plainText(42)).toBe('')
  })
  it('rounds time limits to the nearest Oasis one', () => {
    expect(nearestTimeLimit(20)).toBe(20)
    expect(nearestTimeLimit(240)).toBe(120)
    expect(nearestTimeLimit(0)).toBe(20)
    expect(nearestTimeLimit(NaN)).toBe(20)
  })
})

describe('convertKahoot', () => {
  const r = convertKahoot(kahoot)!
  it('copies quiz and true/false questions one for one', () => {
    expect(r.title).toBe('Cells & energy')
    expect(r.questions[0]).toEqual({ prompt: 'Powerhouse of the cell?', choices: ['Nucleus', 'Mitochondria', 'Wall', 'Vacuole'], correct_index: 1, time_limit_s: 20 })
    expect(r.questions[1]).toEqual({ prompt: 'Plants make oxygen.', choices: ['True', 'False'], correct_index: 0, time_limit_s: 10 })
  })
  it('keeps the first right answer of a multi-select and says so', () => {
    expect(r.questions[2]).toMatchObject({ prompt: 'Which are organelles?', correct_index: 0, time_limit_s: 60 })
    expect(r.warnings).toContainEqual({ code: 'many_right', n: 4 })
  })
  it('skips what a game question cannot hold, with a reason', () => {
    expect(r.warnings).toContainEqual({ code: 'skipped_type', n: 3, kind: 'slide' })
    expect(r.warnings).toContainEqual({ code: 'skipped_type', n: 5, kind: 'typed' })
    expect(r.warnings).toContainEqual({ code: 'picture_answer', n: 6 })
    expect(r.warnings).toContainEqual({ code: 'too_few_choices', n: 6 })
    expect(r.warnings).toContainEqual({ code: 'no_text', n: 7 })
  })
  it('leaves the answer empty when none was marked', () => {
    expect(r.questions[3]).toEqual({ prompt: 'Not timed like Oasis', choices: ['A', 'B'], correct_index: null, time_limit_s: 120 })
    expect(r.warnings).toContainEqual({ code: 'no_right', n: 8 })
    expect(r.questions).toHaveLength(4)
  })
  it('returns null for something that is not a kahoot', () => {
    expect(convertKahoot({ error: 'NOT_FOUND' })).toBeNull()
    expect(convertKahoot(null)).toBeNull()
  })
})

describe('convertWayground', () => {
  const r = convertWayground(wayground)!
  it('copies MCQ questions with clean text', () => {
    expect(r.title).toBe('Complex Numbers')
    expect(r.questions[0]).toEqual({ prompt: 'Simplify: (7 + 2i)(9 - 6i)', choices: ['75-24i', '63 - 24i', '51 - 24i', '58 + 60i'], correct_index: 0, time_limit_s: 120 })
    expect(r.questions[1].prompt).toBe('What does i² = ?')
  })
  it('handles multi-select, other types, too many choices and bad keys', () => {
    expect(r.questions[2]).toMatchObject({ choices: ['2', 'i', '-3'], correct_index: 0 })
    expect(r.warnings).toContainEqual({ code: 'many_right', n: 3 })
    expect(r.warnings).toContainEqual({ code: 'skipped_type', n: 4, kind: 'typed' })
    // 7 choices, right one last: keeps it plus the first 5 wrong ones.
    expect(r.questions[3]).toEqual({ prompt: 'Seven options', choices: ['a', 'b', 'c', 'd', 'e', 'g'], correct_index: 5, time_limit_s: 30 })
    expect(r.warnings).toContainEqual({ code: 'kept_choices', n: 5 })
    expect(r.questions[4].correct_index).toBeNull()
  })
  it('caps a set at 100 questions', () => {
    const big = { data: { quiz: { info: { name: 'Big', questions: Array.from({ length: 130 }, (_, i) => wq('MCQ', `Q${i}`, ['a', 'b'], 0)) } } } }
    const out = convertWayground(big)!
    expect(out.questions).toHaveLength(100)
    expect(out.warnings).toContainEqual({ code: 'truncated', n: 100 })
  })
})

describe('parseFormatted (AI output)', () => {
  it('keeps valid questions and drops broken ones', () => {
    const reply = '```json\n' + JSON.stringify({
      title: 'Blooket set',
      questions: [
        { question: 'Capital of France?', choices: ['Paris', 'Rome', 'Oslo'], answer: 0, seconds: 30 },
        { question: 'No key', choices: ['a', 'b'], answer: null, seconds: null },
        { question: 'Bad key', choices: ['a', 'b'], answer: 9 },
        { question: 'One choice', choices: ['a'], answer: 0 },
        { question: '<img src=x onerror=alert(1)>Sneaky', choices: ['<b>x</b>', 'y'], answer: 1 },
      ],
    }) + '\n```'
    const r = parseFormatted(reply)!
    expect(r.title).toBe('Blooket set')
    expect(r.questions).toEqual([
      { prompt: 'Capital of France?', choices: ['Paris', 'Rome', 'Oslo'], correct_index: 0, time_limit_s: 30 },
      { prompt: 'No key', choices: ['a', 'b'], correct_index: null, time_limit_s: 20 },
      { prompt: 'Bad key', choices: ['a', 'b'], correct_index: null, time_limit_s: 20 },
      { prompt: 'Sneaky', choices: ['x', 'y'], correct_index: 1, time_limit_s: 20 },
    ])
  })
  it('rejects replies that are not the JSON shape', () => {
    expect(parseFormatted('sorry, I cannot')).toBeNull()
    expect(parseFormatted('{"questions": "no"}')).toBeNull()
    expect(parseFormatted(7)).toBeNull()
  })
})

// ---------------------------------------------------------------- handler

const prov = (name: string): Provider => ({ name, url: `https://${name}.test/v1/chat/completions`, key: 'k', model: 'm', dailyCap: 100 })
const post = (body: unknown, auth = 'Bearer t') =>
  new Request('https://fn.test/quiz-link', { method: 'POST', headers: auth ? { Authorization: auth } : {}, body: JSON.stringify(body) })

function deps(over: Partial<Deps> = {}): Deps & { fetch: ReturnType<typeof vi.fn> } {
  return {
    fetch: vi.fn(),
    providers: [prov('groq')],
    getCaller: async () => ({ id: 'teacher-1', isTeacher: true }),
    claim: async () => ({ ok: true, left_today: 4 }),
    refund: vi.fn(async () => undefined),
    providerTake: async () => true,
    providerFail: vi.fn(async () => undefined),
    nonce: () => 'abc123',
    ...over,
  } as Deps & { fetch: ReturnType<typeof vi.fn> }
}

describe('handleQuizLink', () => {
  it('is for signed-in teachers only', async () => {
    expect((await handleQuizLink(post({ url: 'x' }, ''), deps())).status).toBe(401)
    expect((await handleQuizLink(post({ url: 'x' }), deps({ getCaller: async () => null }))).status).toBe(401)
    expect((await handleQuizLink(post({ url: 'x' }), deps({ getCaller: async () => ({ id: 's', isTeacher: false }) }))).status).toBe(403)
  })

  it('imports a Kahoot from its fixed API URL', async () => {
    const d = deps()
    d.fetch.mockResolvedValue(new Response(JSON.stringify(kahoot)))
    const body = await (await handleQuizLink(post({ url: `https://create.kahoot.it/details/x/${KID}` }), d)).json()
    expect(d.fetch).toHaveBeenCalledTimes(1)
    expect(d.fetch.mock.calls[0][0]).toBe(apiUrl('kahoot', KID))
    expect(d.fetch.mock.calls[0][1]).toMatchObject({ redirect: 'error' })
    expect(body).toMatchObject({ ok: true, site: 'kahoot', title: 'Cells & energy' })
    expect(body.questions).toHaveLength(4)
  })

  it('imports a Wayground quiz', async () => {
    const d = deps()
    d.fetch.mockResolvedValue(new Response(JSON.stringify(wayground)))
    const body = await (await handleQuizLink(post({ url: `https://wayground.com/admin/quiz/${WID}` }), d)).json()
    expect(d.fetch.mock.calls[0][0]).toBe(apiUrl('wayground', WID))
    expect(body).toMatchObject({ ok: true, site: 'wayground', title: 'Complex Numbers' })
  })

  it('explains links it cannot read', async () => {
    const d = deps()
    const res = async (url: string) => (await handleQuizLink(post({ url }), d)).json()
    expect(await res('https://example.com/quiz')).toEqual({ ok: false, error: 'bad_link' })
    expect(await res('https://quizlet.com/123456/cells')).toEqual({ ok: false, error: 'paste_needed', site: 'quizlet' })
    expect(await res(`https://dashboard.blooket.com/set/${WID}`)).toEqual({ ok: false, error: 'paste_needed', site: 'blooket' })
    expect(await res('https://kahoot.it/')).toEqual({ ok: false, error: 'no_quiz_id', site: 'kahoot' })
    expect(d.fetch).not.toHaveBeenCalled()
  })

  it('reports private quizzes, outages and changed formats', async () => {
    const run = async (r: Response | Error) => {
      const d = deps()
      if (r instanceof Error) d.fetch.mockRejectedValue(r)
      else d.fetch.mockResolvedValue(r)
      return (await handleQuizLink(post({ url: `https://create.kahoot.it/details/${KID}` }), d)).json()
    }
    expect((await run(new Response('', { status: 404 }))).error).toBe('not_public')
    expect((await run(new Response('', { status: 500 }))).error).toBe('site_unreachable')
    expect((await run(new Error('timeout'))).error).toBe('site_unreachable')
    expect((await run(new Response('<html>'))).error).toBe('site_changed')
    expect((await run(new Response(JSON.stringify({ kahoot: { title: 't', questions: [{ type: 'content' }] } })))).error).toBe('no_questions')
  })

  it('formats pasted text with AI only when the teacher says it may be shared', async () => {
    const d = deps()
    expect((await handleQuizLink(post({ text: 'x'.repeat(50) }), d)).status).toBe(400)
    expect((await (await handleQuizLink(post({ text: 'short', authorized: true }), d)).json()).error).toBe('too_short')
    expect((await (await handleQuizLink(post({ text: 'x'.repeat(13000), authorized: true }), d)).json()).error).toBe('too_long')
  })

  it('sends redacted text to the AI and returns the parsed quiz', async () => {
    const d = deps()
    const reply = { questions: [{ question: 'Capital of France?', choices: ['Paris', 'Rome'], answer: 0 }] }
    d.fetch.mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] })))
    const text = 'Capital of France? Paris (correct) / Rome. Made by jo@school.org'
    const body = await (await handleQuizLink(post({ text, authorized: true }), d)).json()
    expect(body).toMatchObject({ ok: true, questions: [{ prompt: 'Capital of France?', correct_index: 0 }], left_today: 4 })
    const sent = JSON.parse(d.fetch.mock.calls[0][1].body).messages[1].content as string
    expect(sent).toContain('<quiz_abc123>')
    expect(sent).not.toContain('jo@school.org')
  })

  it('refunds the AI run when nothing usable comes back', async () => {
    const d = deps()
    d.fetch.mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'nope' } }] })))
    const body = await (await handleQuizLink(post({ text: 'x'.repeat(50), authorized: true }), d)).json()
    expect(body).toEqual({ ok: false, error: 'unavailable' })
    expect(d.refund).toHaveBeenCalledWith('teacher-1')
  })

  it('passes quota refusals through', async () => {
    const d = deps({ claim: async () => ({ ok: false, reason: 'teacher_cap' }) })
    expect(await (await handleQuizLink(post({ text: 'x'.repeat(50), authorized: true }), d)).json()).toEqual({ ok: false, error: 'teacher_cap' })
    expect(d.fetch).not.toHaveBeenCalled()
  })
})

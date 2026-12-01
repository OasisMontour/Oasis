import ts from 'typescript'
import { afterEach, describe, expect, it } from 'vitest'
import { detectLang, setLang, tx, txc, txn, type Dict } from './index'
import { es } from './es'
import { ru } from './ru'

const SOURCES = import.meta.glob<string>('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })

// Every tx('…') / txn(n, one, other) / txc(context, '…') key used in src.
function usedKeys(): Map<string, 'tx' | 'txn'> {
  const keys = new Map<string, 'tx' | 'txn'>()
  const lit = (x?: ts.Expression) => (x && (ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x)) ? x.text : null)
  const scan = (file: string, text: string) => {
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
        const [a, b, c] = n.arguments
        const name = n.expression.text
        if (name === 'tx' && lit(a) !== null) keys.set(lit(a)!.trim(), 'tx')
        if (name === 'txc' && lit(a) !== null && lit(b) !== null) keys.set(`${lit(a)}|${lit(b)}`, 'tx')
        if (name === 'txn' && lit(c) !== null) keys.set(lit(c)!.trim(), 'txn')
      }
      ts.forEachChild(n, visit)
    }
    visit(sf)
  }
  for (const [file, text] of Object.entries(SOURCES)) if (!/\.test\.|\/i18n\//.test(file)) scan(file, text)
  return keys
}

const placeholders = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort()
const forms = (e: Dict[string]) => (typeof e === 'string' ? [e] : Object.values(e))

describe.each([['es', es], ['ru', ru]] as const)('%s dictionary', (_, dict) => {
  const used = usedKeys()
  it('translates every piece of text in the app', () => {
    expect(used.size).toBeGreaterThan(500) // the scan really read the source
    expect([...used.keys()].filter((k) => !(k in dict))).toEqual([])
  })
  it('keeps every placeholder', () => {
    const bad = Object.entries(dict).flatMap(([k, v]) =>
      forms(v)
        .filter((f) => {
          const want = placeholders(k)
          const got = placeholders(f)
          // Plural forms may drop {n} ("Один вопрос") but must not invent or lose anything else.
          return typeof v === 'string' ? got.join() !== want.join() : got.some((p) => p !== '{n}' && !want.includes(p))
        })
        .map((f) => `${k} -> ${f}`),
    )
    expect(bad).toEqual([])
  })
  it('has plural forms for every txn key', () => {
    expect([...used].filter(([k, kind]) => kind === 'txn' && typeof dict[k] !== 'object').map(([k]) => k)).toEqual([])
  })
  it('has no leftover entries (server error messages, which start lowercase, are allowed)', () => {
    expect(Object.keys(dict).filter((k) => !used.has(k) && !/^[a-z]/.test(k))).toEqual([])
  })
})

describe('language detection', () => {
  it('picks the first language Oasis has', () => {
    expect(detectLang(['es-MX', 'en-US'])).toBe('es')
    expect(detectLang(['fr-FR', 'ru-RU', 'en'])).toBe('ru')
    expect(detectLang(['en-GB', 'es'])).toBe('en')
    expect(detectLang(['de', 'fr'])).toBe('en')
    expect(detectLang([])).toBe('en')
  })
})

describe('tx / txn / txc', () => {
  afterEach(() => setLang('en'))
  it('English is the text as written', () => {
    expect(tx('Save')).toBe('Save')
    expect(tx('Due {date}', { date: 'Mon' })).toBe('Due Mon')
    expect(txn(1, '{n} question', '{n} questions')).toBe('1 question')
    expect(txn(3, '{n} question', '{n} questions')).toBe('3 questions')
  })
  it('Spanish', () => {
    setLang('es')
    expect(tx('Save')).toBe('Guardar')
    expect(tx(' Save ')).toBe(' Guardar ') // spaces next to other JSX are kept
    expect(txn(1, '{n} question', '{n} questions')).toBe('1 pregunta')
    expect(txn(5, '{n} question', '{n} questions')).toBe('5 preguntas')
    expect(txc('bug status', 'Open')).toBe('Abierto')
    expect(tx('Open')).toBe('Abrir')
    expect(tx('Some text nobody translated')).toBe('Some text nobody translated')
  })
  it('Russian plurals', () => {
    setLang('ru')
    expect(txn(1, '{n} question', '{n} questions')).toBe('1 вопрос')
    expect(txn(3, '{n} question', '{n} questions')).toBe('3 вопроса')
    expect(txn(5, '{n} question', '{n} questions')).toBe('5 вопросов')
    expect(txn(21, '{n} question', '{n} questions')).toBe('21 вопрос')
  })
})

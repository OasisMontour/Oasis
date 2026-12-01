// Spanish and Russian versions of the site. The language follows the device (navigator.languages, first
// supported one wins) unless the person picked one in Settings. English source text is the key, so code
// stays readable and anything without a translation shows in English.
//
//   tx('Save')                                  -> 'Guardar'
//   tx('Due {day} {time}', { day, time })       -> 'Vence {day} {time}' with the values filled in
//   txn(n, '{n} question', '{n} questions')     -> the right plural form for the language
//
// Changing the language reloads the page, so strings built at module load are fine.
import { es } from './es'
import { ru } from './ru'

export type Lang = 'en' | 'es' | 'ru'
export type LangPref = 'auto' | Lang

export const LANGS: readonly (readonly [LangPref, string])[] = [
  ['auto', 'Match my device'],
  ['en', 'English'],
  ['es', 'Español'],
  ['ru', 'Русский'],
]

/** A translation: plain text, or plural forms keyed by Intl.PluralRules category. */
export type Entry = string | Partial<Record<Intl.LDMLPluralRule, string>>
export type Dict = Record<string, Entry>

const DICTS: Record<Lang, Dict> = { en: {}, es, ru }
const KEY = 'oasis:lang'

/** First of the device's languages that Oasis has. */
export function detectLang(langs: readonly string[] = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : []): Lang {
  for (const l of langs) {
    const base = (l ?? '').toLowerCase().split(/[-_]/)[0]
    if (base === 'en' || base === 'es' || base === 'ru') return base
  }
  return 'en'
}

export function readLangPref(store: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): LangPref {
  try {
    const v = store?.getItem(KEY)
    return v === 'en' || v === 'es' || v === 'ru' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

export function resolveLang(pref: LangPref = readLangPref()): Lang {
  return pref === 'auto' ? detectLang() : pref
}

let current: Lang = resolveLang()

export const lang = () => current
/** BCP 47 tag for dates and numbers. */
export const locale = () => current

/** For tests. */
export function setLang(l: Lang) {
  current = l
}

/** Saves the choice and reloads, so every screen (and text built at load) switches together. */
export function saveLangPref(p: LangPref) {
  try {
    if (p === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, p)
  } catch {
    // Storage blocked: the device language still applies.
  }
  window.location.reload()
}

/** Sets <html lang> so screen readers, spell check and hyphenation use the right language. */
export function applyLang(el: HTMLElement = document.documentElement) {
  el.lang = current
}

const fill = (s: string, vars?: Record<string, string | number>) =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s

function lookup(key: string): Entry | undefined {
  return current === 'en' ? undefined : DICTS[current][key]
}

/** Translate. Leading/trailing spaces are kept as written (JSX text next to other elements needs them). */
export function tx(en: string, vars?: Record<string, string | number>): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(en)!
  const hit = lookup(m[2])
  const out = typeof hit === 'string' ? hit : typeof hit === 'object' ? (hit.other ?? m[2]) : m[2]
  return m[1] + fill(out, vars) + m[3]
}

/** Translate a word that means different things in different places ("Open" the verb vs. a bug that's open).
 *  The dictionary key is "context|English"; without one it shows the English. */
export function txc(context: string, en: string): string {
  const hit = lookup(`${context}|${en}`)
  return typeof hit === 'string' ? hit : en
}

/** Translate with plural forms. {n} is filled in, plus any other vars. */
export function txn(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  const v = { n, ...vars }
  const hit = lookup(other)
  if (typeof hit === 'object') {
    const cat = new Intl.PluralRules(current).select(n)
    return fill(hit[cat] ?? hit.other ?? other, v)
  }
  if (typeof hit === 'string') return fill(hit, v)
  return fill(n === 1 ? one : other, v)
}

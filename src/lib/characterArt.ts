// "Choose your character" art: 50 animal icons and a build-a-person kit, drawn as SVG strings from numbers.
// The database stores only those numbers (supabase/migrations/20261205000000_characters.sql checks them against
// PART_COUNTS), so nothing a student types ends up inside the drawing. Original art made for Oasis.
import { tx } from '../i18n'

const INK = '#2b2340'
const S = `stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`
const LINE = `fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`
const sym = (s: string) => s + `<g transform="matrix(-1 0 0 1 100 0)">${s}</g>`
const sym2 = (s: string) => s + `<g transform="matrix(-1 0 0 1 200 0)">${s}</g>`
let uidN = 0
const uid = () => 'chr' + ++uidN

export function shade(hex: string, p: number): string {
  const n = parseInt(hex.slice(1), 16)
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255
  const t = p < 0 ? 0 : 255, a = Math.abs(p)
  r = Math.round((t - r) * a + r); g = Math.round((t - g) * a + g); b = Math.round((t - b) * a + b)
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
}
function starPts(cx: number, cy: number, R: number, r: number): string {
  const p: string[] = []
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? r : R
    p.push((cx + rad * Math.cos(ang)).toFixed(1) + ',' + (cy + rad * Math.sin(ang)).toFixed(1))
  }
  return p.join(' ')
}
const heartD = (cx: number, cy: number, s: number) =>
  `M${cx} ${cy + 10 * s} C${cx - 16 * s} ${cy - 2 * s} ${cx - 10 * s} ${cy - 14 * s} ${cx} ${cy - 6 * s} C${cx + 10 * s} ${cy - 14 * s} ${cx + 16 * s} ${cy - 2 * s} ${cx} ${cy + 10 * s}Z`
const ring = (cx: number, cy: number, rad: number, from: number, to: number, step: number, draw: (x: string, y: string) => string) => {
  let s = ''
  for (let d = from; d <= to; d += step) {
    const t = (d * Math.PI) / 180
    s += draw((cx + rad * Math.cos(t)).toFixed(1), (cy + rad * Math.sin(t)).toFixed(1))
  }
  return s
}

// ---------------------------------------------------------------- animals

/** One animal: colours and which ears, eyes, muzzle and extras to draw. */
type Animal = {
  n: string; g: AnimalGroup; c: string; bg: string
  b?: string; e?: string; ec?: string; ei?: string; eye?: string; m?: string; mc?: string; nc?: string
  x?: string[]; k?: string; hk?: string; ak?: string; h?: 'wide'
}
export type AnimalGroup = 'pets' | 'farm' | 'forest' | 'wild' | 'water' | 'sky' | 'fantasy'

function ears(a: Animal): string {
  const c = a.ec || a.c, i = a.ei || a.b || c
  switch (a.e) {
    case 'round': return sym(`<circle cx="28" cy="33" r="11" fill="${c}" ${S}/><circle cx="28" cy="33" r="5.5" fill="${i}"/>`)
    case 'small': return sym(`<circle cx="30" cy="32" r="7.5" fill="${c}" ${S}/><circle cx="30" cy="32" r="3.5" fill="${i}"/>`)
    case 'fluffy': return sym(`<circle cx="24" cy="38" r="15" fill="${c}" ${S}/><circle cx="25" cy="39" r="8" fill="${i}"/>`)
    case 'mouse': return sym(`<circle cx="25" cy="32" r="14" fill="${c}" ${S}/><circle cx="25" cy="32" r="8" fill="${i}"/>`)
    case 'pointy': return sym(`<path d="M24 46 L25 15 L46 30Z" fill="${c}" ${S}/><path d="M28 39 L28.5 22 L40 31Z" fill="${i}"/>`)
    case 'horse': return sym(`<path d="M30 36 L29 11 L44 28Z" fill="${c}" ${S}/><path d="M32 31 L31.5 18 L39 28Z" fill="${i}"/>`)
    case 'tufts': return sym(`<path d="M27 42 L20 15 L43 30Z" fill="${c}" ${S}/>`)
    case 'long': return sym(`<ellipse cx="38" cy="20" rx="7.5" ry="19" transform="rotate(-12 38 20)" fill="${c}" ${S}/><ellipse cx="38" cy="22" rx="3.5" ry="13" transform="rotate(-12 38 22)" fill="${i}"/>`)
    case 'big': return sym(`<ellipse cx="19" cy="54" rx="17" ry="22" fill="${c}" ${S}/><ellipse cx="20" cy="55" rx="10" ry="14" fill="${i}"/>`)
    case 'side': return sym(`<ellipse cx="20" cy="45" rx="11" ry="6" transform="rotate(-25 20 45)" fill="${c}" ${S}/><ellipse cx="21" cy="45" rx="6" ry="3" transform="rotate(-25 21 45)" fill="${i}"/>`)
    case 'sideRound': return sym(`<circle cx="21" cy="56" r="10" fill="${c}" ${S}/><circle cx="21" cy="56" r="5" fill="${i}"/>`)
    case 'bumps': return sym(`<circle cx="35" cy="35" r="11" fill="${c}" ${S}/>`)
    default: return ''
  }
}
function eyes(a: Animal): string {
  switch (a.eye) {
    case 'big': return sym(`<circle cx="39" cy="51" r="8.5" fill="#fff" ${S}/><circle cx="40" cy="52" r="4.3" fill="${INK}"/><circle cx="41.5" cy="50.5" r="1.5" fill="#fff"/>`)
    case 'light': return sym(`<circle cx="39.5" cy="52" r="3.6" fill="#fff"/><circle cx="40" cy="52.5" r="2" fill="${INK}"/>`)
    case 'top': return sym(`<circle cx="35" cy="34" r="6.5" fill="#fff" ${S}/><circle cx="36" cy="35" r="3.4" fill="${INK}"/><circle cx="37" cy="34" r="1.1" fill="#fff"/>`)
    case 'stalk': return sym(`<path d="M40 34 L36 17" stroke="${INK}" stroke-width="3"/><circle cx="36" cy="15" r="7" fill="#fff" ${S}/><circle cx="37" cy="16" r="3.4" fill="${INK}"/>`)
    default: return sym(`<circle cx="39.5" cy="52" r="4.3" fill="${INK}"/><circle cx="41" cy="50.5" r="1.5" fill="#fff"/>`)
  }
}
function muzzle(a: Animal): string {
  const b = a.b || a.c, nc = a.nc || INK, mc = a.mc || b
  switch (a.m) {
    case 'nose': return `<ellipse cx="50" cy="65" rx="12" ry="8.5" fill="${b}"/><path d="M46 60.5 Q50 58.5 54 60.5 Q53 64.5 50 65 Q47 64.5 46 60.5Z" fill="${nc}"/><path d="M50 65 V67.5 M44.5 67.5 Q47.5 71 50 67.5 Q52.5 71 55.5 67.5" ${LINE}/>`
    case 'small': return `<path d="M47 60 Q50 58.5 53 60 Q52 63 50 63.5 Q48 63 47 60Z" fill="${nc}"/><path d="M50 63.5 V66 M45.5 66 Q48 69 50 66 Q52 69 54.5 66" ${LINE}/>`
    case 'snout': return `<ellipse cx="50" cy="68" rx="15" ry="11" fill="${b}" ${S}/><ellipse cx="44.5" cy="66" rx="2" ry="2.8" fill="${INK}"/><ellipse cx="55.5" cy="66" rx="2" ry="2.8" fill="${INK}"/><path d="M45 73 Q50 76 55 73" ${LINE}/>`
    case 'pig': return `<ellipse cx="50" cy="65" rx="11" ry="8" fill="${mc}" ${S}/><ellipse cx="46" cy="65" rx="2" ry="3" fill="${INK}"/><ellipse cx="54" cy="65" rx="2" ry="3" fill="${INK}"/><path d="M46 76 Q50 79 54 76" ${LINE}/>`
    case 'beak': return `<path d="M43 59 Q50 56 57 59 L50 70Z" fill="${mc}" ${S}/>`
    case 'bill': return `<path d="M37 62 Q50 55 63 62 Q63 70 50 70 Q37 70 37 62Z" fill="${mc}" ${S}/><path d="M40 64.5 Q50 67.5 60 64.5" ${LINE} stroke-width="1.6"/>`
    case 'hook': return `<path d="M42 57 Q50 53 58 57 Q60 68 49 74 Q53 66 42 57Z" fill="${mc}" ${S}/>`
    case 'trunk': return `<path d="M44 60 Q42 80 50 88 Q56 92 59 86 Q53 82 53 76 Q54 68 56 60Z" fill="${a.c}" ${S}/><path d="M46.5 75 h6 M48 81 h6" stroke="${INK}" stroke-width="1.5" opacity=".35" stroke-linecap="round"/>`
    case 'grin': return `<path d="M32 65 Q50 80 68 65" ${LINE} stroke-width="2.5"/><circle cx="46" cy="58" r="1.3" fill="${INK}"/><circle cx="54" cy="58" r="1.3" fill="${INK}"/>`
    case 'wide': return `<ellipse cx="50" cy="68" rx="21" ry="13" fill="${mc}" ${S}/><ellipse cx="42" cy="63" rx="2.2" ry="3" fill="${INK}"/><ellipse cx="58" cy="63" rx="2.2" ry="3" fill="${INK}"/><path d="M40 72 Q50 77 60 72" ${LINE}/>`
    case 'croc': return `<ellipse cx="50" cy="69" rx="22" ry="12" fill="${mc}" ${S}/><circle cx="44" cy="62" r="1.6" fill="${INK}"/><circle cx="56" cy="62" r="1.6" fill="${INK}"/><path d="M32 71 Q50 77 68 71" ${LINE}/><path d="M37 72.3 l2 3.6 l2 -3.2 M47 74 l2 3.8 l2 -3.8 M57 73.6 l2 3.6 l2 -3.4" fill="#fff" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`
    case 'koala': return `<ellipse cx="50" cy="61" rx="7" ry="9" fill="${INK}"/><ellipse cx="48" cy="57" rx="2" ry="2.5" fill="#fff" opacity=".45"/><path d="M45 73 Q50 76 55 73" ${LINE}/>`
    case 'jaws': return `<path d="M36 66 Q50 80 64 66Z" fill="#7a2c3d" ${S} stroke-width="2"/><path d="M38.5 67 l2.3 3.2 l2.3 -3 l2.3 3.4 l2.3 -3.3 l2.3 3.5 l2.3 -3.5 l2.3 3.4 l2.3 -3.3 l2.3 3.2 l2.3 -3Z" fill="#fff"/>`
    default: return `<path d="M44 65 Q50 71 56 65" ${LINE} stroke-width="2.3"/>`
  }
}
type Layer = 'back' | 'mid' | 'top'
const EX: Record<string, [Layer, (a: Animal) => string]> = {
  mane: ['back', (a) => ring(50, 56, 33, 0, 359, 360 / 14, (x, y) => `<circle cx="${x}" cy="${y}" r="11" fill="${a.k}" ${S}/>`) + `<circle cx="50" cy="56" r="34" fill="${a.k}"/>`],
  stripes: ['mid', (a) => `<path d="M50 27 L46.5 36 L50 34 L53.5 36Z" fill="${a.k}"/>` + sym(`<path d="M21.5 50 L31 53 L22 56Z" fill="${a.k}"/><path d="M22.5 60 L30 62 L23.5 65Z" fill="${a.k}"/><path d="M36 29.5 L39 37 L41.5 28.5Z" fill="${a.k}"/>`)],
  spots: ['mid', (a) => [[34, 38, 3.6], [63, 35, 2.6], [70, 46, 3.2], [27, 48, 2.4], [71, 68, 2.8], [29, 70, 2.4], [55, 30, 2]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${a.k}"/>`).join('')],
  fawnspots: ['mid', () => [[44, 34, 2], [52, 30, 1.6], [58, 36, 2], [48, 40, 1.4]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity=".9"/>`).join('')],
  tears: ['mid', (a) => sym(`<path d="M37.5 57 Q37 64 42 69" fill="none" stroke="${a.k}" stroke-width="2.2" stroke-linecap="round"/>`)],
  patches: ['mid', (a) => sym(`<ellipse cx="39" cy="52" rx="7.5" ry="9.5" transform="rotate(25 39 52)" fill="${a.k}"/>`)],
  mask: ['mid', (a) => `<path d="M23 52 Q26 42 38 46 Q50 50 62 46 Q74 42 77 52 Q74 60 62 57 Q50 54 38 57 Q26 60 23 52Z" fill="${a.k}"/>`],
  horns: ['back', (a) => sym(`<path d="M35 33 Q24 24 27 10 Q33 22 43 29Z" fill="${a.hk || '#f3e3c3'}" ${S}/>`)],
  antlers: ['back', (a) => { const d = 'M38 31 Q32 18 24 9 M30 20 Q24 20 19 16 M34 25 Q36 17 34 11'; return sym(`<path d="${d}" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${a.ak}" stroke-width="3.6" stroke-linecap="round"/>`) }],
  paddles: ['back', (a) => sym(`<path d="M36 33 Q20 34 12 22 Q11 14 15 12 Q17 18 20 14 Q22 20 25 13 Q28 20 31 15 Q34 24 40 29Z" fill="${a.ak}" ${S}/>`)],
  ossicones: ['back', (a) => sym(`<path d="M41 32 L37 16" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M41 32 L37 16" stroke="${a.c}" stroke-width="3.6" stroke-linecap="round"/><circle cx="37" cy="14" r="4.5" fill="${a.k}" ${S}/>`)],
  uhorn: ['back', () => `<path d="M45 32 L50 3 L55 32Z" fill="#ffd86b" ${S}/><path d="M47 22 L53 19 M46.5 27 L54 24 M48 15 L52 13" stroke="#e0a02a" stroke-width="1.6" stroke-linecap="round"/>`],
  rainbowmane: ['back', () => ([[31, 31, '#ff7aa8'], [24, 41, '#ffb84d'], [20, 53, '#ffe066'], [21, 65, '#7bd88f'], [26, 76, '#6ec6ff']] as const).map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="9" fill="${c}" ${S}/>`).join('')],
  forelock: ['mid', (a) => `<path d="M41 29 Q50 22 59 29 Q57 39 50 42 Q45 36 41 29Z" fill="${a.k}"/>`],
  tuft: ['back', (a) => `<path d="M48 29 Q42 16 49 10 Q50 20 52 29Z" fill="${a.k}" ${S}/><path d="M51 29 Q56 15 64 16 Q57 22 55 30Z" fill="${a.k}" ${S}/>`],
  spikes: ['back', (a) => {
    let s = ''
    for (let d = 190; d <= 350; d += 16) {
      const t = (d * Math.PI) / 180, t1 = ((d - 9) * Math.PI) / 180, t2 = ((d + 9) * Math.PI) / 180
      s += `<path d="M${(50 + 26 * Math.cos(t1)).toFixed(1)} ${(56 + 26 * Math.sin(t1)).toFixed(1)} L${(50 + 42 * Math.cos(t)).toFixed(1)} ${(56 + 42 * Math.sin(t)).toFixed(1)} L${(50 + 26 * Math.cos(t2)).toFixed(1)} ${(56 + 26 * Math.sin(t2)).toFixed(1)}Z" fill="${a.k}" ${S}/>`
    }
    return s
  }],
  wool: ['back', (a) => ring(50, 56, 29, 160, 380, 22, (x, y) => `<circle cx="${x}" cy="${y}" r="11" fill="${a.k}" ${S}/>`) + `<circle cx="50" cy="56" r="30" fill="${a.k}"/>`],
  woolTop: ['mid', (a) => `<circle cx="41" cy="32" r="7" fill="${a.k}" ${S}/><circle cx="59" cy="32" r="7" fill="${a.k}" ${S}/><circle cx="50" cy="29" r="8" fill="${a.k}" ${S}/>`],
  whiskers: ['top', () => sym(`<path d="M33 64 L19 61 M33 68 L20 70" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`)],
  tongue: ['top', () => `<path d="M47 69.5 Q47 77 50 77 Q53 77 53 69.5Z" fill="#ff7b93" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`],
  teeth: ['top', () => `<rect x="47" y="68.5" width="6" height="5" rx="1" fill="#fff" stroke="${INK}" stroke-width="1.5"/><path d="M50 68.5V73.5" stroke="${INK}" stroke-width="1"/>`],
  beard: ['top', (a) => `<path d="M44 81 Q50 98 56 81Z" fill="${a.k}" ${S}/>`],
  cheeks: ['mid', (a) => sym(`<circle cx="32" cy="66" r="9" fill="${a.k}"/>`)],
  skstripe: ['mid', () => `<path d="M43.5 28 Q50 52 56.5 28 Q50 26 43.5 28Z" fill="#fff"/>`],
  monkeyface: ['mid', (a) => `<path d="M50 46 Q40 36 31 44 Q24 54 32 66 Q38 80 50 80 Q62 80 68 66 Q76 54 69 44 Q60 36 50 46Z" fill="${a.b}"/>`],
  dspikes: ['back', (a) => `<path d="M40 30 L44 17 L49 28 L54 16 L59 30Z" fill="${a.k}" ${S}/>`],
  gills: ['back', (a) => { const d = 'M26 46 Q16 38 8 36 M24 54 Q14 52 6 54 M25 62 Q16 66 9 72'; return sym(`<path d="${d}" fill="none" stroke="${INK}" stroke-width="7.5" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${a.k}" stroke-width="4.2" stroke-linecap="round"/>`) }],
  penguinface: ['mid', () => `<path d="M50 42 Q40 34 32 42 Q24 52 30 68 Q38 82 50 82 Q62 82 70 68 Q76 52 68 42 Q60 34 50 42Z" fill="#fff"/>`],
  shell: ['back', (a) => `<ellipse cx="50" cy="80" rx="44" ry="17" fill="${a.k}" ${S}/><path d="M12 78 Q20 70 28 80 M72 80 Q80 70 88 78" fill="none" stroke="${shade(a.k!, -0.3)}" stroke-width="2.2" stroke-linecap="round"/>`],
  ftongue: ['top', () => `<path d="M50 68 V78 M50 78 L46.5 82 M50 78 L53.5 82" stroke="#e5484d" stroke-width="2" fill="none" stroke-linecap="round"/>`],
  fin: ['back', (a) => `<path d="M42 30 Q52 6 64 9 Q58 20 61 32Z" fill="${a.c}" ${S}/>`],
  belly: ['mid', () => `<path d="M23 63 Q50 73 77 63 Q74 82 50 84.5 Q26 82 23 63Z" fill="#fff"/>`],
  throat: ['mid', (a) => `<path d="M30 72 Q50 81 70 72 M35 78 Q50 84 65 78" fill="none" stroke="${shade(a.c, -0.25)}" stroke-width="2" stroke-linecap="round"/>`],
  spout: ['back', () => `<path d="M50 28 V15" stroke="#6ec6ff" stroke-width="3.5" stroke-linecap="round"/><circle cx="43" cy="12" r="3.6" fill="#6ec6ff"/><circle cx="57" cy="12" r="3.6" fill="#6ec6ff"/><circle cx="50" cy="7" r="3.6" fill="#6ec6ff"/>`],
  tentacles: ['back', (a) => [24, 37, 50, 63, 76].map((x) => `<path d="M${x - 6} 72 Q${x - 8} 90 ${x} 94 Q${x + 5} 95 ${x + 3} 89 Q${x} 85 ${x + 6} 72Z" fill="${a.c}" ${S}/>`).join('')],
  claws: ['back', (a) => sym(`<path d="M27 70 Q14 74 9 62 Q6 50 14 46 L17 56 L21 49 Q28 58 27 70Z" fill="${a.c}" ${S}/>`)],
  antennae: ['back', () => sym(`<path d="M42 30 Q37 16 30 13" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/><circle cx="30" cy="13" r="4" fill="${INK}"/>`)],
  wings: ['back', () => sym(`<ellipse cx="22" cy="38" rx="15" ry="9" transform="rotate(-35 22 38)" fill="#fff" fill-opacity=".9" ${S}/>`)],
  bands: ['mid', () => `<path d="M23.6 44 Q50 34 76.4 44 L78.6 51 Q50 41 21.4 51Z" fill="${INK}"/><path d="M27 37 Q50 28 73 37 L74.6 39.5 Q50 31 25.4 39.5Z" fill="${INK}"/>`],
  ladyhead: ['mid', () => `<path d="M22.8 46 A29 29 0 0 1 77.2 46 Q50 37 22.8 46Z" fill="${INK}"/>`],
  ladyspots: ['mid', () => [[30, 62, 4.5], [70, 62, 4.5], [38, 77, 3.5], [62, 77, 3.5]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/>`).join('')],
  rhorn: ['top', () => `<path d="M44.5 60 Q47 41 57 37 Q54 49 55.5 60Z" fill="#f3e6cf" ${S}/>`],
}

export const ANIMAL_GROUPS: readonly (readonly [AnimalGroup, string])[] = [
  ['pets', tx('Pets')], ['farm', tx('Farm')], ['forest', tx('Forest')], ['wild', tx('Wild')],
  ['water', tx('Water')], ['sky', tx('Sky & Bugs')], ['fantasy', tx('Fantasy')],
]

/** The 50 animals. Their position is what the database stores, so only ever add to the end. */
export const ANIMALS: readonly Animal[] = [
  { n: tx('Cat'), g: 'pets', c: '#f4a259', b: '#fff1e0', e: 'pointy', ei: '#f7b6c2', m: 'nose', nc: '#e8607f', x: ['whiskers'], bg: '#ffe3c2' },
  { n: tx('Dog'), g: 'pets', c: '#d9a066', b: '#fbe9d2', e: 'floppy', ec: '#8a5a34', m: 'nose', x: ['tongue'], bg: '#dfeaff' },
  { n: tx('Bunny'), g: 'pets', c: '#f3eef6', b: '#ffffff', e: 'long', ei: '#f7b6c2', m: 'nose', nc: '#e8607f', x: ['teeth', 'whiskers'], bg: '#d6f1e2' },
  { n: tx('Hamster'), g: 'pets', c: '#f1c48c', b: '#fff7ec', e: 'small', ei: '#f4a3b5', m: 'nose', nc: '#e8607f', x: ['cheeks', 'whiskers'], k: '#fff7ec', bg: '#fff0d6' },
  { n: tx('Mouse'), g: 'pets', c: '#bcbccb', b: '#ebebf3', e: 'mouse', ei: '#f7b6c2', m: 'nose', nc: '#e8607f', x: ['whiskers'], bg: '#e4e4f6' },
  { n: tx('Hedgehog'), g: 'pets', c: '#ebcda6', b: '#f8e6cf', e: 'small', ei: '#c99a6a', m: 'nose', x: ['spikes'], k: '#6e4a35', bg: '#f3ead9' },
  { n: tx('Cow'), g: 'farm', c: '#ffffff', b: '#f6b3c3', e: 'side', ei: '#f6b3c3', m: 'snout', x: ['horns', 'spots'], k: '#2b2340', bg: '#dcf0d6' },
  { n: tx('Pig'), g: 'farm', c: '#f7a8bd', b: '#f7a8bd', e: 'pointy', ei: '#e57d9b', m: 'pig', mc: '#f28aa8', bg: '#ffe2ea' },
  { n: tx('Sheep'), g: 'farm', c: '#f0d8c2', b: '#f0d8c2', e: 'side', ei: '#e6b8a2', m: 'small', nc: '#7a5a4a', x: ['wool', 'woolTop'], k: '#fbf8f1', bg: '#d9e8fa' },
  { n: tx('Goat'), g: 'farm', c: '#ece4d6', b: '#ece4d6', e: 'side', ei: '#d4c3a8', m: 'snout', x: ['horns', 'beard'], hk: '#9c9488', k: '#c9bda8', bg: '#eef3d6' },
  { n: tx('Horse'), g: 'farm', c: '#a8683e', b: '#d9a77e', e: 'horse', ei: '#6e3e22', m: 'snout', x: ['forelock'], k: '#4a2a17', bg: '#f0e1d2' },
  { n: tx('Chick'), g: 'farm', c: '#ffd84d', e: 'none', m: 'beak', mc: '#f39a2b', x: ['tuft'], k: '#ffc21a', bg: '#fff4c2' },
  { n: tx('Duck'), g: 'farm', c: '#ffffff', e: 'none', m: 'bill', mc: '#f7a23a', x: ['tuft'], k: '#ffffff', bg: '#cdeafa' },
  { n: tx('Bear'), g: 'forest', c: '#8b5e3c', b: '#e2c09a', e: 'round', ei: '#e2c09a', m: 'nose', bg: '#f1e4d2' },
  { n: tx('Fox'), g: 'forest', c: '#ee7b30', b: '#ffffff', e: 'pointy', ei: '#3a2a2a', m: 'nose', bg: '#fde0cb' },
  { n: tx('Wolf'), g: 'forest', c: '#8d97a8', b: '#e9edf2', e: 'pointy', ei: '#5c6577', m: 'nose', bg: '#dbe3f0' },
  { n: tx('Deer'), g: 'forest', c: '#b97a4b', b: '#f3dcc3', e: 'pointy', ei: '#f3dcc3', m: 'nose', x: ['antlers', 'fawnspots'], ak: '#7a4f2e', bg: '#e3eed6' },
  { n: tx('Moose'), g: 'forest', c: '#6e4a33', b: '#9a6e50', e: 'side', ei: '#9a6e50', eye: 'big', m: 'snout', x: ['paddles'], ak: '#d8bc8f', bg: '#dfe8d4' },
  { n: tx('Raccoon'), g: 'forest', c: '#9a9ea8', b: '#ffffff', e: 'pointy', ei: '#4b4f5a', eye: 'light', m: 'nose', x: ['mask'], k: '#2b2340', bg: '#e4e6ee' },
  { n: tx('Skunk'), g: 'forest', c: '#3a3646', b: '#3a3646', e: 'small', ei: '#5b5768', eye: 'big', m: 'small', nc: '#f08aa8', x: ['skstripe'], bg: '#ece2f7' },
  { n: tx('Squirrel'), g: 'forest', c: '#c86e38', b: '#f6d9b8', e: 'pointy', ei: '#f6d9b8', m: 'nose', x: ['cheeks', 'teeth'], k: '#f6d9b8', bg: '#fbe3cf' },
  { n: tx('Owl'), g: 'forest', c: '#9071a8', e: 'tufts', eye: 'big', m: 'beak', mc: '#f3b23e', bg: '#e9e0f5' },
  { n: tx('Lion'), g: 'wild', c: '#f4bd52', b: '#fff0cf', e: 'small', ei: '#c8872c', m: 'nose', x: ['mane'], k: '#c0692a', bg: '#fff0c4' },
  { n: tx('Tiger'), g: 'wild', c: '#f5933a', b: '#ffffff', e: 'round', ei: '#ffffff', m: 'nose', nc: '#e8607f', x: ['stripes'], k: '#2b2340', bg: '#ffdfc0' },
  { n: tx('Cheetah'), g: 'wild', c: '#f2c66a', b: '#fff4dc', e: 'small', ei: '#a87b2e', m: 'nose', x: ['spots', 'tears'], k: '#5a3d1e', bg: '#fff0c8' },
  { n: tx('Zebra'), g: 'wild', c: '#ffffff', b: '#6b6577', e: 'horse', ei: '#2b2340', m: 'snout', x: ['stripes', 'forelock'], k: '#2b2340', bg: '#e2e9f7' },
  { n: tx('Giraffe'), g: 'wild', c: '#f4c862', b: '#f9e3b0', e: 'small', ei: '#c98f2f', m: 'snout', x: ['ossicones', 'spots'], k: '#b0702e', bg: '#fff2c8' },
  { n: tx('Elephant'), g: 'wild', c: '#9ea9bc', e: 'big', ei: '#f0b7c6', m: 'trunk', bg: '#e2e7f5' },
  { n: tx('Hippo'), g: 'wild', c: '#a593c0', e: 'small', ei: '#d9a4c0', m: 'wide', mc: '#c4b5dc', bg: '#e8e1f5' },
  { n: tx('Rhino'), g: 'wild', c: '#a7a9ae', b: '#c4c6cc', e: 'pointy', ei: '#d1c3c3', m: 'snout', x: ['rhorn'], bg: '#e8e8ec' },
  { n: tx('Monkey'), g: 'wild', c: '#8d5b3d', b: '#f0c9a0', e: 'sideRound', ei: '#f0c9a0', m: 'small', x: ['monkeyface'], bg: '#fde5ca' },
  { n: tx('Panda'), g: 'wild', c: '#ffffff', b: '#ffffff', e: 'round', ec: '#2b2340', ei: '#2b2340', eye: 'light', m: 'nose', x: ['patches'], k: '#2b2340', bg: '#d9f0d9' },
  { n: tx('Koala'), g: 'wild', c: '#a9afbb', e: 'fluffy', ei: '#f1f1f4', m: 'koala', bg: '#dde9f1' },
  { n: tx('Snake'), g: 'wild', c: '#86cf55', h: 'wide', e: 'none', m: 'smile', x: ['spots', 'ftongue'], k: '#5c9e3a', bg: '#ecf7d6' },
  { n: tx('Frog'), g: 'water', c: '#6cc24a', h: 'wide', e: 'bumps', eye: 'top', m: 'grin', bg: '#ddf3d2' },
  { n: tx('Turtle'), g: 'water', c: '#8ccc6b', e: 'none', m: 'smile', x: ['shell'], k: '#5f8f3e', bg: '#e2f2d8' },
  { n: tx('Crocodile'), g: 'water', c: '#5ea34a', e: 'bumps', eye: 'top', m: 'croc', mc: '#86c56f', bg: '#dcecd2' },
  { n: tx('Shark'), g: 'water', c: '#7f95b0', e: 'none', m: 'jaws', x: ['fin', 'belly'], bg: '#d4e9fa' },
  { n: tx('Whale'), g: 'water', c: '#4f80d6', e: 'none', m: 'smile', x: ['spout', 'throat'], bg: '#d8e7fb' },
  { n: tx('Dolphin'), g: 'water', c: '#86b9e6', b: '#cfe5f7', e: 'none', m: 'snout', x: ['fin'], bg: '#d9f1fb' },
  { n: tx('Octopus'), g: 'water', c: '#ec6a83', e: 'none', m: 'smile', x: ['tentacles'], bg: '#ffe0e6' },
  { n: tx('Crab'), g: 'water', c: '#e55a43', h: 'wide', e: 'none', eye: 'stalk', m: 'smile', x: ['claws'], bg: '#fde0d8' },
  { n: tx('Penguin'), g: 'water', c: '#2f3446', e: 'none', m: 'beak', mc: '#f39a2b', x: ['penguinface'], bg: '#d8ecfa' },
  { n: tx('Axolotl'), g: 'water', c: '#f7b2c9', e: 'none', m: 'smile', x: ['gills'], k: '#e2557f', bg: '#d9f2f6' },
  { n: tx('Parrot'), g: 'sky', c: '#3fb950', e: 'none', m: 'hook', mc: '#f7d046', x: ['tuft'], k: '#e5484d', bg: '#dbf3df' },
  { n: tx('Flamingo'), g: 'sky', c: '#f799b8', e: 'none', m: 'hook', mc: '#3a3346', x: ['tuft'], k: '#ef6f9a', bg: '#ffe2ec' },
  { n: tx('Bee'), g: 'sky', c: '#ffce3a', e: 'none', m: 'smile', x: ['wings', 'antennae', 'bands'], bg: '#fff4cc' },
  { n: tx('Ladybug'), g: 'sky', c: '#e64545', e: 'none', eye: 'big', m: 'smile', x: ['antennae', 'ladyhead', 'ladyspots'], bg: '#ffdede' },
  { n: tx('Unicorn'), g: 'fantasy', c: '#ffffff', b: '#fbe6f2', e: 'horse', ei: '#f7b6c2', m: 'snout', x: ['rainbowmane', 'uhorn'], bg: '#ece2ff' },
  { n: tx('Dragon'), g: 'fantasy', c: '#55b67a', b: '#bfe8c8', e: 'none', m: 'snout', x: ['horns', 'dspikes'], hk: '#f6d36b', k: '#2f8a55', bg: '#d9f2e2' },
]

export function animalSVG(i: number): string {
  const a = ANIMALS[i] ?? ANIMALS[0]
  const layers: Record<Layer, string[]> = { back: [], mid: [], top: [] }
  for (const k of a.x ?? []) {
    const e = EX[k]
    if (e) layers[e[0]].push(e[1](a))
  }
  const head = a.h === 'wide' ? `<ellipse cx="50" cy="57" rx="33" ry="27" fill="${a.c}" ${S}/>` : `<circle cx="50" cy="56" r="29" fill="${a.c}" ${S}/>`
  const floppy = a.e === 'floppy' ? sym(`<ellipse cx="24" cy="52" rx="9" ry="17" transform="rotate(16 24 52)" fill="${a.ec || shade(a.c, -0.3)}" ${S}/>`) : ''
  const stalk = a.eye === 'stalk'
  const blush = sym(`<ellipse cx="30.5" cy="63" rx="5" ry="3" fill="#ff6f92" opacity=".32"/>`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="22" fill="${a.bg}"/>` +
    layers.back.join('') + (stalk ? eyes(a) : '') + ears(a) + head + floppy + layers.mid.join('') + blush + muzzle(a) + (stalk ? '' : eyes(a)) + layers.top.join('') + '</svg>'
}

// ---------------------------------------------------------------- build a person

export type PersonLook = { skin: number; hair: number; hairColor: number; hat: number; glasses: number; shirt: number; shorts: number; shoes: number }
export type PartKey = keyof PersonLook
type Swatch = { n: string; c: string }
type Hair = { n: string; b: (h: string) => string; f: (h: string) => string }
type Drawn = { n: string; f: () => string }
type Shirt = { n: string; c: string; a?: string; d: string }
type Shorts = { n: string; c: string; a?: string; d: string }
type Shoe = { n: string; d: string; c: string; s: string; l?: string }

export const SKIN: readonly Swatch[] = [
  { n: tx('Peach'), c: '#f9d9bf' }, { n: tx('Sand'), c: '#e9b98e' }, { n: tx('Honey'), c: '#c98c5a' }, { n: tx('Bronze'), c: '#97613d' }, { n: tx('Cocoa'), c: '#5f3b25' },
]
export const HAIR_COLORS: readonly Swatch[] = [
  { n: tx('Black'), c: '#2a2230' }, { n: tx('Brown'), c: '#6b4226' }, { n: tx('Blonde'), c: '#f0c35a' }, { n: tx('Ginger'), c: '#c4512b' },
  { n: tx('Silver'), c: '#c9c9d4' }, { n: tx('Blue'), c: '#4f7df0' }, { n: tx('Pink'), c: '#f07ab1' },
]
const capFront = (h: string) => `<path d="M58 86 Q52 34 100 32 Q148 34 142 86 Q140 64 126 56 Q112 66 90 62 Q72 60 62 72 Q59 78 58 86Z" fill="${h}" ${S}/>`
const none = () => ''
export const HAIR: readonly Hair[] = [
  { n: tx('Short'), b: none, f: capFront },
  { n: tx('Buzz'), b: none, f: (h) => `<path d="M59 76 Q60 38 100 38 Q140 38 141 76 Q124 52 100 52 Q76 52 59 76Z" fill="${h}" ${S}/>` },
  { n: tx('Spiky'), b: none, f: (h) => `<path d="M58 84 L50 56 L64 58 L62 34 L80 44 L86 20 L100 36 L114 18 L120 42 L138 32 L136 56 L150 54 L142 84 Q132 60 100 58 Q68 60 58 84Z" fill="${h}" ${S}/>` },
  {
    n: tx('Curly'),
    b: (h) => ring(100, 82, 44, 150, 390, 20, (x, y) => `<circle cx="${x}" cy="${y}" r="15" fill="${h}" ${S}/>`) + `<circle cx="100" cy="82" r="44" fill="${h}"/>`,
    f: (h) => [[68, 60, 12], [82, 48, 13], [100, 44, 14], [118, 48, 13], [132, 60, 12]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${h}" ${S}/>`).join(''),
  },
  { n: tx('Long'), b: (h) => `<path d="M56 84 Q50 30 100 30 Q150 30 144 84 L150 170 Q126 178 100 174 Q74 178 50 170Z" fill="${h}" ${S}/>`, f: capFront },
  { n: tx('Ponytail'), b: (h) => `<ellipse cx="152" cy="104" rx="13" ry="32" transform="rotate(-16 152 104)" fill="${h}" ${S}/><circle cx="143" cy="74" r="6" fill="#ff5d8f" ${S}/>`, f: capFront },
  { n: tx('Bun'), b: (h) => `<circle cx="100" cy="32" r="17" fill="${h}" ${S}/>`, f: (h) => `<path d="M58 84 Q54 38 100 38 Q146 38 142 84 Q136 56 100 54 Q64 56 58 84Z" fill="${h}" ${S}/>` },
  { n: tx('Bob'), b: (h) => `<path d="M54 84 Q50 30 100 30 Q150 30 146 84 L148 124 Q132 130 122 120 L78 120 Q68 130 52 124Z" fill="${h}" ${S}/>`, f: (h) => `<path d="M58 82 Q54 34 100 34 Q146 34 142 82 L141 66 Q100 58 59 66Z" fill="${h}" ${S}/>` },
  { n: tx('Mohawk'), b: none, f: (h) => `<path d="M60 74 Q62 40 100 40 Q138 40 140 74 Q122 56 100 56 Q78 56 60 74Z" fill="${h}" opacity=".35"/><path d="M90 60 Q86 30 92 12 Q99 22 104 8 Q112 24 111 60 Q100 55 90 60Z" fill="${h}" ${S}/>` },
  {
    n: tx('Pigtails'),
    b: (h) => `<circle cx="52" cy="104" r="17" fill="${h}" ${S}/><circle cx="148" cy="104" r="17" fill="${h}" ${S}/><circle cx="60" cy="92" r="5" fill="#ffd23f" ${S}/><circle cx="140" cy="92" r="5" fill="#ffd23f" ${S}/>`,
    f: (h) => `<path d="M58 86 Q52 34 100 32 Q148 34 142 86 Q138 60 103 52 L100 60 L97 52 Q62 60 58 86Z" fill="${h}" ${S}/>`,
  },
]
export const HATS: readonly Drawn[] = [
  { n: tx('No hat'), f: none },
  { n: tx('Ball cap'), f: () => `<path d="M56 68 Q54 24 100 24 Q146 24 144 68Z" fill="#e5484d" ${S}/><path d="M100 26 V66 M78 30 Q72 46 74 66 M122 30 Q128 46 126 66" fill="none" stroke="${INK}" stroke-width="1.8" opacity=".3"/><circle cx="100" cy="25" r="4" fill="#e5484d" ${S}/><path d="M52 66 Q100 54 148 66 Q152 78 100 76 Q48 78 52 66Z" fill="#c23a3f" ${S}/>` },
  { n: tx('Beanie'), f: () => `<path d="M56 70 Q54 20 100 20 Q146 20 144 70Z" fill="#3d7be0" ${S}/><rect x="52" y="58" width="96" height="16" rx="8" fill="#2f63bf" ${S}/><path d="M66 62v8M78 62v8M90 62v8M102 62v8M114 62v8M126 62v8M138 62v8" stroke="${INK}" stroke-width="1.6" opacity=".35"/><circle cx="100" cy="18" r="10" fill="#ffd23f" ${S}/>` },
  { n: tx('Top hat'), f: () => `<rect x="70" y="-2" width="60" height="52" rx="4" fill="#2a2632" ${S}/><rect x="71" y="35" width="58" height="9" fill="#8b5cf6"/><ellipse cx="100" cy="51" rx="48" ry="8" fill="#2a2632" ${S}/>` },
  { n: tx('Crown'), f: () => `<path d="M64 56 L60 20 L80 36 L100 10 L120 36 L140 20 L136 56Z" fill="#ffc93c" ${S}/><circle cx="100" cy="44" r="5" fill="#e5484d" ${S}/><circle cx="78" cy="47" r="3.5" fill="#3d7be0" ${S}/><circle cx="122" cy="47" r="3.5" fill="#1f9d6b" ${S}/>` },
  { n: tx('Cowboy hat'), f: () => `<path d="M70 52 Q68 12 86 14 Q100 24 114 14 Q132 12 130 52Z" fill="#a8693c" ${S}/><rect x="70" y="40" width="60" height="8" fill="#6b3f22"/><path d="M28 44 Q48 62 100 58 Q152 62 172 44 Q168 68 100 72 Q32 68 28 44Z" fill="#8f5530" ${S}/>` },
]
const gArms = `<path d="M72 85 L58 81 M128 85 L142 81" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`
export const GLASSES: readonly Drawn[] = [
  { n: tx('No glasses'), f: none },
  { n: tx('Round'), f: () => gArms + `<circle cx="84" cy="86" r="12" fill="#bfe3ff" fill-opacity=".25" stroke="${INK}" stroke-width="3"/><circle cx="116" cy="86" r="12" fill="#bfe3ff" fill-opacity=".25" stroke="${INK}" stroke-width="3"/><path d="M96 85 Q100 81 104 85" fill="none" stroke="${INK}" stroke-width="3"/>` },
  { n: tx('Square'), f: () => gArms + `<rect x="70" y="76" width="27" height="20" rx="4" fill="#bfe3ff" fill-opacity=".25" stroke="#2f63bf" stroke-width="3.2"/><rect x="103" y="76" width="27" height="20" rx="4" fill="#bfe3ff" fill-opacity=".25" stroke="#2f63bf" stroke-width="3.2"/><path d="M97 84 H103" stroke="#2f63bf" stroke-width="3"/>` },
  { n: tx('Shades'), f: () => gArms + sym2(`<path d="M67 77 H97 Q97 97 83 97 Q68 97 67 77Z" fill="#1d1b26" ${S}/><path d="M72 81 L78 81" stroke="#fff" stroke-width="2" opacity=".6" stroke-linecap="round"/>`) + `<path d="M97 80 H103" stroke="${INK}" stroke-width="3"/>` },
  { n: tx('Hearts'), f: () => gArms + `<path d="${heartD(84, 86, 1.15)}" fill="#ff5d8f" fill-opacity=".9" ${S}/><path d="${heartD(116, 86, 1.15)}" fill="#ff5d8f" fill-opacity=".9" ${S}/><path d="M97 84 H103" stroke="${INK}" stroke-width="3"/>` },
  { n: tx('Stars'), f: () => gArms + `<polygon points="${starPts(84, 86, 15, 7)}" fill="#ffd23f" fill-opacity=".92" ${S}/><polygon points="${starPts(116, 86, 15, 7)}" fill="#ffd23f" fill-opacity=".92" ${S}/><path d="M97 85 H103" stroke="${INK}" stroke-width="3"/>` },
]
export const SHIRTS: readonly Shirt[] = [
  { n: tx('Red tee'), c: '#e5484d', d: 'plain' },
  { n: tx('Ocean stripes'), c: '#f5f7ff', a: '#3b6fe0', d: 'stripes' },
  { n: tx('Star tee'), c: '#6c4fd9', a: '#ffd24a', d: 'star' },
  { n: tx('Heart tee'), c: '#ffffff', a: '#ff5d8f', d: 'heart' },
  { n: tx('Jersey 23'), c: '#1f9d6b', a: '#ffffff', d: 'jersey' },
  { n: tx('Gray hoodie'), c: '#8e95a3', d: 'hoodie' },
  { n: tx('Sunset tank'), c: '#ff8a3d', a: '#ffd23f', d: 'tank' },
  { n: tx('Button-up'), c: '#e9f1fb', a: '#2b5aa8', d: 'button' },
  { n: tx('Lightning'), c: '#2d2f3a', a: '#ffd23f', d: 'bolt' },
  { n: tx('Rainbow'), c: '#ffffff', d: 'rainbow' },
]
export const SHORTS: readonly Shorts[] = [
  { n: tx('Denim'), c: '#4a6fa5', d: 'denim' },
  { n: tx('Khaki cargo'), c: '#c9b17f', d: 'cargo' },
  { n: tx('Red athletic'), c: '#e5484d', a: '#ffffff', d: 'side' },
  { n: tx('Black'), c: '#2d2b36', d: 'plain' },
  { n: tx('Plaid'), c: '#3f7f5a', a: '#f2d16b', d: 'plaid' },
  { n: tx('Camo'), c: '#7c8a55', d: 'camo' },
  { n: tx('Mint'), c: '#7fd8b8', d: 'plain' },
  { n: tx('Pink dots'), c: '#f58fb6', a: '#ffffff', d: 'dots' },
  { n: tx('Navy athletic'), c: '#283f7a', a: '#ffd23f', d: 'side' },
  { n: tx('Galaxy'), c: '#4b2f8f', a: '#ffe27a', d: 'stars' },
]
export const SHOES: readonly Shoe[] = [
  { n: tx('White sneakers'), d: 'sneaker', c: '#ffffff', s: '#e6e3ee', l: '#9aa3b5' },
  { n: tx('Red sneakers'), d: 'sneaker', c: '#e5484d', s: '#ffffff', l: '#ffffff' },
  { n: tx('Pink sneakers'), d: 'sneaker', c: '#f58fb6', s: '#ffffff', l: '#ffffff' },
  { n: tx('Blue high-tops'), d: 'high', c: '#3d7be0', s: '#ffffff', l: '#ffffff' },
  { n: tx('Black high-tops'), d: 'high', c: '#2a2632', s: '#ffffff', l: '#ffffff' },
  { n: tx('Hiking boots'), d: 'boot', c: '#8a5530', s: '#3b2a22', l: '#e2c08b' },
  { n: tx('Rain boots'), d: 'rain', c: '#ffcd3a', s: '#2a2632' },
  { n: tx('Sandals'), d: 'sandal', c: '#c98c5a', s: '#a86b3d' },
  { n: tx('Checker slip-ons'), d: 'checker', c: '#ffffff', s: '#ffffff' },
  { n: tx('Light-ups'), d: 'light', c: '#3a3150', s: '#ffffff', l: '#ffffff' },
]

/** How many choices each part has. Must match character_parts() in the characters migration. */
export const PART_COUNTS: Record<PartKey, number> = {
  skin: SKIN.length, hair: HAIR.length, hairColor: HAIR_COLORS.length, hat: HATS.length,
  glasses: GLASSES.length, shirt: SHIRTS.length, shorts: SHORTS.length, shoes: SHOES.length,
}

function shirtSVG(sh: Shirt, skin: string): string {
  const c = sh.c, a = sh.a ?? '#ffffff', dark = shade(c, -0.2), id = uid()
  const body = 'M66 124 Q100 116 134 124 L140 206 Q100 211 60 206Z'
  let out = ''
  if (sh.d === 'hoodie') out += `<path d="M74 130 Q70 110 100 108 Q130 110 126 130Z" fill="${dark}" ${S}/>`
  if (sh.d === 'tank') out += sym2(`<path d="M72 124 Q66 140 64 152" fill="none" stroke="${a}" stroke-width="3"/>`)
  else out += sym2(`<path d="M70 124 Q50 126 42 152 L62 160 L68 142Z" fill="${c}" ${S}/>`)
  out += `<path d="${body}" fill="${c}" ${S}/>`
  let deco = ''
  switch (sh.d) {
    case 'stripes': deco = [136, 154, 172, 190].map((y) => `<rect x="50" y="${y}" width="100" height="8" fill="${a}"/>`).join(''); break
    case 'star': deco = `<polygon points="${starPts(100, 166, 21, 9)}" fill="${a}" ${S}/>`; break
    case 'heart': deco = `<path d="${heartD(100, 166, 1.7)}" fill="${a}" ${S}/>`; break
    case 'jersey': deco = `<rect x="58" y="120" width="10" height="90" fill="${a}" opacity=".9"/><rect x="132" y="120" width="10" height="90" fill="${a}" opacity=".9"/><text x="100" y="186" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="40" fill="${a}" stroke="${INK}" stroke-width="1.6">23</text>`; break
    case 'hoodie': deco = `<path d="M76 178 H124 L118 200 H82Z" fill="${dark}" ${S}/><path d="M93 130 V152 M107 130 V152" stroke="#f5f5f7" stroke-width="2.4" stroke-linecap="round"/>`; break
    case 'tank': deco = `<rect x="50" y="160" width="100" height="10" fill="${a}"/><rect x="50" y="176" width="100" height="5" fill="${a}"/>`; break
    case 'button': deco = `<path d="M100 128 V210" stroke="${shade(c, -0.25)}" stroke-width="2"/>` + [142, 158, 174, 190].map((y) => `<circle cx="104" cy="${y}" r="2.6" fill="${a}"/>`).join(''); break
    case 'bolt': deco = `<path d="M106 136 L86 170 L99 170 L92 196 L116 160 L103 160 L112 136Z" fill="${a}" ${S}/>`; break
    case 'rainbow': deco = ['#e5484d', '#ff9f1c', '#ffd23f', '#3fb950', '#3b6fe0'].map((col, i) => `<path d="M${66 + i * 7} 196 A${34 - i * 7} ${34 - i * 7} 0 0 1 ${134 - i * 7} 196" fill="none" stroke="${col}" stroke-width="7"/>`).join(''); break
  }
  if (deco) out += `<clipPath id="${id}"><path d="${body}"/></clipPath><g clip-path="url(#${id})">${deco}</g>`
  out += `<path d="M88 121 Q100 133 112 121" fill="${skin}" ${S}/>`
  if (sh.d === 'button') out += sym2(`<path d="M86 120 L95 134 L100 124Z" fill="#ffffff" ${S}/>`)
  return out
}
function shortsSVG(sp: Shorts): string {
  const c = sp.c, a = sp.a ?? '#ffffff', id = uid()
  const d = 'M63 200 H137 L140 248 H106 L100 226 L94 248 H60Z'
  let deco = ''
  switch (sp.d) {
    case 'denim': deco = `<path d="M100 209 V224 M70 212 Q79 222 88 212 M112 212 Q121 222 130 212" fill="none" stroke="${shade(c, 0.35)}" stroke-width="1.6" stroke-dasharray="3 2.5"/>`; break
    case 'cargo': deco = `<rect x="61" y="220" width="15" height="18" rx="2" fill="${shade(c, -0.15)}" ${S} stroke-width="2"/><rect x="124" y="220" width="15" height="18" rx="2" fill="${shade(c, -0.15)}" ${S} stroke-width="2"/>`; break
    case 'side': deco = `<rect x="58" y="198" width="8" height="54" fill="${a}"/><rect x="134" y="198" width="8" height="54" fill="${a}"/>`; break
    case 'plaid': deco = [70, 82, 94, 106, 118, 130].map((x) => `<path d="M${x} 196 V252" stroke="${a}" stroke-width="3" opacity=".55"/>`).join('') + [214, 228, 242].map((y) => `<path d="M56 ${y} H144" stroke="${INK}" stroke-width="3" opacity=".25"/>`).join(''); break
    case 'camo': deco = ([[72, 214, 10, 6, '#56603a'], [96, 236, 9, 5, '#a3a777'], [120, 212, 11, 6, '#4a4a30'], [132, 236, 8, 5, '#56603a'], [80, 240, 7, 5, '#4a4a30'], [104, 206, 8, 4, '#a3a777']] as const).map(([x, y, rx, ry, f]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" transform="rotate(-20 ${x} ${y})"/>`).join(''); break
    case 'dots': for (let y = 214; y < 250; y += 12) for (let x = 68 + (y % 24 ? 6 : 0); x < 136; x += 12) deco += `<circle cx="${x}" cy="${y}" r="2.6" fill="${a}"/>`; break
    case 'stars': deco = [[72, 220], [90, 236], [114, 214], [128, 238], [100, 208], [66, 240]].map(([x, y]) => `<polygon points="${starPts(x, y, 4.2, 1.8)}" fill="${a}"/>`).join(''); break
  }
  return `<path d="${d}" fill="${c}" ${S}/>` + (deco ? `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${deco}</g>` : '') + `<path d="M64 209 H136" stroke="${INK}" stroke-width="2" opacity=".45"/>`
}
function shoeSVG(sh: Shoe, skin: string): string {
  const low = 'M68 284 H95 V302 H56 Q56 290 68 284Z'
  const high = 'M72 264 H95 V302 H56 Q56 292 72 283Z'
  const sole = (col: string) => `<rect x="54" y="300" width="43" height="8" rx="4" fill="${col}" ${S}/>`
  const laces = (col: string, ys: number[]) => ys.map((y) => `<path d="M77 ${y} h12" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/>`).join('')
  const l = sh.l ?? '#ffffff'
  let one = ''
  switch (sh.d) {
    case 'sneaker': one = `<path d="${low}" fill="${sh.c}" ${S}/><path d="M57 300 Q57 292 64 288 L66 300Z" fill="#fff" opacity=".55"/>` + laces(l, [289, 294]) + sole(sh.s); break
    case 'high': one = `<path d="${high}" fill="${sh.c}" ${S}/><circle cx="86" cy="272" r="4.5" fill="#fff" ${S} stroke-width="1.8"/>` + laces(l, [281, 287, 293]) + sole(sh.s); break
    case 'boot': one = `<path d="${high}" fill="${sh.c}" ${S}/><rect x="70" y="262" width="27" height="7" rx="3" fill="${shade(sh.c, -0.25)}" ${S} stroke-width="2"/>` + laces(l, [278, 285, 292]) + sole(sh.s); break
    case 'rain': one = `<path d="${high}" fill="${sh.c}" ${S}/><path d="M74 268 H94" stroke="#fff" stroke-width="2.4" opacity=".6" stroke-linecap="round"/>` + sole(sh.s); break
    case 'sandal': one = `<path d="M70 286 H95 V302 H58 Q58 292 70 286Z" fill="${skin}" ${S}/><path d="M65 294 L94 289 M62 299 L94 297" stroke="${sh.c}" stroke-width="4" stroke-linecap="round"/>` + sole(sh.s); break
    case 'checker': {
      const id = uid()
      let sq = ''
      for (let y = 284; y < 302; y += 6) for (let x = 54; x < 97; x += 6) if (((x - 54) / 6 + (y - 284) / 6) % 2 === 0) sq += `<rect x="${x}" y="${y}" width="6" height="6" fill="${INK}"/>`
      one = `<path d="${low}" fill="#fff" ${S}/><clipPath id="${id}"><path d="${low}"/></clipPath><g clip-path="url(#${id})">${sq}</g><path d="${low}" fill="none" ${S}/>` + sole(sh.s)
      break
    }
    case 'light': one = `<path d="${low}" fill="${sh.c}" ${S}/>` + laces(l, [289, 294]) + sole(sh.s) + ['#ff4fd8', '#3df2ff', '#7dff5a', '#ffd23f'].map((col, i) => `<circle cx="${62 + i * 9}" cy="304" r="2.6" fill="${col}"/>`).join(''); break
  }
  return sym2(one)
}

/** Which part of the person to show: everything, or a close-up for an option picker. */
export type Crop = 'full' | 'head' | 'top' | 'bottom'
const VIEWBOX: Record<Crop, string> = { full: '0 -8 200 326', head: '36 -6 128 140', top: '22 96 156 124', bottom: '36 188 128 124' }

export function personSVG(p: PersonLook, crop: Crop = 'full'): string {
  const pick = <T,>(list: readonly T[], i: number) => list[i] ?? list[0]
  const sk = pick(SKIN, p.skin).c, h = pick(HAIR_COLORS, p.hairColor).c, hair = pick(HAIR, p.hair)
  const legs = sym2(`<rect x="72" y="236" width="22" height="60" rx="8" fill="${sk}" ${S}/>`)
  const arms = sym2(`<rect x="43" y="132" width="17" height="62" rx="8.5" fill="${sk}" ${S}/><circle cx="51.5" cy="196" r="9" fill="${sk}" ${S}/>`)
  const neck = `<rect x="90" y="108" width="20" height="20" fill="${sk}" ${S}/>`
  const headEars = sym2(`<circle cx="59" cy="88" r="9" fill="${sk}" ${S}/>`)
  const head = `<circle cx="100" cy="80" r="42" fill="${sk}" ${S}/>`
  const face = sym2(`<circle cx="84" cy="87" r="5.5" fill="${INK}"/><circle cx="85.8" cy="85.2" r="1.8" fill="#fff"/><ellipse cx="74" cy="101" rx="7" ry="4" fill="#ff6f92" opacity=".32"/>`) +
    `<path d="M90 103 Q100 112 110 103" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX[crop]}" aria-hidden="true">` +
    hair.b(h) + legs + shoeSVG(pick(SHOES, p.shoes), sk) + shortsSVG(pick(SHORTS, p.shorts)) + arms + neck + shirtSVG(pick(SHIRTS, p.shirt), sk) +
    headEars + head + face + hair.f(h) + pick(GLASSES, p.glasses).f() + pick(HATS, p.hat).f() + '</svg>'
}

// ---------------------------------------------------------------- characters

export type CharacterKind = 'animal' | 'person'
export type CharacterLook = { kind: 'animal'; look: { animal: number } } | { kind: 'person'; look: PersonLook }

export function characterSVG(c: CharacterLook): string {
  return c.kind === 'person' ? personSVG(c.look) : animalSVG(c.look.animal)
}

/** "Fox", or "Custom player" for a built person. */
export function characterLabel(c: CharacterLook): string {
  return c.kind === 'animal' ? (ANIMALS[c.look.animal] ?? ANIMALS[0]).n : tx('Custom player')
}

export const DEFAULT_PERSON: PersonLook = { skin: 1, hair: 4, hairColor: 1, hat: 0, glasses: 1, shirt: 2, shorts: 0, shoes: 3 }

export function randomPerson(rand: () => number = Math.random): PersonLook {
  const out = { ...DEFAULT_PERSON }
  for (const k of Object.keys(PART_COUNTS) as PartKey[]) out[k] = Math.floor(rand() * PART_COUNTS[k])
  return out
}

// ---------------------------------------------------------------- nickname filter

// Profanity and slurs, base64 so the list doesn't read out in the page source. BAN_ANY matches anywhere in the
// letters (after undoing l33t and squeezing out spaces); BAN_WORD only as a whole word, so names like Cassidy,
// Dickens and Peacock still work. The server re-checks with character_name_ok().
const decode = (b: string) => (typeof atob === 'function' ? atob(b) : '').split(',')
const BAN_ANY = decode('ZnVjayxwaHVjayxmdWssc2hpdCxiaXRjaCxidGNoLGN1bnQsbmlnZ2VyLG5pZ2dhLG5pZ2EsZmFnZ290LHdob3JlLHNsdXQscHVzc3ksYmFzdGFyZCxhc3Nob2xlLGphY2thc3MsZHVtYmFzcyxwZW5pcyx2YWdpbmEscG9ybixyZXRhcmQsd2V0YmFjayx0cmFubnksbW90aGVyZixkaWxkbyxob3JueSx0d2F0LHdhbmssaml6eixtaWxmLGJvb2IsYmVhbmVyLGtpa2UsZ29vayxoaXRsZXIsbmF6aSxyYXBpc3QsbW9sZXN0LGNvY2tzdWNrLGJsb3dqb2IsaGFuZGpvYixjdW1zaG90LG9yZ2FzbSxlcmVjdGlvbix0ZXN0aWNsZSxzY3JvdHVtLGNsaXRvcmlzLHBpc3Msc3RmdQ==')
const BAN_WORD = decode('YXNzLGFyc2UsZmFnLGZhZ3MsZGljayxkaWNrcyxjb2NrLGNvY2tzLGN1bSxzZXgsc2V4eSxyYXBlLHJhcGVkLHNwaWMsY2hpbmssZHlrZSxjb29uLG5lZ3JvLHBha2ksdGl0cyx0aXR0eSxkYW1uLGhlbGwsY3JhcCxudWRlLGZhcCx3dGYsZmNrLGZrLGt5cyxob2UsaG9lcyx0aG90LGhvbW8sbGVzYm8sdGFyZCxidXR0LGJpY2gsc2hhdCxhbmFsLGFudXM=')
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't', '€': 'e' }
const squash = (s: string) => s.replace(/(.)\1+/g, '$1')

/** True for nicknames with profanity or slurs, including l33t spellings, spacing and repeated letters. */
export function isBadName(name: string): boolean {
  const n = String(name).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[0134578@$!|+9€]/g, (ch) => LEET[ch] ?? ch)
  const plain = n.replace(/[^a-z]/g, '')
  if (BAN_ANY.some((w) => plain.includes(w) || squash(plain).includes(squash(w)))) return true
  const words = n.split(/[^a-z]+/).filter(Boolean).concat(plain)
  return words.some((w) => BAN_WORD.includes(w) || BAN_WORD.includes(squash(w)))
}

export const MAX_CHARACTERS = 10
export const MAX_NICKNAME = 16

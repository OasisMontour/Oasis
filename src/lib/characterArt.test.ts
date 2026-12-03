import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))
import migration from '../../supabase/migrations/20261205000000_characters.sql?raw'
import {
  ANIMALS, ANIMAL_GROUPS, GLASSES, HAIR, HAIR_COLORS, HATS, PART_COUNTS, SHIRTS, SHOES, SHORTS, SKIN,
  animalSVG, characterLabel, isBadName, personSVG, randomPerson, type PartKey,
} from './characterArt'
import { downloadSize, fileSlug } from './characters'

describe('catalogue', () => {
  it('has what the request asked for', () => {
    expect(ANIMALS).toHaveLength(50)
    expect([SKIN, HAIR, HATS, GLASSES, SHIRTS, SHORTS, SHOES].map((l) => l.length)).toEqual([5, 10, 6, 6, 10, 10, 10])
    expect(HAIR_COLORS).toHaveLength(7)
  })
  it('puts every animal in a group the page shows', () => {
    const groups = new Set(ANIMAL_GROUPS.map(([g]) => g))
    expect(ANIMALS.filter((a) => !groups.has(a.g))).toEqual([])
  })
  it('matches the part counts the database checks', () => {
    const m = /'(\{"skin".*?\})'::jsonb/.exec(migration)
    expect(m).not.toBeNull()
    expect(JSON.parse(m![1])).toEqual(PART_COUNTS)
  })
})

describe('drawing', () => {
  it('draws every animal', () => {
    ANIMALS.forEach((_, i) => {
      const s = animalSVG(i)
      expect(s.startsWith('<svg')).toBe(true)
      expect(s).not.toMatch(/undefined|NaN/)
    })
  })
  it('draws every option of every part', () => {
    const base = { skin: 0, hair: 0, hairColor: 0, hat: 0, glasses: 0, shirt: 0, shorts: 0, shoes: 0 }
    for (const k of Object.keys(PART_COUNTS) as PartKey[]) {
      for (let i = 0; i < PART_COUNTS[k]; i++) expect(personSVG({ ...base, [k]: i })).not.toMatch(/undefined|NaN/)
    }
  })
  it('falls back instead of breaking on numbers it does not know', () => {
    expect(animalSVG(99)).toBe(animalSVG(0))
    expect(personSVG({ skin: 9, hair: 99, hairColor: -1, hat: 9, glasses: 9, shirt: 99, shorts: 99, shoes: 99 })).not.toMatch(/undefined|NaN/)
  })
  it('names characters', () => {
    expect(characterLabel({ kind: 'animal', look: { animal: 14 } })).toBe('Fox')
    expect(characterLabel({ kind: 'person', look: randomPerson(() => 0) })).toBe('Custom player')
  })
  it('random outfits stay in range', () => {
    const p = randomPerson(() => 0.9999)
    for (const k of Object.keys(PART_COUNTS) as PartKey[]) expect(p[k]).toBe(PART_COUNTS[k] - 1)
  })
})

describe('nickname filter', () => {
  it('lets ordinary names through', () => {
    for (const n of ['Ty', 'Cassidy', 'Hannah', 'Dickens', 'Peacock', 'Grape', 'Shelly', 'Hello Kitty', 'Raccoon', 'Spicy', 'Sebastian', 'Assad', 'José'])
      expect(isBadName(n), n).toBe(false)
  })
  it('catches swears, l33t spellings, spacing and repeated letters', () => {
    for (const n of ['sh1t', 'fuuuuck', 'F u c k', 'b!tch', '@ss', 'a s s', 'DAMN', 'hell'])
      expect(isBadName(n), n).toBe(true)
  })
})

describe('downloads', () => {
  it('are half of the 512 px picture', () => {
    expect(downloadSize('animal')).toEqual({ w: 256, h: 256 })
    expect(downloadSize('person')).toEqual({ w: 157, h: 256 })
  })
  it('get a safe file name', () => {
    expect(fileSlug("Ty's Fox!")).toBe('ty-s-fox')
    expect(fileSlug('  ')).toBe('character')
    expect(fileSlug('Zoë')).toBe('zoe')
  })
})

import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))
import { campOf, canAsk, clock, inCamp, nextStepTo, spotOf, stepFrom, tileAt, walkable, type Dir } from './caravan'

// The real map, read from the migration, so these tests break if it changes in a way the client can't handle.
const SQL = Object.values(import.meta.glob<string>('../../supabase/migrations/*_caravan.sql', { query: '?raw', import: 'default', eager: true }))[0]
const MAP = [...SQL.slice(SQL.indexOf('caravan_map()')).matchAll(/^\s+'([^']+)'/gm)].slice(0, 19).map((m) => m[1])

function walk(x: number, y: number, tx: number, ty: number) {
  let n = 0
  while (!(x === tx && y === ty)) {
    const d = nextStepTo(MAP, x, y, tx, ty) as Dir
    expect(d).toBeTruthy()
    ;[x, y] = stepFrom(x, y, d)
    expect(walkable(MAP, x, y)).toBe(true)
    if (++n > 200) throw new Error('lost')
  }
  return n
}

describe('caravan map rules', () => {
  it('reads the map from the migration', () => {
    expect(MAP).toHaveLength(19)
    expect(MAP.every((r) => r.length === 32)).toBe(true)
    expect(campOf(MAP, 1)).toEqual([1, 1])
    expect(campOf(MAP, 4)).toEqual([30, 17])
  })
  it('blocks rocks, water, palms and the edge', () => {
    expect(walkable(MAP, 11, 1)).toBe(false) // rock
    expect(walkable(MAP, 15, 8)).toBe(false) // oasis water
    expect(walkable(MAP, 12, 7)).toBe(false) // palm
    expect(walkable(MAP, -1, 0)).toBe(false)
    expect(walkable(MAP, 7, 2)).toBe(true) // relic spot
    expect(tileAt(MAP, 99, 0)).toBe('')
  })
  it('tap-to-walk finds a way around rocks, taking the shortest route', () => {
    expect(walk(1, 1, 7, 2)).toBe(7)
    expect(walk(1, 1, 30, 17)).toBe(29 + 16)
    expect(nextStepTo(MAP, 1, 1, 11, 1)).toBeNull() // a rock can't be reached
    expect(nextStepTo(MAP, 1, 1, 1, 1)).toBeNull()
  })
  it('camps are the 3x3 around the marker', () => {
    expect(inCamp(MAP, 1, 0, 0)).toBe(true)
    expect(inCamp(MAP, 1, 2, 2)).toBe(true)
    expect(inCamp(MAP, 1, 3, 2)).toBe(false)
    expect(inCamp(MAP, 2, 1, 1)).toBe(false)
  })
  it('questions: on a well you have not just used, or anywhere when out of water', () => {
    expect(canAsk(MAP, 2, 3, 5, null)).toBe(true)
    expect(canAsk(MAP, 2, 3, 5, spotOf(MAP, 2, 3))).toBe(false)
    expect(canAsk(MAP, 1, 1, 5, null)).toBe(false)
    expect(canAsk(MAP, 1, 1, 0, null)).toBe(true)
  })
  it('clock', () => {
    expect(clock(0)).toBe('0:00')
    expect(clock(61_000)).toBe('1:01')
    expect(clock(59_001)).toBe('1:00')
  })
})

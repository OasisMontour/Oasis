import { describe, expect, it } from 'vitest'
import { podiumOrder, practiceStars, ringFraction, streakTier } from './gameFx'

describe('game polish helpers', () => {
  it('streak tiers heat up at 2, 4 and 7 in a row', () => {
    expect([0, 1, 2, 3, 4, 6, 7, 20].map(streakTier)).toEqual([0, 0, 1, 1, 2, 2, 3, 3])
  })
  it('podium shows 2nd, 1st, 3rd and skips missing places', () => {
    const rows = [{ rank: 1, n: 'a' }, { rank: 2, n: 'b' }, { rank: 3, n: 'c' }, { rank: 4, n: 'd' }]
    expect(podiumOrder(rows).map((r) => r.n)).toEqual(['b', 'a', 'c'])
    expect(podiumOrder([{ rank: 1, n: 'solo' }]).map((r) => r.n)).toEqual(['solo'])
    expect(podiumOrder([])).toEqual([])
  })
  it('timer ring stays between 0 and 1', () => {
    expect(ringFraction(10000, 20)).toBe(0.5)
    expect(ringFraction(-5, 20)).toBe(0)
    expect(ringFraction(99999, 20)).toBe(1)
    expect(ringFraction(1000, 0)).toBe(0)
  })
  it('practice stars: 1 for finishing, 2 at 60%, 3 at 90%', () => {
    expect(practiceStars(0, 10)).toBe(1)
    expect(practiceStars(6, 10)).toBe(2)
    expect(practiceStars(9, 10)).toBe(3)
    expect(practiceStars(0, 0)).toBe(1)
  })
})

import { describe, expect, it, vi } from 'vitest'
vi.mock('./supabase', () => ({ supabase: {} }))
import { editPath, filterShared, type SharedItem } from './library'

const item = (over: Partial<SharedItem>): SharedItem => ({
  kind: 'lesson', id: '1', title: 'Photosynthesis', subject: 'Biology', owner: 'Maria Lopez', count: 4,
  youtube_id: null, allow_join: false, joined: false, editors: 0, updated_at: '', ...over,
})

describe('teacher library', () => {
  const items = [item({}), item({ id: '2', kind: 'set', title: 'Fractions', subject: '', owner: 'Sam Lee' })]
  it('searches title, subject and owner; every word must match', () => {
    expect(filterShared(items, 'bio', 'all').map((x) => x.id)).toEqual(['1'])
    expect(filterShared(items, 'sam', 'all').map((x) => x.id)).toEqual(['2'])
    expect(filterShared(items, 'maria fractions', 'all')).toEqual([])
    expect(filterShared(items, '  ', 'all')).toHaveLength(2)
  })
  it('filters by kind', () => {
    expect(filterShared(items, '', 'set').map((x) => x.id)).toEqual(['2'])
    expect(filterShared(items, '', 'lesson').map((x) => x.id)).toEqual(['1'])
  })
  it('opens lessons and sets in their editors', () => {
    expect(editPath('lesson', 'a')).toBe('/teacher/lessons/a')
    expect(editPath('set', 'b')).toBe('/teacher/games/sets/b')
  })
})

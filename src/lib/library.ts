import { supabase } from './supabase'

// Teacher library: published lessons and question sets, copying, and joining as a co-editor.
// The server (20261216000000_teacher_library.sql) decides who may do what; this is just the calls.

export type LibraryKind = 'lesson' | 'set'
export type SharedItem = {
  kind: LibraryKind; id: string; title: string; subject: string; owner: string; count: number
  youtube_id: string | null; allow_join: boolean; joined: boolean; editors: number; updated_at: string
}
export type MyItem = {
  kind: LibraryKind; id: string; title: string; shared: boolean; allow_join: boolean; count: number
  editors: { id: string; name: string }[]
}
export type JoinedItem = { kind: LibraryKind; id: string; title: string; owner: string; count: number }
export type Library = { shared: SharedItem[]; mine: MyItem[]; joined: JoinedItem[] }

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export const libraryApi = {
  list: () => rpc<Library>('library_list'),
  publish: (kind: LibraryKind, id: string, shared: boolean, allowJoin: boolean) =>
    rpc<void>('library_publish', { p_kind: kind, p_id: id, p_shared: shared, p_allow_join: allowJoin }),
  join: (kind: LibraryKind, id: string) => rpc<void>('library_join', { p_kind: kind, p_id: id }),
  leave: (kind: LibraryKind, id: string) => rpc<void>('library_remove_editor', { p_kind: kind, p_id: id }),
  removeEditor: (kind: LibraryKind, id: string, teacher: string) =>
    rpc<void>('library_remove_editor', { p_kind: kind, p_id: id, p_teacher: teacher }),
  copySet: (id: string) => rpc<string>('copy_game_set', { p_set: id }),
}

/** Where a lesson or set opens for editing. */
export const editPath = (kind: LibraryKind, id: string) => (kind === 'lesson' ? `/teacher/lessons/${id}` : `/teacher/games/sets/${id}`)

/** Search and filter the shared list: every word must appear in the title, subject or owner. */
export function filterShared(items: SharedItem[], query: string, kind: LibraryKind | 'all'): SharedItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter((x) => {
    if (kind !== 'all' && x.kind !== kind) return false
    const hay = `${x.title} ${x.subject} ${x.owner}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}

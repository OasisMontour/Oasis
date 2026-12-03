import { supabase } from './supabase'
import { tx } from '../i18n'
import type { CharacterLook, PersonLook } from './characterArt'

// Thin wrappers over the character RPCs (supabase/migrations/20261205000000_characters.sql).

export type Character = CharacterLook & { id: string; nickname: string; created_at: string }
export type MyCharacters = { characters: Character[]; active: string | null }
export type RosterStudent = { student_id: string; name: string; email: string; active: string | null; characters: Character[] }

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export const characterApi = {
  mine: () => rpc<MyCharacters>('my_characters'),
  save: (nickname: string, c: CharacterLook) => rpc<string>('save_character', { p_nickname: nickname, p_kind: c.kind, p_look: c.look }),
  choose: (id: string) => rpc<void>('choose_character', { p_id: id }),
  classRoster: (classId: string) => rpc<RosterStudent[]>('class_characters', { p_class: classId }),
  remove: (id: string) => rpc<void>('remove_character', { p_id: id }),
}

/** A server or network error as a sentence for the screen. */
export function characterError(e: { message?: string } | null | undefined): string {
  const m = e?.message ?? ''
  if (/failed to fetch|network|load failed|timeout/i.test(m)) return tx("Couldn't reach Oasis. Check your Wi-Fi, then try again.")
  const t = tx(m)
  return t ? t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.') : tx('Something went wrong. Try again.')
}

/** The full-size picture is 512 px tall; downloads are half that. */
export const DOWNLOAD_HEIGHT = 256

export function downloadSize(kind: CharacterLook['kind']): { w: number; h: number } {
  // A person's drawing is 200 x 326 units; an animal's is square.
  return kind === 'person' ? { w: Math.round((DOWNLOAD_HEIGHT * 200) / 326), h: DOWNLOAD_HEIGHT } : { w: DOWNLOAD_HEIGHT, h: DOWNLOAD_HEIGHT }
}

/** Draws an SVG string onto a canvas and returns a PNG. */
export async function svgToPng(svg: string, w: number, h: number): Promise<Blob> {
  const sized = svg.replace('<svg ', `<svg width="${w}" height="${h}" `)
  const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise((res, rej) => {
      img.onload = res
      img.onerror = rej
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')?.drawImage(img, 0, 0, w, h)
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('png'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** "Ty's Fox!" -> "ty-s-fox". Falls back to "character". */
export function fileSlug(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'character'
}

export function isPerson(c: CharacterLook): c is { kind: 'person'; look: PersonLook } {
  return c.kind === 'person'
}

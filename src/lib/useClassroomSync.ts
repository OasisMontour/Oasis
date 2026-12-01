import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { takeClassroomIntent, useAuth } from '../auth/AuthProvider'
import { supabase } from './supabase'
import { invokeFn } from './invokeFn'
import { tx, txn } from '../i18n'

// Rosters re-sync in the background while a teacher has Oasis open (components/RosterAutoSync.tsx): every
// 15 minutes, and when they come back to the tab after longer than that (beta item 4).
export const AUTO_SYNC_AFTER_MS = 15 * 60 * 1000
/** Fired on window after any successful roster sync, so open pages can reload their classes. */
export const ROSTER_SYNC_EVENT = 'oasis:roster-synced'
/** localStorage key: when any tab last started a roster sync, so several open tabs don't all sync. */
export const ROSTER_SYNC_KEY = 'oasis:last-roster-sync'

type Status = { connected: boolean; last_synced_at: string | null }
type FnResult =
  | { ok: true; courses: number; students: number; created: number; updated: number; newly_enrolled: number; removed: number; skipped: string[]; hidden_emails?: number }
  | { ok: false; error: string; missing?: string[] }

export type ClassroomSync = {
  connected: boolean | null // null = still loading, or the status check failed (see statusError)
  lastSyncedAt: string | null
  /** classroom_status couldn't be read. Unknown is not "disconnected": offer a re-check, not a reconnect (audit #27). */
  statusError: boolean
  recheck: () => Promise<void>
  busy: boolean
  message: { kind: 'ok' | 'error'; text: string } | null
  connect: () => Promise<void>
  syncNow: () => Promise<void>
  disconnect: () => Promise<void>
}

/** Google Classroom connection for the teacher dashboard. Calls onImported after any successful sync. */
export function useClassroomSync(onImported: () => void): ClassroomSync {
  const { profile, session, connectClassroom } = useAuth()
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<ClassroomSync['message']>(null)
  const [statusError, setStatusError] = useState(false)
  const started = useRef(false)

  /** Reads the connection status, with one quiet retry. Null if it couldn't be read. */
  const readStatus = useCallback(async (): Promise<Status | null> => {
    for (let i = 0; i < 2; i++) {
      const { data, error } = await supabase.rpc('classroom_status')
      if (!error) return (data as Status | null) ?? { connected: false, last_synced_at: null }
    }
    return null
  }, [])

  const call = useCallback(
    async (body: Record<string, unknown>, quiet = false) => {
      setBusy(true)
      if (!quiet) setMessage({ kind: 'ok', text: tx("Syncing with Google Classroom…") })
      const { data, error } = await invokeFn<FnResult>('classroom', body)
      setBusy(false)
      if (error || !data) {
        setMessage({ kind: 'error', text: tx("Google Classroom sync failed. {v0}", { v0: error?.message ?? '' }).trim() })
        return
      }
      if (!data.ok) {
        if (data.error === 'reconnect' || data.error === 'not_connected') {
          setStatus((s) => ({ last_synced_at: s?.last_synced_at ?? null, connected: false }))
          setMessage({ kind: 'error', text: tx("Google Classroom needs to be reconnected. Click Connect Google Classroom.") })
        } else if (data.error === 'wrong_account') {
          setMessage({ kind: 'error', text: tx("That was a different Google account. Click Connect again and pick {v0}.", { v0: profile?.email ?? 'the account you signed in with' }) })
        } else if (data.error === 'missing_scopes') {
          setMessage({ kind: 'error', text: tx("Google Classroom access was only partly approved. Click Connect again and tick every box on the Google screen.") })
        } else setMessage({ kind: 'error', text: tx("Google Classroom sync failed: {error}", { error: data.error }) })
        return
      }
      if (body.action === 'disconnect') {
        setStatus((s) => ({ last_synced_at: s?.last_synced_at ?? null, connected: false }))
        setMessage({ kind: 'ok', text: tx("Google Classroom disconnected.") })
        return
      }
      setStatus({ connected: true, last_synced_at: new Date().toISOString() })
      let text = txn(data.courses, 'Synced {n} class from Google Classroom.', 'Synced {n} classes from Google Classroom.') + ' ' + txn(data.students, '{n} student in total.', '{n} students in total.')
      if (data.removed) text += ' ' + txn(data.removed, 'Removed {n} student no longer in Classroom.', 'Removed {n} students no longer in Classroom.')
      if (data.hidden_emails)
        text += ' ' + txn(data.hidden_emails, "Google didn't share the email of {n} student, so they can't be matched yet. Ask your school's Google admin to allow sharing student emails with apps.", "Google didn't share the email of {n} students, so they can't be matched yet. Ask your school's Google admin to allow sharing student emails with apps.")
      if (data.skipped.length)
        text += ' ' + txn(data.skipped.length, 'Skipped {names}: another teacher already imported it.', 'Skipped {names}: another teacher already imported them.', { names: data.skipped.join(', ') })
      if (!quiet || data.created || data.newly_enrolled || data.removed || data.skipped.length) setMessage({ kind: 'ok', text })
      localStorage.setItem(ROSTER_SYNC_KEY, String(Date.now()))
      onImported()
      window.dispatchEvent(new Event(ROSTER_SYNC_EVENT))
    },
    [onImported, profile?.email],
  )

  // On load: finish a fresh connection. Regular syncs are RosterAutoSync's job.
  useEffect(() => {
    if (!profile || started.current) return
    started.current = true
    ;(async () => {
      const read = await readStatus()
      setStatusError(!read)
      if (read) setStatus(read)
      const intent = takeClassroomIntent('/teacher') && !!session?.provider_refresh_token
      if (params.get('classroom') === '1' || intent) {
        // Back from the Google consent screen: hand the refresh token to the server, which stores it and syncs.
        if (params.get('classroom')) setParams({}, { replace: true })
        const refresh = session?.provider_refresh_token
        if (!refresh) return setMessage({ kind: 'error', text: tx("Google didn't send back Classroom access. Try Connect again.") })
        // Refresh the Supabase session first: the new one has no Google tokens, so the Classroom refresh token
        // doesn't sit in this browser's localStorage (shared school computers, any future XSS) even if the tab
        // closes mid-call. The server keeps its own encrypted copy.
        await supabase.auth.refreshSession().catch(() => undefined)
        await call({ action: 'connect', refresh_token: refresh })
      }
    })()
  }, [profile, session, params, setParams, call, readStatus])

  const recheck = useCallback(async () => {
    const read = await readStatus()
    setStatusError(!read)
    if (read) setStatus(read)
  }, [readStatus])

  return {
    connected: status?.connected ?? null,
    lastSyncedAt: status?.last_synced_at ?? null,
    statusError,
    recheck,
    busy,
    message,
    connect: () => connectClassroom(),
    syncNow: () => call({ action: 'sync' }),
    disconnect: () => call({ action: 'disconnect' }),
  }
}

import { useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { StudentShell } from '../components/StudentShell'
import { readPrefs, savePrefs, THEMES, type Prefs } from '../lib/prefs'
import { LANGS, readLangPref, saveLangPref, tx } from '../i18n'

/** Student settings (beta item 3): reading and viewing options on this device, the signed-in account, sign out. */
export function StudentSettings() {
  const langPref = readLangPref()
  const { profile, signOut } = useAuth()
  const [prefs, setPrefs] = useState<Prefs>(() => readPrefs())
  const [saved, setSaved] = useState(false)
  const set = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    savePrefs(next)
    setSaved(true)
  }

  return (
    <StudentShell>
      <h1>{tx("Settings")}</h1>
      <p className="s-muted">{tx("These are saved on this device.")}</p>

      <section className="s-card" aria-labelledby="see-h">
        <h2 id="see-h">{tx("Reading and viewing")}</h2>
        <fieldset className="s-field">
          <legend>{tx("Theme")}</legend>
          {THEMES.map(([v, label]) => (
            <label key={v} className="s-choice">
              <input type="radio" name="theme" checked={prefs.theme === v} onChange={() => set({ theme: v })} />
              {label}
            </label>
          ))}
        </fieldset>
        <fieldset className="s-field">
          <legend>{tx("Language")}</legend>
          {LANGS.map(([v, label]) => (
            <label key={v} className="s-choice" lang={v === 'auto' ? undefined : v}>
              <input type="radio" name="lang" checked={langPref === v} onChange={() => saveLangPref(v)} />
              {v === 'auto' ? tx(label) : label}
            </label>
          ))}
        </fieldset>
        <fieldset className="s-field">
          <legend>{tx("Text size")}</legend>
          {(['normal', 'large', 'larger'] as const).map((v) => (
            <label key={v} className="s-choice">
              <input type="radio" name="text" checked={prefs.textSize === v} onChange={() => set({ textSize: v })} />
              {v === 'normal' ? tx("Normal") : v === 'large' ? tx("Large") : tx("Larger")}
            </label>
          ))}
        </fieldset>
        <label className="s-choice">
          <input type="checkbox" checked={prefs.contrast === 'high'} onChange={(e) => set({ contrast: e.target.checked ? 'high' : 'normal' })} />
          {tx("High contrast")}</label>
        <label className="s-choice">
          <input type="checkbox" checked={prefs.reduceMotion} onChange={(e) => set({ reduceMotion: e.target.checked })} />
          {tx("Reduce motion")}</label>
        <label className="s-choice">
          <input type="checkbox" checked={prefs.captions} onChange={(e) => set({ captions: e.target.checked })} />
          {tx("Turn on video captions when the video has them")}</label>
        <p className="s-muted" role="status" aria-live="polite">{saved ? 'Saved.' : ''}</p>
      </section>

      <section className="s-card" aria-labelledby="acct-h">
        <h2 id="acct-h">{tx("Account")}</h2>
        <p>
          {tx("Signed in with Google as ")}<b>{profile?.email}</b>.
        </p>
        <p className="s-muted">{tx("Wrong account? Sign out and sign in with your school account.")}</p>
        <button className="s-btn" onClick={signOut}>{tx("Sign out")}</button>
      </section>
    </StudentShell>
  )
}

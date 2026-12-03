import { useCallback, useEffect, useMemo, useState } from 'react'
import { StudentShell } from '../components/StudentShell'
import { Art, CharacterArt } from '../components/CharacterArt'
import {
  ANIMALS, ANIMAL_GROUPS, DEFAULT_PERSON, GLASSES, HAIR, HAIR_COLORS, HATS, MAX_CHARACTERS, MAX_NICKNAME, SHIRTS, SHOES, SHORTS, SKIN,
  animalSVG, characterLabel, characterSVG, isBadName, personSVG, randomPerson,
  type AnimalGroup, type CharacterLook, type Crop, type PartKey, type PersonLook,
} from '../lib/characterArt'
import { characterApi, characterError, downloadSize, fileSlug, svgToPng, type Character, type MyCharacters } from '../lib/characters'
import { tx } from '../i18n'
import '../characters.css'

type Part = { key: PartKey; label: string; names: readonly string[]; crop: Crop; swatches?: readonly string[] }

const PARTS: readonly Part[] = [
  { key: 'skin', label: tx('Skin'), names: SKIN.map((o) => o.n), crop: 'head', swatches: SKIN.map((o) => o.c) },
  { key: 'hair', label: tx('Hair'), names: HAIR.map((o) => o.n), crop: 'head' },
  { key: 'hairColor', label: tx('Hair color'), names: HAIR_COLORS.map((o) => o.n), crop: 'head', swatches: HAIR_COLORS.map((o) => o.c) },
  { key: 'hat', label: tx('Hats'), names: HATS.map((o) => o.n), crop: 'head' },
  { key: 'glasses', label: tx('Glasses'), names: GLASSES.map((o) => o.n), crop: 'head' },
  { key: 'shirt', label: tx('Shirts'), names: SHIRTS.map((o) => o.n), crop: 'top' },
  { key: 'shorts', label: tx('Shorts'), names: SHORTS.map((o) => o.n), crop: 'bottom' },
  { key: 'shoes', label: tx('Shoes'), names: SHOES.map((o) => o.n), crop: 'bottom' },
]

/** Student: pick one of 50 animals or build a person, name it, save up to 10, and play as one at a time. */
export function StudentCharacter() {
  const [tab, setTab] = useState<'animals' | 'build'>('animals')
  const [group, setGroup] = useState<AnimalGroup | 'all'>('all')
  const [partKey, setPartKey] = useState<PartKey>('hair')
  const [draft, setDraft] = useState<CharacterLook>({ kind: 'animal', look: { animal: 14 } })
  const [person, setPerson] = useState<PersonLook>(DEFAULT_PERSON)
  const [nickname, setNickname] = useState('')
  const [mine, setMine] = useState<MyCharacters | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const show = useCallback((c: Character) => {
    setDraft(c.kind === 'person' ? { kind: 'person', look: c.look } : { kind: 'animal', look: c.look })
    if (c.kind === 'person') setPerson(c.look)
    setTab(c.kind === 'person' ? 'build' : 'animals')
    setNickname(c.nickname)
  }, [])

  const load = useCallback(async (first = false) => {
    try {
      const m = await characterApi.mine()
      setMine(m)
      setLoadError(false)
      const active = m.characters.find((c) => c.id === m.active)
      if (first && active) show(active)
    } catch {
      setLoadError(true)
    }
  }, [show])

  useEffect(() => {
    void load(true)
  }, [load])

  const animalArt = useMemo(() => ANIMALS.map((_, i) => animalSVG(i)), [])
  const part = PARTS.find((p) => p.key === partKey)!
  const nickBad = nickname.trim() !== '' && isBadName(nickname)
  const count = mine?.characters.length ?? 0
  const full = count >= MAX_CHARACTERS

  const pickAnimal = (i: number) => {
    setDraft({ kind: 'animal', look: { animal: i } })
    setStatus(null)
  }
  const setPart = (key: PartKey, i: number) => {
    const p = { ...person, [key]: i }
    setPerson(p)
    setDraft({ kind: 'person', look: p })
    setStatus(null)
  }
  const openBuild = () => {
    setTab('build')
    setDraft({ kind: 'person', look: person })
  }
  const shuffle = () => {
    const p = randomPerson()
    setPerson(p)
    setDraft({ kind: 'person', look: p })
  }

  const save = async () => {
    const nick = nickname.trim()
    if (!nick) return setStatus({ kind: 'error', text: tx('Type a name for your character first.') })
    if (isBadName(nick)) return setStatus({ kind: 'error', text: tx("That name isn't allowed. Please choose a different one.") })
    if (full) return setStatus({ kind: 'error', text: tx('You have 10 characters already, the most allowed. Ask your teacher to remove one.') })
    setBusy(true)
    setStatus(null)
    try {
      await characterApi.save(nick, draft)
      await load()
      setStatus({ kind: 'ok', text: tx("Saved! You're now playing as this character.") })
    } catch (e) {
      setStatus({ kind: 'error', text: characterError(e as Error) })
    } finally {
      setBusy(false)
    }
  }

  const playAs = async (c: Character) => {
    show(c)
    if (c.id === mine?.active) return setStatus({ kind: 'ok', text: tx("You're already playing as this character.") })
    setBusy(true)
    try {
      await characterApi.choose(c.id)
      await load()
      setStatus({ kind: 'ok', text: tx("You're now playing as this character.") })
    } catch (e) {
      setStatus({ kind: 'error', text: characterError(e as Error) })
    } finally {
      setBusy(false)
    }
  }

  const download = async () => {
    const { w, h } = downloadSize(draft.kind)
    try {
      const png = await svgToPng(characterSVG(draft), w, h)
      const url = URL.createObjectURL(png)
      const a = document.createElement('a')
      a.href = url
      a.download = fileSlug(nickname.trim() || characterLabel(draft)) + '.png'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setStatus({ kind: 'error', text: tx("Couldn't make the picture. Try again.") })
    }
  }

  const shownName = nickname.trim() && !nickBad ? nickname.trim() : characterLabel(draft)

  return (
    <StudentShell>
      <h1>{tx('Choose your character')}</h1>
      <p className="s-muted">{tx('Pick an animal or build your own person, give it a name and save it. You can keep up to 10 and play as one at a time.')}</p>
      {loadError && <p className="s-alert" role="alert">{tx("Couldn't load your characters. Check your connection and refresh.")}</p>}

      <div className="ch-layout">
        <section className="s-card ch-card" aria-live="polite">
          <CharacterArt c={draft} className={'ch-stage' + (draft.kind === 'person' ? ' person' : '')} label={characterLabel(draft)} />
          <p className="ch-who">
            <strong>{shownName}</strong>
            <span className="s-muted">{shownName === characterLabel(draft) ? '' : characterLabel(draft)}</span>
          </p>
          <label className="ch-field">
            <span>{tx('Character name')}</span>
            <input value={nickname} maxLength={MAX_NICKNAME} aria-invalid={nickBad} autoComplete="off"
              placeholder={tx('Type a name')} onChange={(e) => { setNickname(e.target.value); setStatus(null) }} />
          </label>
          {nickBad && <p className="ch-bad">{tx("That name isn't allowed. Please choose a different one.")}</p>}
          <div className="ch-actions">
            <button className="s-btn primary" onClick={save} disabled={busy || mine === null}>{tx('Save character')}</button>
            <button className="s-btn" onClick={download}>{tx('Download picture')}</button>
          </div>
          {status && <p className={status.kind === 'error' ? 'ch-bad' : 's-muted'} role={status.kind === 'error' ? 'alert' : undefined}>{status.text}</p>}

          {Boolean(mine?.characters.length) && (
            <div className="ch-mine">
              <h2>{tx('My characters')} <span className="s-muted">{tx('{n} of {max} saved', { n: count, max: MAX_CHARACTERS })}</span></h2>
              <p className="s-muted small">{tx('Tap one to play as it.')}</p>
              <div className="ch-mine-grid">
                {mine!.characters.map((c) => {
                  const on = c.id === mine!.active
                  return (
                    <button key={c.id} className={'ch-mine-tile' + (on ? ' on' : '')} aria-pressed={on} disabled={busy}
                      title={on ? tx('Playing as this one') : tx('Play as this one')} onClick={() => playAs(c)}>
                      <CharacterArt c={c} />
                      <span>{c.nickname}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </section>

        <section className="ch-picker">
          <div className="ch-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'animals'} onClick={() => setTab('animals')}>{tx('Animals')}</button>
            <button role="tab" aria-selected={tab === 'build'} onClick={openBuild}>{tx('Build a person')}</button>
          </div>

          {tab === 'animals' ? (
            <>
              <div className="ch-chips">
                <button className="ch-chip" aria-pressed={group === 'all'} onClick={() => setGroup('all')}>{tx('All')}</button>
                {ANIMAL_GROUPS.map(([g, label]) => (
                  <button key={g} className="ch-chip" aria-pressed={group === g} onClick={() => setGroup(g)}>{label}</button>
                ))}
              </div>
              <div className="ch-grid">
                {ANIMALS.map((a, i) => (group === 'all' || a.g === group) && (
                  <button key={i} className="ch-tile" aria-pressed={draft.kind === 'animal' && draft.look.animal === i} onClick={() => pickAnimal(i)}>
                    <Art svg={animalArt[i]} />
                    <span>{a.n}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="ch-chips">
                {PARTS.map((p) => (
                  <button key={p.key} className="ch-chip" aria-pressed={partKey === p.key} onClick={() => setPartKey(p.key)}>{p.label}</button>
                ))}
              </div>
              {part.swatches ? (
                <div className="ch-swatches">
                  {part.swatches.map((c, i) => (
                    <button key={i} className="ch-swatch" aria-pressed={person[part.key] === i} onClick={() => setPart(part.key, i)}>
                      <i style={{ background: c }} />
                      <span>{part.names[i]}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="ch-grid">
                  {part.names.map((n, i) => (
                    <button key={i} className="ch-tile opt" aria-pressed={person[part.key] === i} onClick={() => setPart(part.key, i)}>
                      <Art svg={personSVG({ ...person, [part.key]: i }, part.crop)} />
                      <span>{n}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="row">
                <button className="s-btn" onClick={shuffle}>{tx('Shuffle outfit')}</button>
              </div>
            </>
          )}
        </section>
      </div>
    </StudentShell>
  )
}

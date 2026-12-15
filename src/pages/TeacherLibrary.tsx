import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { TeacherBar } from '../components/TeacherBar'
import { editPath, filterShared, libraryApi, type Library, type LibraryKind, type MyItem, type SharedItem } from '../lib/library'
import { tx, txn } from '../i18n'
import '../library.css'

// Teacher library: browse what other teachers published, copy it or join it; publish your own.

const errText = (e: unknown) => {
  const m = (e as Error)?.message ?? ''
  if (/fetch|network/i.test(m)) return tx("Couldn't reach Oasis. Check your Wi-Fi, then try again.")
  const t = tx(m)
  return t ? t[0].toUpperCase() + t.slice(1) : tx('Something went wrong. Try again.')
}

const kindLabel = (k: LibraryKind) => (k === 'lesson' ? tx('Lesson') : tx('Question set'))
const countLabel = (n: number) => txn(n, '{n} question', '{n} questions')

export function TeacherLibrary() {
  const navigate = useNavigate()
  const [lib, setLib] = useState<Library | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<LibraryKind | 'all'>('all')
  const [tab, setTab] = useState<'browse' | 'mine'>('browse')

  const load = useCallback(() => libraryApi.list().then(setLib, (e) => setError(errText(e))), [])
  useEffect(() => { void load() }, [load])

  const run = async (key: string, f: () => Promise<unknown>) => {
    setBusy(key)
    setError(null)
    try {
      await f()
      await load()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(null)
    }
  }

  const copy = (x: SharedItem) => {
    if (x.kind === 'lesson') return navigate(`/teacher/lessons/new?copy=${x.id}`)
    void run(`copy:${x.id}`, async () => navigate(editPath('set', await libraryApi.copySet(x.id))))
  }

  const shown = useMemo(() => filterShared(lib?.shared ?? [], query, kind), [lib, query, kind])

  return (
    <main className="page wide">
      <TeacherBar />
      <div className="dash-head">
        <div>
          <h1>{tx('Teacher library')}</h1>
          <p className="muted">{tx('Lessons and question sets other teachers have shared. Copy one to make it yours, or join it to build it together.')}</p>
        </div>
      </div>
      <nav className="lib-tabs" aria-label={tx('Library')}>
        <button className={tab === 'browse' ? 'on' : ''} aria-pressed={tab === 'browse'} onClick={() => setTab('browse')}>{tx('Browse')}</button>
        <button className={tab === 'mine' ? 'on' : ''} aria-pressed={tab === 'mine'} onClick={() => setTab('mine')}>{tx('Share your work')}</button>
      </nav>
      {error && <p className="error" role="alert">{error}</p>}
      {!lib && !error && <p className="muted">{tx('Loading…')}</p>}

      {lib && tab === 'browse' && (
        <>
          {lib.joined.length > 0 && (
            <section className="card stack">
              <h2>{tx("Projects you've joined")}</h2>
              <ul className="lib-joined">
                {lib.joined.map((x) => (
                  <li key={x.kind + x.id} className="row">
                    <span className={`lib-kind ${x.kind}`}>{kindLabel(x.kind)}</span>
                    <strong className="grow">{x.title}</strong>
                    <span className="muted small">{tx('with {name}', { name: x.owner })}</span>
                    <Link className="button primary small" to={editPath(x.kind, x.id)}>{tx('Open')}</Link>
                    <button className="small" disabled={busy !== null} onClick={() => run(`leave:${x.id}`, () => libraryApi.leave(x.kind, x.id))}>{tx('Leave')}</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="row lib-filters">
            <input className="text grow" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx('Search by title, subject or teacher')} aria-label={tx('Search the library')} />
            <select value={kind} onChange={(e) => setKind(e.target.value as LibraryKind | 'all')} aria-label={tx('Show')}>
              <option value="all">{tx('Lessons and question sets')}</option>
              <option value="lesson">{tx('Lessons')}</option>
              <option value="set">{tx('Question sets')}</option>
            </select>
          </div>
          {shown.length === 0 ? (
            <p className="muted">{lib.shared.length ? tx('Nothing matches that search.') : tx("No one has shared anything yet. Be the first: open Share your work.")}</p>
          ) : (
            <ul className="lib-grid">
              {shown.map((x) => (
                <li key={x.kind + x.id} className="lib-item">
                  {x.youtube_id
                    ? <img className="lib-thumb" src={`https://i.ytimg.com/vi/${x.youtube_id}/mqdefault.jpg`} alt="" loading="lazy" />
                    : <div className={`lib-thumb ${x.kind}`} aria-hidden="true">{x.kind === 'set' ? '?' : '▶'}</div>}
                  <div className="lib-body">
                    <span className={`lib-kind ${x.kind}`}>{kindLabel(x.kind)}</span>
                    <strong>{x.title}</strong>
                    <span className="muted small">
                      {x.owner}{x.subject && <> · {x.subject}</>} · {countLabel(x.count)}
                      {x.editors > 0 && <> · {txn(x.editors, '{n} co-editor', '{n} co-editors')}</>}
                    </span>
                  </div>
                  <div className="row lib-actions">
                    <button className="small" disabled={busy !== null} onClick={() => copy(x)}>{busy === `copy:${x.id}` ? tx('Copying…') : tx('Copy to mine')}</button>
                    {x.joined
                      ? <Link className="button primary small" to={editPath(x.kind, x.id)}>{tx('Open')}</Link>
                      : x.allow_join && (
                        <button className="primary small" disabled={busy !== null} onClick={() => run(`join:${x.id}`, () => libraryApi.join(x.kind, x.id))}>
                          {busy === `join:${x.id}` ? tx('Joining…') : tx('Join')}
                        </button>
                      )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="muted small">{tx("Joining lets you edit the lesson or set together with the teacher who made it, and assign or host it with your own classes. Teachers never see each other's students or results.")}</p>
        </>
      )}

      {lib && tab === 'mine' && (
        <section className="stack">
          <p className="muted">{tx('Share a lesson or question set so other teachers can find it. Your name is shown with it. Student work is never shared.')}</p>
          {lib.mine.length === 0 ? <p className="muted">{tx('Make a lesson or a question set first.')}</p> : (
            <ul className="cards">
              {lib.mine.map((x) => <MineRow key={x.kind + x.id} item={x} busy={busy} run={run} />)}
            </ul>
          )}
        </section>
      )}
    </main>
  )
}

function MineRow({ item: x, busy, run }: { item: MyItem; busy: string | null; run: (key: string, f: () => Promise<unknown>) => Promise<void> }) {
  const set = (shared: boolean, join: boolean) => run(`pub:${x.id}`, () => libraryApi.publish(x.kind, x.id, shared, join))
  return (
    <li className="stack lib-mine">
      <div className="row">
        <span className={`lib-kind ${x.kind}`}>{kindLabel(x.kind)}</span>
        <strong className="grow">{x.title}</strong>
        <span className="muted small">{countLabel(x.count)}</span>
      </div>
      <div className="row">
        <label className="check">
          <input type="checkbox" checked={x.shared} disabled={busy !== null} onChange={(e) => set(e.target.checked, x.allow_join)} />
          {tx('Share in the library')}
        </label>
        <label className="check">
          <input type="checkbox" checked={x.allow_join} disabled={busy !== null || !x.shared} onChange={(e) => set(true, e.target.checked)} />
          {tx('Let teachers join as co-editors')}
        </label>
      </div>
      {x.editors.length > 0 && (
        <div className="row">
          <span className="muted small">{tx('Co-editors:')}</span>
          {x.editors.map((t) => (
            <span key={t.id} className="lib-editor">
              {t.name}
              <button className="link small" disabled={busy !== null} aria-label={tx('Remove {name}', { name: t.name })}
                onClick={() => run(`rm:${x.id}:${t.id}`, () => libraryApi.removeEditor(x.kind, x.id, t.id))}>{tx('Remove')}</button>
            </span>
          ))}
        </div>
      )}
    </li>
  )
}

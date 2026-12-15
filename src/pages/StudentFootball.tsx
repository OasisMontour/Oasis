import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { StudentShell } from '../components/StudentShell'
import { GameUnlockCard } from '../components/GameUnlock'
import { supabase } from '../lib/supabase'
import type { GameUnlock } from '../lib/games'
import {
  applyPlay, buyUpgrade, CUP_WINS_NEEDED, DRIVES_PER_GAME, endDrive, fieldGoalChance, fieldGoalDistance, finishGame, gameOver,
  MAX_LEVEL, newSave, OPPONENTS, CUP_OPPONENT, opponentFor, parseSave, ratings, SEASON_WEEKS, startGame, startNextSeason,
  TEAM_COLORS, UPGRADES, upgradeCost, wins, type Save, type UpgradeKey,
} from '../lib/football'
import { dealCards, FIELD_WIDTH, qbRun, startPlay, step, throwTo, type PlayCard, type PlayState } from '../lib/footballEngine'
import { tx, txn } from '../i18n'
import '../football.css'

// Dune League Football: an original arcade football game, unlocked by the learn-first rule. Rules in
// lib/football.ts, the live play in lib/footballEngine.ts. The save goes to the server after every play.

const PLAY_NAMES: Record<string, () => string> = {
  sandstorm: () => tx('Sandstorm'),
  mirage: () => tx('Mirage'),
  oasis_out: () => tx('Oasis Out'),
  dune_deep: () => tx('Dune Deep'),
  camel_screen: () => tx('Camel Screen'),
  cactus_cross: () => tx('Cactus Cross'),
  qb_dash: () => tx('QB Dash'),
}

const UPGRADE_TEXT: Record<UpgradeKey, () => [string, string]> = {
  arm: () => [tx('Arm'), tx('Faster throws, harder to break up.')],
  hands: () => [tx('Hands'), tx('Receivers catch balls a little off target.')],
  speed: () => [tx('Speed'), tx('Everyone runs faster with the ball.')],
  line: () => [tx('Line'), tx('More time before the rusher gets to you.')],
  defense: () => [tx('Defense'), tx('The other team scores less often.')],
  kick: () => [tx('Kicker'), tx('Longer, surer field goals.')],
}

function eventText(code: string, opp: string): string {
  switch (code) {
    case 'td': return tx('Touchdown! +7')
    case 'fg': return tx('Field goal is good! +3')
    case 'fgmiss': return tx('Field goal missed.')
    case 'punt': return tx('You punted.')
    case 'int': return tx('Intercepted.')
    case 'downs': return tx('Turnover on downs.')
    case 'safety': return tx('Safety.')
    case 'opp7': return tx('{team} scored a touchdown.', { team: opp })
    case 'opp3': return tx('{team} kicked a field goal.', { team: opp })
    case 'opp0': return tx('Your defense held {team} scoreless.', { team: opp })
    default: return ''
  }
}

function weekName(w: number) {
  return w >= SEASON_WEEKS ? tx('Oasis Cup final') : tx('Week {n}', { n: w + 1 })
}

// ---------------------------------------------------------------- saving

type SaveStatus = 'saved' | 'saving' | 'offline'
const LOCAL_KEY = 'oasis.football.backup'

function useFootballSave() {
  const [loaded, setLoaded] = useState<{ unlock: GameUnlock; save: Save | null } | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const pending = useRef<Save | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    supabase.rpc('football_state').then(({ data, error }) => {
      if (error || !data) return setLoadError(true)
      const server = parseSave(data.save)
      // A save that never reached the server (offline) is newer than the server's: keep it.
      let local: Save | null = null
      try {
        local = parseSave(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null'))
      } catch {
        local = null
      }
      setLoaded({ unlock: data.unlock as GameUnlock, save: local ?? server })
      if (local) pending.current = local
    })
  }, [])

  const flush = useCallback(async () => {
    const s = pending.current
    if (!s) return
    setStatus('saving')
    const { error } = await supabase.rpc('football_save', { p_data: s })
    if (error) {
      setStatus('offline')
      timer.current = window.setTimeout(flush, 8000)
      return
    }
    if (pending.current === s) {
      pending.current = null
      localStorage.removeItem(LOCAL_KEY)
    }
    setStatus('saved')
  }, [])

  const save = useCallback(
    (s: Save) => {
      pending.current = s
      try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(s))
      } catch {
        // storage full or blocked: the server save still runs
      }
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(flush, 400)
    },
    [flush],
  )

  useEffect(() => () => {
    window.clearTimeout(timer.current)
    void flush()
  }, [flush])

  return { loaded, loadError, status, save }
}

// ---------------------------------------------------------------- page

export function StudentFootball() {
  const { loaded, loadError, status, save: persist } = useFootballSave()
  const [save, setSave] = useState<Save | null>(null)
  const [screen, setScreen] = useState<'hub' | 'game'>('hub')

  useEffect(() => {
    if (loaded?.save) {
      setSave(loaded.save)
      if (loaded.save.game) setScreen('game')
    }
  }, [loaded])

  const update = (s: Save) => {
    setSave(s)
    persist(s)
  }

  if (loadError)
    return (
      <StudentShell>
        <p className="s-alert" role="alert">{tx("Couldn't load Dune League Football. Check your Wi-Fi and refresh.")}</p>
      </StudentShell>
    )
  if (!loaded)
    return (
      <StudentShell>
        <p className="s-muted">{tx('Loading…')}</p>
      </StudentShell>
    )

  return (
    <StudentShell>
      <div className="fb">
        <header className="fb-title">
          <p className="fb-eyebrow">{tx('Oasis arcade')}</p>
          <h1>Dune League Football</h1>
          {save && <SaveBadge status={status} />}
        </header>
        {!loaded.unlock.unlocked ? (
          <>
            <GameUnlockCard state={loaded.unlock} />
            {save && <p className="s-muted">{tx('{team} will be waiting for you.', { team: save.team.name })}</p>}
          </>
        ) : !save ? (
          <NewTeam onCreate={(name, color) => update(newSave(name, color))} />
        ) : screen === 'game' && save.game ? (
          <GameScreen save={save} onChange={update} onExit={() => setScreen('hub')} />
        ) : (
          <Hub save={save} onChange={update} onPlay={() => { if (!save.game) update(startGame(save)); setScreen('game') }}
            onReset={async () => {
              await supabase.rpc('football_reset')
              localStorage.removeItem(LOCAL_KEY)
              setSave(null)
            }} />
        )}
      </div>
    </StudentShell>
  )
}

function SaveBadge({ status }: { status: SaveStatus }) {
  const text = status === 'saved' ? tx('Saved') : status === 'saving' ? tx('Saving…') : tx('Offline: saved on this device, will retry')
  return <span className={`fb-save ${status}`} role="status">{text}</span>
}

// ---------------------------------------------------------------- new team

function NewTeam({ onCreate }: { onCreate: (name: string, color: string) => void }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(TEAM_COLORS[0])
  return (
    <section className="fb-panel fb-new">
      <h2>{tx('Start your team')}</h2>
      <p className="fb-muted">{tx('Name your team and pick its color. You play a season against the eight teams of the Dune League. Win five to reach the Oasis Cup.')}</p>
      <label className="fb-field">
        <span>{tx('Team name')}</span>
        <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Oasis Oryx" />
      </label>
      <div className="fb-colors" role="radiogroup" aria-label={tx('Team color')}>
        {TEAM_COLORS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={c} className="fb-swatch" style={{ background: c }} onClick={() => setColor(c)} />
        ))}
      </div>
      <div className="fb-preview" style={{ ['--team' as string]: color }}>
        <span className="fb-helmet" aria-hidden="true" />
        <strong>{name.trim() || 'Oasis Oryx'}</strong>
      </div>
      <button className="fb-cta" onClick={() => onCreate(name, color)}>{tx('Create team')}</button>
    </section>
  )
}

// ---------------------------------------------------------------- hub

function Hub({ save, onChange, onPlay, onReset }: { save: Save; onChange: (s: Save) => void; onPlay: () => void; onReset: () => void }) {
  const [confirmReset, setConfirmReset] = useState(false)
  const seasonOver = save.week > SEASON_WEEKS
  const opp = seasonOver ? null : opponentFor(save)
  const w = wins(save)
  const schedule = [...OPPONENTS.map((o, i) => ({ ...o, week: i })), { ...CUP_OPPONENT, week: SEASON_WEEKS }]
  return (
    <div className="fb-hub">
      <section className="fb-panel fb-team" style={{ ['--team' as string]: save.team.color }}>
        <span className="fb-helmet big" aria-hidden="true" />
        <div>
          <h2>{save.team.name}</h2>
          <p className="fb-muted">
            {tx('Season {year}', { year: save.year })} · {tx('{w}–{l}', { w, l: save.results.length - w })}
            {save.cups > 0 && <> · 🏆 ×{save.cups}</>}
          </p>
        </div>
        <div className="fb-coins" aria-label={tx('Coins')}>
          <span aria-hidden="true">◎</span> {save.coins.toLocaleString()}
        </div>
      </section>

      <section className="fb-panel fb-next">
        {save.game ? (
          <>
            <p className="fb-eyebrow">{weekName(save.game.week)}</p>
            <h2>{tx('Game in progress')}</h2>
            <p className="fb-score-line">{save.team.name} {save.game.me} – {save.game.them} {opponentFor({ week: save.game.week, year: save.year }).name}</p>
            <button className="fb-cta" onClick={onPlay}>{tx('Resume game')}</button>
          </>
        ) : seasonOver ? (
          <>
            <h2>{tx('Season {year} is over', { year: save.year })}</h2>
            <p className="fb-muted">
              {w >= CUP_WINS_NEEDED ? tx('You reached the Oasis Cup.') : tx('Win {n} games next season to reach the Oasis Cup.', { n: CUP_WINS_NEEDED })}{' '}
              {tx('The league gets a little tougher every season.')}
            </p>
            <button className="fb-cta" onClick={() => onChange(startNextSeason(save))}>{tx('Start season {year}', { year: save.year + 1 })}</button>
          </>
        ) : (
          <>
            <p className="fb-eyebrow">{weekName(save.week)}</p>
            <h2>{tx('Next: {team}', { team: opp!.name })}</h2>
            <p className="fb-muted">{tx('{n} drives each. Score more than they do.', { n: DRIVES_PER_GAME })}</p>
            <button className="fb-cta" onClick={onPlay}>{tx('Play')}</button>
          </>
        )}
      </section>

      <section className="fb-panel">
        <h2>{tx('Schedule')}</h2>
        <ol className="fb-schedule">
          {schedule.map((o) => {
            const r = save.results.find((x) => x.week === o.week)
            const cup = o.week >= SEASON_WEEKS
            return (
              <li key={o.week} className={`${r ? (r.me > r.them ? 'won' : 'lost') : ''} ${o.week === save.week && !seasonOver ? 'next' : ''} ${cup ? 'cup' : ''}`}>
                <span className="fb-dot" style={{ background: o.color }} aria-hidden="true" />
                <span className="grow">{cup ? `🏆 ${o.name}` : o.name}</span>
                <span className="fb-muted">{r ? `${r.me}–${r.them}` : cup ? tx('{n} wins to qualify', { n: CUP_WINS_NEEDED }) : ''}</span>
              </li>
            )
          })}
        </ol>
      </section>

      <section className="fb-panel">
        <h2>{tx('Training camp')}</h2>
        <p className="fb-muted">{tx('Spend coins from your games on upgrades. A win pays 100, a loss 30, and every touchdown 10 more.')}</p>
        <ul className="fb-upgrades">
          {UPGRADES.map((k) => {
            const lvl = save.upgrades[k]
            const cost = upgradeCost(lvl)
            const [name, what] = UPGRADE_TEXT[k]()
            return (
              <li key={k}>
                <div className="grow">
                  <strong>{name}</strong>
                  <span className="fb-pips" aria-label={tx('Level {n} of {max}', { n: lvl, max: MAX_LEVEL })}>
                    {Array.from({ length: MAX_LEVEL }, (_, i) => <i key={i} className={i < lvl ? 'on' : ''} />)}
                  </span>
                  <span className="fb-muted small">{what}</span>
                </div>
                <button className="fb-buy" disabled={lvl >= MAX_LEVEL || save.coins < cost || Boolean(save.game)}
                  onClick={() => { const b = buyUpgrade(save, k); if (b) onChange(b) }}>
                  {lvl >= MAX_LEVEL ? tx('Max') : `◎ ${cost}`}
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="fb-panel fb-stats">
        <h2>{tx('Career')}</h2>
        <dl>
          <div><dt>{tx('Games')}</dt><dd>{save.stats.games}</dd></div>
          <div><dt>{tx('Wins')}</dt><dd>{save.stats.wins}</dd></div>
          <div><dt>{tx('Touchdowns')}</dt><dd>{save.stats.tds}</dd></div>
          <div><dt>{tx('Catches')}</dt><dd>{save.stats.catches}</dd></div>
          <div><dt>{tx('Yards')}</dt><dd>{save.stats.yards}</dd></div>
        </dl>
        {confirmReset ? (
          <p className="row">
            {tx('Delete this team and start over?')}
            <button className="fb-buy danger" onClick={onReset}>{tx('Delete team')}</button>
            <button className="fb-buy" onClick={() => setConfirmReset(false)}>{tx('Cancel')}</button>
          </p>
        ) : (
          <button className="fb-link" onClick={() => setConfirmReset(true)}>{tx('Start over with a new team')}</button>
        )}
      </section>
      <p><Link to="/student/games">{tx('← Games')}</Link></p>
    </div>
  )
}

// ---------------------------------------------------------------- game

type Stage = { kind: 'call'; cards: PlayCard[] } | { kind: 'play' } | { kind: 'result'; text: string; big: boolean } | { kind: 'final' }

function GameScreen({ save, onChange, onExit }: { save: Save; onChange: (s: Save) => void; onExit: () => void }) {
  const g = save.game!
  const opp = opponentFor({ week: g.week, year: save.year })
  const r = ratings(save.upgrades)
  const rand = useRef(Math.random)
  const [stage, setStage] = useState<Stage>(() => (gameOver(g) ? { kind: 'final' } : { kind: 'call', cards: dealCards(rand.current) }))
  const play = useRef<PlayState | null>(null)
  const tdsThisGame = useRef(g.log.filter((x) => x === 'td').length)
  const fx = useRef<Fx>({ shake: 0, confetti: [], popups: [] })

  const nextDown = (s: Save) => {
    if (s.game && gameOver(s.game)) setStage({ kind: 'final' })
    else setStage({ kind: 'call', cards: dealCards(rand.current) })
  }

  const finishDrive = (points: number, event: string) => {
    const s = endDrive(save, points, event, rand.current)
    onChange(s)
    const last = s.game!.log.slice(-2)
    setStage({ kind: 'result', text: last.map((c) => eventText(c, opp.name)).join(' '), big: event === 'td' || event === 'fg' })
  }

  const onPlayOver = (p: PlayState) => {
    const o = p.outcome!
    const res = applyPlay(g.drive, o)
    const yards = o.kind === 'gain' || o.kind === 'td' ? o.yards : 0
    const caught = p.carrier !== null && p.carrier !== 'qb'
    const stats = { ...save.stats, yards: save.stats.yards + Math.max(0, yards), catches: save.stats.catches + (caught ? 1 : 0), tds: save.stats.tds + (res.event === 'td' ? 1 : 0) }
    const withStats = { ...save, stats }
    if (res.event === 'td') {
      tdsThisGame.current++
      burst(fx.current, save.team.color)
      onChange(withStats)
      finishDriveFrom(withStats, 7, 'td')
      return
    }
    if (res.drive === null) {
      onChange(withStats)
      finishDriveFrom(withStats, 0, res.event)
      return
    }
    const s = { ...withStats, game: { ...g, drive: res.drive } }
    onChange(s)
    const text = o.kind === 'incomplete'
      ? p.events.includes('breakup') ? tx('Broken up!') : tx('Incomplete.')
      : yards < 0 ? tx('Sacked for a loss of {n}.', { n: -yards })
      : res.event === 'first' ? txn(yards, '{n} yard. First down!', '{n} yards. First down!')
      : txn(yards, '{n} yard.', '{n} yards.')
    setStage({ kind: 'result', text, big: res.event === 'first' })
  }

  // endDrive needs the latest save (with this play's stats), not the one this render closed over.
  const finishDriveFrom = (base: Save, points: number, event: string) => {
    const s = endDrive(base, points, event, rand.current)
    onChange(s)
    const last = s.game!.log.slice(-2)
    setStage({ kind: 'result', text: last.map((c) => eventText(c, opp.name)).join(' '), big: event === 'td' || event === 'fg' })
  }

  const callPlay = (card: PlayCard) => {
    play.current = startPlay(g.drive.los, card, r, opp.strength, rand.current)
    if (card.runFirst) qbRun(play.current)
    setStage({ kind: 'play' })
    beep(520, 0.08)
  }

  const kick = () => {
    const made = rand.current() < fieldGoalChance(g.drive.los, save.upgrades.kick)
    if (made) burst(fx.current, save.team.color)
    finishDrive(made ? 3 : 0, made ? 'fg' : 'fgmiss')
  }

  if (stage.kind === 'final') {
    const won = g.me > g.them
    return (
      <section className={`fb-panel fb-final ${won ? 'won' : 'lost'}`}>
        <p className="fb-eyebrow">{weekName(g.week)}</p>
        <h2>{won ? (g.week >= SEASON_WEEKS ? tx('Oasis Cup champions!') : tx('You win!')) : tx('{team} win this one.', { team: opp.name })}</h2>
        <p className="fb-big-score">{g.me} – {g.them}</p>
        <button className="fb-cta" onClick={() => { onChange(finishGame(save, tdsThisGame.current)); onExit() }}>{tx('Collect coins and continue')}</button>
      </section>
    )
  }

  const fourth = g.drive.down === 4
  const fgPct = Math.round(fieldGoalChance(g.drive.los, save.upgrades.kick) * 100)

  return (
    <div className="fb-game">
      <Scoreboard save={save} oppName={opp.name} oppColor={opp.color} />
      <Field playRef={play} fx={fx} los={g.drive.los} toGo={g.drive.toGo} team={save.team.color} opp={opp.color} teamName={save.team.name}
        active={stage.kind === 'play'} onOver={onPlayOver} />
      <div className="fb-controls" aria-live="polite">
        {stage.kind === 'call' && (
          <>
            <p className="fb-muted small">{tx('Pick a play. Then tap a receiver to throw to them, or press Run to keep it. Steer with ← → or by touching left or right of the runner.')}</p>
            <div className="fb-cards">
              {stage.cards.map((c) => (
                <button key={c.id} className="fb-card" onClick={() => callPlay(c)}>
                  <PlayDiagram card={c} />
                  <strong>{PLAY_NAMES[c.id]?.() ?? c.id}</strong>
                </button>
              ))}
            </div>
            {fourth && (
              <div className="row">
                <button className="fb-buy" disabled={fgPct === 0} onClick={kick}>
                  {tx('Kick a {d}-yard field goal ({p}%)', { d: fieldGoalDistance(g.drive.los), p: fgPct })}
                </button>
                <button className="fb-buy" onClick={() => finishDrive(0, 'punt')}>{tx('Punt')}</button>
              </div>
            )}
          </>
        )}
        {stage.kind === 'play' && <PlayButtons playRef={play} />}
        {stage.kind === 'result' && (
          <div className={`fb-result ${stage.big ? 'big' : ''}`}>
            <p>{stage.text}</p>
            <button className="fb-cta" autoFocus onClick={() => nextDown(save)}>{tx('Next')}</button>
          </div>
        )}
        <button className="fb-link" onClick={onExit}>{tx('Pause and go back')}</button>
      </div>
    </div>
  )
}

function Scoreboard({ save, oppName, oppColor }: { save: Save; oppName: string; oppColor: string }) {
  const g = save.game!
  const d = g.drive
  const ord = [tx('1st'), tx('2nd'), tx('3rd'), tx('4th')][d.down - 1]
  const spot = d.los <= 50 ? tx('own {n}', { n: d.los }) : tx('their {n}', { n: 100 - d.los })
  const drive = Math.min(g.drivesDone + 1, DRIVES_PER_GAME)
  return (
    <div className="fb-scoreboard">
      <div className="fb-side" style={{ ['--team' as string]: save.team.color }}>
        <span className="fb-name">{save.team.name}</span>
        <span className="fb-num">{g.me}</span>
      </div>
      <div className="fb-mid">
        <span>{g.drivesDone >= DRIVES_PER_GAME ? tx('Overtime') : tx('Drive {n} of {total}', { n: drive, total: DRIVES_PER_GAME })}</span>
        <strong>{tx('{down} & {togo}', { down: ord, togo: d.los + d.toGo >= 100 ? tx('goal') : d.toGo })}</strong>
        <span>{tx('Ball on {spot}', { spot })}</span>
      </div>
      <div className="fb-side them" style={{ ['--team' as string]: oppColor }}>
        <span className="fb-num">{g.them}</span>
        <span className="fb-name">{oppName}</span>
      </div>
    </div>
  )
}

function PlayButtons({ playRef }: { playRef: React.RefObject<PlayState | null> }) {
  const [, force] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => force((n) => n + 1), 150)
    return () => window.clearInterval(t)
  }, [])
  const p = playRef.current
  if (!p || p.phase !== 'drop') return <p className="fb-muted small">{p?.phase === 'run' ? tx('Run! Steer with ← → or touch either side.') : ''}</p>
  return (
    <div className="row fb-throws">
      {[0, 1, 2].map((i) => (
        <button key={i} className="fb-buy" onClick={() => throwTo(p, i)}>{tx('Throw to {n}', { n: i + 1 })}</button>
      ))}
      <button className="fb-buy run" onClick={() => qbRun(p)}>{tx('Run')}</button>
    </div>
  )
}

function PlayDiagram({ card }: { card: PlayCard }) {
  const xs = [9, FIELD_WIDTH / 2, FIELD_WIDTH - 9]
  return (
    <svg viewBox="0 -28 54 34" className="fb-diagram" aria-hidden="true">
      <line x1="0" y1="0" x2="54" y2="0" />
      {card.routes.map((route, i) => {
        const pts = [{ x: xs[i], y: 0 }, ...route.map((w) => ({ x: xs[i] + w.x, y: w.y }))]
        return (
          <g key={i}>
            <polyline points={pts.map((p) => `${p.x},${-p.y}`).join(' ')} />
            <circle cx={xs[i]} cy={0} r={1.6} />
          </g>
        )
      })}
      {card.runFirst && <path d="M27 3 L27 -16 M24 -13 L27 -16 L30 -13" />}
    </svg>
  )
}

// ---------------------------------------------------------------- field (canvas)

type Particle = { x: number; y: number; vx: number; vy: number; c: string; life: number }
type Fx = { shake: number; confetti: Particle[]; popups: { text: string; y: number; life: number }[] }

function burst(fx: Fx, color: string) {
  const colors = [color, '#ffd36b', '#ffffff', '#ff8a5b']
  for (let i = 0; i < 90; i++)
    fx.confetti.push({ x: 0.5, y: 0.35, vx: (Math.random() - 0.5) * 0.9, vy: -Math.random() * 0.9, c: colors[i % colors.length], life: 1.6 + Math.random() })
  beep(660, 0.12, 0.05)
  beep(880, 0.18, 0.18)
}

let audio: AudioContext | null = null
function beep(freq: number, dur: number, delay = 0) {
  try {
    if (localStorage.getItem('oasis.football.mute') === '1') return
    audio ??= new AudioContext()
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.type = 'triangle'
    o.frequency.value = freq
    const t = audio.currentTime + delay
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(audio.destination)
    o.start(t)
    o.stop(t + dur + 0.02)
  } catch {
    // no audio: fine
  }
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function Field(props: {
  playRef: React.MutableRefObject<PlayState | null>
  fx: React.MutableRefObject<Fx>
  los: number
  toGo: number
  team: string
  opp: string
  teamName: string
  active: boolean
  onOver: (p: PlayState) => void
}) {
  const { playRef, fx, active } = props
  const canvas = useRef<HTMLCanvasElement>(null)
  const steer = useRef(0)
  const keys = useRef({ left: false, right: false })
  const pointerSteer = useRef<number | null>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const p = playRef.current
      if (e.key === 'ArrowLeft' || e.key === 'a') keys.current.left = true
      else if (e.key === 'ArrowRight' || e.key === 'd') keys.current.right = true
      else if (p && ['1', '2', '3'].includes(e.key)) throwTo(p, Number(e.key) - 1)
      else if (p && (e.key === ' ' || e.key === 'r')) qbRun(p)
      else return
      e.preventDefault()
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') keys.current.left = false
      if (e.key === 'ArrowRight' || e.key === 'd') keys.current.right = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [playRef])

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let reported: PlayState | null = null
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const p = playRef.current
      const L = latest.current
      if (p && L.active && p.phase !== 'over') {
        const k = keys.current
        steer.current = pointerSteer.current ?? (k.left ? -1 : 0) + (k.right ? 1 : 0)
        step(p, dt, steer.current, Math.random)
        if (p.events.includes('catch')) beep(740, 0.07)
        if (p.events.includes('tackle') || p.events.includes('sack')) {
          if (!reducedMotion()) fx.current.shake = 0.25
          beep(160, 0.12)
        }
      }
      if (p && L.active && p.phase === 'over' && reported !== p) {
        reported = p
        window.setTimeout(() => L.onOver(p), 450)
      }
      draw(canvas.current, p, L, fx.current, dt)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playRef, fx])

  const toField = (e: RPointerEvent<HTMLCanvasElement>) => {
    const c = canvas.current!
    const rect = c.getBoundingClientRect()
    const scale = rect.width / FIELD_WIDTH
    const p = playRef.current
    const top = viewTop(p, latest.current.los)
    return { x: (e.clientX - rect.left) / scale, y: top - (e.clientY - rect.top) / scale }
  }

  const onPointerDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    const p = playRef.current
    if (!p || !active) return
    const f = toField(e)
    if (p.phase === 'drop') {
      let best = -1
      let bd = 4
      p.receivers.forEach((rc, i) => {
        const d = Math.hypot(rc.p.x - f.x, rc.p.y - f.y)
        if (d < bd) { bd = d; best = i }
      })
      if (best >= 0) throwTo(p, best)
    } else if (p.phase === 'run') {
      e.currentTarget.setPointerCapture(e.pointerId)
      steerFrom(f.x)
    }
  }
  const steerFrom = (x: number) => {
    const p = playRef.current
    if (!p || p.carrier === null) return
    const cx = p.carrier === 'qb' ? p.qb.x : p.receivers[p.carrier].p.x
    pointerSteer.current = Math.max(-1, Math.min(1, (x - cx) / 4))
  }

  return (
    <canvas
      ref={canvas}
      className="fb-canvas"
      width={540}
      height={620}
      role="img"
      aria-label={tx('The field. Your receivers are numbered 1 to 3.')}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => { if (pointerSteer.current !== null) steerFrom(toField(e).x) }}
      onPointerUp={() => { pointerSteer.current = null }}
      onPointerCancel={() => { pointerSteer.current = null }}
    />
  )
}

/** The field shows about 46 yards: a little behind the line, more ahead. It follows the runner. */
const VIEW_YARDS = 54
function viewTop(p: PlayState | null, los: number): number {
  let focus = los
  if (p?.phase === 'run' && p.carrier !== null) focus = p.carrier === 'qb' ? p.qb.y : p.receivers[p.carrier].p.y
  if (p?.phase === 'air' && p.ball) focus = p.ball.from.y + (p.ball.to.y - p.ball.from.y) * Math.min(1, p.ball.t / p.ball.dur)
  return Math.min(110, Math.max(focus + 38, los + 38))
}

function draw(c: HTMLCanvasElement | null, p: PlayState | null, L: { los: number; toGo: number; team: string; opp: string; teamName: string }, fx: Fx, dt: number) {
  if (!c) return
  const ctx = c.getContext('2d')
  if (!ctx) return
  const W = c.width
  const H = c.height
  const s = W / FIELD_WIDTH // pixels per yard
  const top = viewTop(p, L.los)
  const Y = (y: number) => (top - y) * s
  const X = (x: number) => x * s

  ctx.save()
  if (fx.shake > 0) {
    fx.shake = Math.max(0, fx.shake - dt)
    ctx.translate((Math.random() - 0.5) * 10 * fx.shake * 4, (Math.random() - 0.5) * 10 * fx.shake * 4)
  }

  // Turf: alternating 5-yard bands, warmed by a sunset glow from the far end.
  for (let y = Math.floor((top - VIEW_YARDS) / 5) * 5; y < top + 5; y += 5) {
    ctx.fillStyle = Math.floor(y / 5) % 2 ? '#2f7a43' : '#2a713d'
    ctx.fillRect(0, Y(y + 5), W, 5 * s + 1)
  }
  const glow = ctx.createLinearGradient(0, 0, 0, H)
  glow.addColorStop(0, 'rgba(255,170,90,0.28)')
  glow.addColorStop(0.5, 'rgba(255,170,90,0.04)')
  glow.addColorStop(1, 'rgba(0,0,0,0.18)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)

  // End zone.
  if (top > 100) {
    ctx.fillStyle = L.team
    ctx.globalAlpha = 0.85
    ctx.fillRect(0, Y(110), W, 10 * s)
    ctx.globalAlpha = 1
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.font = `800 ${Math.round(s * 4.2)}px "Bricolage Grotesque Variable", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(L.teamName.toUpperCase(), W / 2, Y(105))
  }

  // Yard lines and numbers.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.lineWidth = 2
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.font = `700 ${Math.round(s * 2.2)}px "Bricolage Grotesque Variable", system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let y = Math.ceil((top - VIEW_YARDS) / 5) * 5; y <= Math.min(100, top); y += 5) {
    ctx.beginPath()
    ctx.moveTo(0, Y(y))
    ctx.lineTo(W, Y(y))
    ctx.stroke()
    if (y % 10 === 0 && y > 0 && y < 100) {
      const n = String(y <= 50 ? y : 100 - y)
      ctx.fillText(n, X(7), Y(y))
      ctx.fillText(n, X(FIELD_WIDTH - 7), Y(y))
    }
  }

  // Line of scrimmage and the line to gain.
  ctx.lineWidth = 3
  ctx.strokeStyle = '#7cc4ff'
  ctx.beginPath(); ctx.moveTo(0, Y(L.los)); ctx.lineTo(W, Y(L.los)); ctx.stroke()
  if (L.los + L.toGo < 100) {
    ctx.strokeStyle = '#ffd36b'
    ctx.beginPath(); ctx.moveTo(0, Y(L.los + L.toGo)); ctx.lineTo(W, Y(L.los + L.toGo)); ctx.stroke()
  }

  if (p) {
    // Routes, faint, until the throw.
    if (p.phase === 'drop') {
      ctx.setLineDash([6, 6])
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'
      ctx.lineWidth = 2
      for (const rc of p.receivers) {
        ctx.beginPath()
        ctx.moveTo(X(rc.p.x), Y(rc.p.y))
        for (const w of rc.route.slice(rc.leg)) ctx.lineTo(X(w.x), Y(w.y))
        ctx.stroke()
      }
      ctx.setLineDash([])
    }
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 160)
    for (const d of p.defenders) player(ctx, X(d.p.x), Y(d.p.y), s, L.opp, '', false)
    p.receivers.forEach((rc, i) => {
      if (p.phase === 'drop') {
        ctx.strokeStyle = `rgba(255,211,107,${0.4 + 0.5 * pulse})`
        ctx.lineWidth = 3
        ctx.beginPath(); ctx.arc(X(rc.p.x), Y(rc.p.y), s * (1.6 + pulse * 0.4), 0, Math.PI * 2); ctx.stroke()
      }
      player(ctx, X(rc.p.x), Y(rc.p.y), s, L.team, String(i + 1), p.carrier === i)
    })
    player(ctx, X(p.qb.x), Y(p.qb.y), s * 1.08, L.team, 'QB', p.carrier === 'qb')

    // The ball in flight: an arc (drawn bigger at the top) over its shadow.
    if (p.ball) {
      const k = Math.min(1, p.ball.t / p.ball.dur)
      const bx = p.ball.from.x + (p.ball.to.x - p.ball.from.x) * k
      const by = p.ball.from.y + (p.ball.to.y - p.ball.from.y) * k
      const lift = Math.sin(k * Math.PI)
      ctx.fillStyle = 'rgba(0,0,0,0.3)'
      ctx.beginPath(); ctx.ellipse(X(bx), Y(by), s * 0.5, s * 0.3, 0, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#8a4b22'
      ctx.beginPath(); ctx.ellipse(X(bx), Y(by) - lift * s * 3, s * (0.55 + lift * 0.25), s * (0.35 + lift * 0.15), -0.6, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.moveTo(X(bx) - s * 0.2, Y(by) - lift * s * 3); ctx.lineTo(X(bx) + s * 0.2, Y(by) - lift * s * 3); ctx.stroke()
    }
  }

  // Confetti for scores.
  fx.confetti = fx.confetti.filter((q) => (q.life -= dt) > 0)
  for (const q of fx.confetti) {
    q.vy += 0.9 * dt
    q.x += q.vx * dt
    q.y += q.vy * dt
    ctx.fillStyle = q.c
    ctx.globalAlpha = Math.min(1, q.life)
    ctx.fillRect(q.x * W, q.y * H, 6, 10)
  }
  ctx.globalAlpha = 1
  ctx.restore()
}

function player(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, label: string, carrying: boolean) {
  const r = s * 1.05
  ctx.fillStyle = 'rgba(0,0,0,0.28)'
  ctx.beginPath(); ctx.ellipse(x + r * 0.25, y + r * 0.35, r, r * 0.7, 0, 0, Math.PI * 2); ctx.fill()
  const grad = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.25, color)
  grad.addColorStop(1, shade(color, -0.35))
  ctx.fillStyle = grad
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = carrying ? '#ffd36b' : 'rgba(255,255,255,0.85)'
  ctx.lineWidth = carrying ? 3 : 1.5
  ctx.stroke()
  if (label) {
    ctx.fillStyle = '#fff'
    ctx.font = `800 ${Math.round(s * (label.length > 1 ? 0.8 : 1.1))}px "Bricolage Grotesque Variable", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, x, y + 0.5)
  }
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16)
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + v * amt)))
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`
}

import { useEffect, useMemo, useRef } from 'react'
import { teamColor } from '../lib/games'
import type { CaravanPlayer } from '../lib/caravan'

type Props = {
  map: string[]
  /** Camps past this many teams aren't in the game, so they're drawn as plain sand. */
  teamCount: number
  players: CaravanPlayer[]
  /** Spots (y * width + x) that have a relic right now. */
  relics: number[]
  /** The player this screen belongs to: drawn at `meAt` (their own, instant position) and followed by the camera. */
  meId?: string
  meAt?: { x: number; y: number; carrying: boolean } | null
  /** Tiles across and down to show around the player; omit to show the whole map (the projector). */
  view?: { cols: number; rows: number }
  /** Names under players: everyone (projector), or yours and nearby teammates' (players). */
  labels?: 'all' | 'near'
  onTile?: (x: number, y: number) => void
  label: string
}

const SAND_A = '#f1e6cb'
const SAND_B = '#ecdfc0'
const ROCK = '#9b8a6e'
const WATER = '#4fc2b7'
const RIPPLE = '#9fe3d6'
/** Players glide between the positions the server reports, at about this many tiles a second. */
const GLIDE_TPS = 6

/**
 * The Caravan map on a canvas. The ground is drawn once to an offscreen canvas; players and relics are drawn every
 * frame, gliding toward where the last sync put them, so a once-a-second update still looks like walking.
 */
export function CaravanMap({ map, teamCount, players, relics, meId, meAt, view, labels = 'near', onTile, label }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const shown = useRef(new Map<string, { x: number; y: number }>())
  const latest = useRef({ players, relics, meAt })
  latest.current = { players, relics, meAt }
  const cols = view?.cols ?? map[0].length
  const rows = view?.rows ?? map.length
  const TILE = 48 // drawing size in canvas pixels; CSS scales it to fit

  const ground = useMemo(() => drawGround(map, TILE, teamCount), [map, teamCount])

  useEffect(() => {
    const cv = canvas.current
    if (!cv) return
    const c = cv.getContext('2d')
    if (!c) return
    let raf = 0
    let last = performance.now()
    const relicImg = emojiTile('🏺', TILE)
    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const { players: ps, relics: rs, meAt: mine } = latest.current
      // Glide everyone toward their latest position.
      for (const p of ps) {
        const target = p.id === meId && mine ? mine : p
        const s = shown.current.get(p.id)
        if (!s || Math.abs(s.x - target.x) + Math.abs(s.y - target.y) > 6) {
          shown.current.set(p.id, { x: target.x, y: target.y })
          continue
        }
        const speed = p.id === meId ? GLIDE_TPS * 1.6 : GLIDE_TPS
        s.x = approach(s.x, target.x, speed * dt)
        s.y = approach(s.y, target.y, speed * dt)
      }
      const me = meId ? shown.current.get(meId) : undefined
      const myTeam = ps.find((p) => p.id === meId)?.team
      // Camera: centered on me, kept inside the map.
      const camX = view && me ? clamp(me.x + 0.5 - cols / 2, 0, map[0].length - cols) : 0
      const camY = view && me ? clamp(me.y + 0.5 - rows / 2, 0, map.length - rows) : 0
      c.clearRect(0, 0, cv.width, cv.height)
      c.drawImage(ground, camX * TILE, camY * TILE, cols * TILE, rows * TILE, 0, 0, cols * TILE, rows * TILE)
      const w = map[0].length
      for (const spot of rs) {
        const x = (spot % w) - camX
        const y = Math.floor(spot / w) - camY
        if (x < -1 || y < -1 || x > cols || y > rows) continue
        c.drawImage(relicImg, x * TILE, y * TILE)
      }
      // Others first, me on top.
      const order = [...ps].sort((a, b) => Number(a.id === meId) - Number(b.id === meId))
      for (const p of order) {
        const s = shown.current.get(p.id)
        if (!s) continue
        const px = (s.x - camX + 0.5) * TILE
        const py = (s.y - camY + 0.5) * TILE
        if (px < -TILE || py < -TILE || px > cols * TILE + TILE || py > rows * TILE + TILE) continue
        const isMe = p.id === meId
        const carrying = isMe && mine ? mine.carrying : p.carrying
        c.fillStyle = teamColor(p.team)
        c.strokeStyle = '#fff'
        c.lineWidth = 4
        c.beginPath()
        c.arc(px, py, TILE * 0.34, 0, Math.PI * 2)
        c.fill()
        c.stroke()
        if (isMe) {
          c.strokeStyle = '#10201e'
          c.lineWidth = 4
          c.beginPath()
          c.arc(px, py, TILE * 0.48, 0, Math.PI * 2)
          c.stroke()
        }
        if (carrying) c.drawImage(relicImg, px - TILE * 0.05, py - TILE * 0.95, TILE * 0.6, TILE * 0.6)
        // Players see their own name and nearby teammates' (fewer labels piling up on a small screen).
        const near = me && Math.abs(s.x - me.x) <= 4 && Math.abs(s.y - me.y) <= 3 && p.team === myTeam && Math.abs(s.x - me.x) + Math.abs(s.y - me.y) >= 1
        if (labels === 'all' || isMe || near) {
          c.font = `600 ${TILE * 0.36}px "Source Sans 3 Variable", system-ui, sans-serif`
          c.textAlign = 'center'
          c.lineWidth = 5
          c.strokeStyle = 'rgba(255,253,248,.9)'
          c.fillStyle = '#10201e'
          c.strokeText(p.name, px, py + TILE * 0.78)
          c.fillText(p.name, px, py + TILE * 0.78)
        }
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [ground, map, meId, view, cols, rows, labels])

  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onTile || !canvas.current) return
    const r = canvas.current.getBoundingClientRect()
    const me = meId ? shown.current.get(meId) : undefined
    const camX = view && me ? clamp(me.x + 0.5 - cols / 2, 0, map[0].length - cols) : 0
    const camY = view && me ? clamp(me.y + 0.5 - rows / 2, 0, map.length - rows) : 0
    const x = Math.floor(((e.clientX - r.left) / r.width) * cols + camX)
    const y = Math.floor(((e.clientY - r.top) / r.height) * rows + camY)
    onTile(x, y)
  }

  return (
    <canvas ref={canvas} width={cols * TILE} height={rows * TILE} className="cv-map" onClick={click}
      role="img" aria-label={label} style={{ aspectRatio: `${cols} / ${rows}`, cursor: onTile ? 'pointer' : undefined }} />
  )
}

function approach(v: number, target: number, by: number) {
  return Math.abs(target - v) <= by ? target : v + Math.sign(target - v) * by
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

function emojiTile(ch: string, size: number) {
  const cv = document.createElement('canvas')
  cv.width = size
  cv.height = size
  const c = cv.getContext('2d')!
  c.font = `${size * 0.7}px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(ch, size / 2, size * 0.55)
  return cv
}

function drawGround(map: string[], t: number, teamCount: number) {
  const cv = document.createElement('canvas')
  cv.width = map[0].length * t
  cv.height = map.length * t
  const c = cv.getContext('2d')!
  const palm = emojiTile('🌴', t)
  const camp = emojiTile('⛺', t)
  for (let y = 0; y < map.length; y++) {
    for (let x = 0; x < map[y].length; x++) {
      const k = map[y][x]
      const px = x * t
      const py = y * t
      c.fillStyle = (x + y) % 2 ? SAND_A : SAND_B
      c.fillRect(px, py, t, t)
      if (k === ':') {
        c.fillStyle = '#e2cf9f'
        c.beginPath()
        c.ellipse(px + t / 2, py + t * 0.65, t * 0.42, t * 0.2, 0, 0, Math.PI * 2)
        c.fill()
      } else if (k === '#') {
        c.fillStyle = ROCK
        c.beginPath()
        c.moveTo(px + t * 0.12, py + t * 0.88)
        c.lineTo(px + t * 0.38, py + t * 0.2)
        c.lineTo(px + t * 0.7, py + t * 0.32)
        c.lineTo(px + t * 0.9, py + t * 0.88)
        c.fill()
      } else if (k === '~') {
        c.fillStyle = WATER
        c.fillRect(px, py, t, t)
        c.strokeStyle = RIPPLE
        c.lineWidth = t / 12
        c.beginPath()
        c.moveTo(px + t * 0.15, py + t * 0.5)
        c.quadraticCurveTo(px + t * 0.5, py + t * 0.3, px + t * 0.85, py + t * 0.5)
        c.stroke()
      } else if (k === 'P') {
        c.drawImage(palm, px, py)
      } else if (k === 'W') {
        c.fillStyle = '#a8916a'
        c.beginPath()
        c.arc(px + t / 2, py + t / 2, t * 0.42, 0, Math.PI * 2)
        c.fill()
        c.fillStyle = '#0f7c78'
        c.beginPath()
        c.arc(px + t / 2, py + t / 2, t * 0.27, 0, Math.PI * 2)
        c.fill()
      }
    }
  }
  // Camps: a tinted 3x3 with a tent in the middle.
  for (let y = 0; y < map.length; y++) {
    for (let x = 0; x < map[y].length; x++) {
      const k = map[y][x]
      if (k < '1' || k > '4' || Number(k) > teamCount) continue
      c.globalAlpha = 0.28
      c.fillStyle = teamColor(Number(k))
      c.fillRect((x - 1) * t, (y - 1) * t, 3 * t, 3 * t)
      c.globalAlpha = 1
      c.strokeStyle = teamColor(Number(k))
      c.lineWidth = 3
      c.strokeRect((x - 1) * t + 1.5, (y - 1) * t + 1.5, 3 * t - 3, 3 * t - 3)
      c.drawImage(camp, x * t, y * t)
    }
  }
  return cv
}

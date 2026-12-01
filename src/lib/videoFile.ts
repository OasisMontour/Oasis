// Video files from trusted public sources, played in the browser's own <video> element.
// Oasis has to control playback (pause at questions, no skipping ahead), so only direct video files work:
// a page that embeds its own player can't be controlled. The host rules here match is_allowed_video_url()
// in supabase/migrations/20261202000000_video_files.sql and media-src in vercel.json: keep all three in sync.
import { loadYouTubeApi, parseYouTubeId, YT_STATE, type YTPlayer } from './youtube'
import { tx } from '../i18n'

export type VideoSource = { kind: 'youtube'; id: string } | { kind: 'file'; url: string }

export const ALLOWED_VIDEO_SITES = tx('.gov, .edu or .mil sites, archive.org or Wikimedia Commons')
export const VIDEO_FILE_TYPES = '.mp4, .webm, .ogv or .m4v'

const FILE_RE = /^https:\/\/([A-Za-z0-9.-]+)(?::443)?(\/[^?#]*)(?:\?[^#]*)?(?:#.*)?$/

export function isAllowedVideoUrl(u: string | null | undefined): boolean {
  if (!u || u.length > 2000 || /[\s<>"'\\]/.test(u)) return false
  const m = FILE_RE.exec(u)
  if (!m) return false
  const host = m[1].toLowerCase()
  const path = m[2].toLowerCase()
  if (host.includes('..') || /^[.-]|[.-]$/.test(host)) return false
  if (!/\.(mp4|webm|ogv|m4v)$/.test(path)) return false
  return /\.(gov|edu|mil)$/.test(host) || host === 'archive.org' || host === 'upload.wikimedia.org' || host.endsWith('.archive.org')
}

/** A YouTube link or id, or an allowed video file link. */
export function parseVideo(input: string): VideoSource | null {
  const t = input.trim()
  const id = parseYouTubeId(t)
  if (id) return { kind: 'youtube', id }
  return isAllowedVideoUrl(t) ? { kind: 'file', url: t } : null
}

/** Why a typed link isn't usable, in a teacher's words. */
export function videoLinkProblem(input: string): string {
  const t = input.trim()
  if (/edpuzzle\.com/i.test(t)) return tx("That's an Edpuzzle link. Open the video on YouTube and paste that link.")
  if (/^http:\/\//i.test(t)) return tx("Use the https:// version of that link.")
  let host = ''
  try {
    host = new URL(t).hostname.toLowerCase()
  } catch {
    return tx("Paste a YouTube link, or a link to a video file ({VIDEO_FILE_TYPES}) from {ALLOWED_VIDEO_SITES}.", { VIDEO_FILE_TYPES, ALLOWED_VIDEO_SITES })
  }
  const allowedHost = /\.(gov|edu|mil)$/.test(host) || host === 'archive.org' || host.endsWith('.archive.org') || host === 'upload.wikimedia.org'
  if (allowedHost)
    return tx("That's a web page, not a video file. Oasis needs the video file itself, a link ending in {VIDEO_FILE_TYPES}. Look for a \"Download\" link on the page and copy that.", { VIDEO_FILE_TYPES })
  return tx("Video files can only come from {ALLOWED_VIDEO_SITES}. For anything else, use a YouTube link.", { ALLOWED_VIDEO_SITES })
}

export const sameVideo = (a: VideoSource | null, b: VideoSource | null) =>
  a === b || (!!a && !!b && (a.kind === 'youtube' ? b.kind === 'youtube' && a.id === b.id : b.kind === 'file' && a.url === b.url))

export const videoLink = (v: VideoSource) => (v.kind === 'youtube' ? `https://youtu.be/${v.id}` : v.url)

/** From a lesson row: exactly one of youtube_id / video_url is set. */
export function lessonVideo(row: { youtube_id?: string | null; video_url?: string | null }): VideoSource | null {
  if (row.youtube_id) return { kind: 'youtube', id: row.youtube_id }
  if (row.video_url) return { kind: 'file', url: row.video_url }
  return null
}

export function thumbnailUrl(v: VideoSource | null): string | null {
  return v?.kind === 'youtube' ? `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg` : null
}

/** MediaError codes -> a message. */
export function fileErrorMessage(code: number | undefined): string {
  if (code === 4) return tx("This video file can't be played here. Check that the link is a video file and that it still exists.")
  if (code === 2) return tx("The video file couldn't be downloaded. Check your connection, or whether the site is blocked on this network.")
  return tx("The video file couldn't be played.")
}

export type PlayerEvents = {
  onReady?: () => void
  onError?: (message: string) => void
  onStateChange?: (state: number) => void
}

/**
 * A <video> element behind the same interface as the YouTube player, so the player logic is shared.
 * `controls` shows the browser's own controls (teachers' preview only; students get Oasis's controls).
 */
export function createFilePlayer(mount: HTMLElement, url: string, opts: { controls: boolean; start?: number; events: PlayerEvents }): YTPlayer {
  const v = document.createElement('video')
  v.src = url
  v.preload = 'metadata'
  v.playsInline = true
  v.controls = opts.controls
  v.disablePictureInPicture = true
  v.setAttribute('controlslist', opts.controls ? 'nodownload' : 'nodownload noplaybackrate nofullscreen noremoteplayback')
  v.setAttribute('disableremoteplayback', '')
  v.style.width = '100%'
  v.style.height = '100%'
  v.style.background = '#000'
  mount.replaceChildren(v)
  const e = opts.events
  let ready = false
  v.addEventListener('loadedmetadata', () => {
    if (ready) return
    ready = true
    if (opts.start && opts.start > 0) v.currentTime = opts.start
    e.onReady?.()
  })
  v.addEventListener('error', () => e.onError?.(fileErrorMessage(v.error?.code)))
  v.addEventListener('playing', () => e.onStateChange?.(YT_STATE.PLAYING))
  v.addEventListener('pause', () => !v.ended && e.onStateChange?.(YT_STATE.PAUSED))
  v.addEventListener('waiting', () => e.onStateChange?.(YT_STATE.BUFFERING))
  v.addEventListener('ended', () => e.onStateChange?.(YT_STATE.ENDED))
  return {
    getDuration: () => (Number.isFinite(v.duration) ? v.duration : 0),
    getCurrentTime: () => v.currentTime,
    seekTo: (s) => {
      v.currentTime = Math.max(0, s)
    },
    pauseVideo: () => v.pause(),
    playVideo: () => {
      void v.play().catch(() => {
        // Autoplay blocked or interrupted by a pause: the student presses Play again.
      })
    },
    getPlaybackRate: () => v.playbackRate,
    setPlaybackRate: (r) => {
      v.playbackRate = r
    },
    destroy: () => {
      v.pause()
      v.removeAttribute('src')
      v.load()
      v.remove()
    },
  }
}

/** Mounts the right player for a lesson's video. YouTube options are passed straight to YT.Player. */
export async function openPlayer(
  mount: HTMLElement,
  video: VideoSource,
  opts: {
    controls: boolean
    start?: number
    youtubeVars: Record<string, number | string>
    events: PlayerEvents & { onYouTubeError?: (code: number) => void; onRateChange?: (rate: number) => void }
  },
): Promise<YTPlayer> {
  if (video.kind === 'file') {
    const p = createFilePlayer(mount, video.url, { controls: opts.controls, start: opts.start, events: opts.events })
    return p
  }
  const YT = await loadYouTubeApi()
  return new YT.Player(mount, {
    videoId: video.id,
    playerVars: opts.youtubeVars,
    events: {
      onReady: opts.events.onReady,
      onError: (e) => opts.events.onYouTubeError?.(e.data),
      onStateChange: (e) => opts.events.onStateChange?.(e.data),
      onPlaybackRateChange: (e) => opts.events.onRateChange?.(e.data),
    },
  })
}

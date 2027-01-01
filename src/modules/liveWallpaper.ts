import { logger } from '@/utils/Logger'
import type { WallpaperEntry } from './wallpaper'

/**
 * Live wallpapers: a silent video that loops on top of its own still picture.
 *
 *   • The still is part of the extension, so the page looks right at once. The video fades in when it is ready; it starts
 *     with the same picture, so the change is not visible.
 *   • The video is downloaded once, when the wallpaper is chosen, and then kept on this device.
 *   • It plays only while the tab is on screen, and not at all if the system is set to reduce motion.
 */

const BASE  = ((import.meta.env.VITE_LIVE_BASE as string | undefined) ?? '').trim() || 'https://startnook.extention.in/live/'
const CACHE = 'startnook-live'
const FADE_MS = 950

const urlOf = (file: string): string => new URL(BASE + file, location.href).href

/** The video from this device, or from our website the first time. */
export function loadLiveVideo(file: string): Promise<Blob> {
  let job = jobs.get(file)
  if (!job) {
    job = load(file).finally(() => jobs.delete(file))
    jobs.set(file, job)
  }
  return job
}
const jobs = new Map<string, Promise<Blob>>()      // the preview and the page can ask for the same one: download it once

async function load(file: string): Promise<Blob> {
  const url = urlOf(file)
  const cache = await caches.open(CACHE).catch(() => null)          // no storage: it still plays, but is downloaded each time
  const kept = await cache?.match(url).catch(() => undefined)
  if (kept) return await kept.blob()

  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!res.ok || !res.headers.get('content-type')?.startsWith('video/')) throw new Error(`Live wallpaper: ${res.status} for ${file}`)
  const copy = res.clone()
  const [blob] = await Promise.all([res.blob(), cache?.put(url, copy).catch(e => logger.warn('LiveWallpaper', 'Could not keep the video', e))])
  return blob
}

/** Takes videos that are no longer in the library off this device. */
export async function tidyLiveVideos(files: string[]): Promise<void> {
  try {
    if (!(await caches.has(CACHE))) return
    const cache = await caches.open(CACHE), wanted = new Set(files.map(urlOf))
    for (const req of await cache.keys()) if (!wanted.has(req.url)) await cache.delete(req)
  } catch { /* storage unavailable: nothing to tidy */ }
}

export function createLoop(): HTMLVideoElement {
  const v = document.createElement('video')
  v.muted = v.loop = v.playsInline = true
  v.disablePictureInPicture = true
  v.setAttribute('aria-hidden', 'true')
  v.tabIndex = -1
  return v
}

class LiveWallpaper {
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  private entry: WallpaperEntry | null = null
  private video: HTMLVideoElement | null = null
  private token = 0
  private listening = false

  /** Shows the video of this wallpaper, or takes the last one away if it has none. Rejects if the video could not be loaded. */
  async show(entry: WallpaperEntry): Promise<void> {
    if (this.entry?.id === entry.id && this.video) return
    const my = ++this.token
    this.entry = entry
    this.clear()
    if (!entry.live) return
    this.listen()
    if (this.calm.matches || document.hidden) return                  // starts when the tab is looked at, or motion is allowed again

    const blob = await loadLiveVideo(entry.live)
    if (my !== this.token) return                                     // another wallpaper was chosen in the meantime
    const video = createLoop()
    video.className = 'wallpaper-live'
    video.src = URL.createObjectURL(blob)
    video.addEventListener('playing', () => video.classList.add('is-on'), { once: true })
    document.querySelector('#wallpaper-layer .wallpaper-vignette')?.before(video)
    this.video = video
    this.sync()
  }

  private clear(): void {
    const old = this.video
    if (!old) return
    this.video = null
    old.classList.remove('is-on')
    setTimeout(() => { old.pause(); const src = old.src; old.removeAttribute('src'); old.load(); old.remove(); URL.revokeObjectURL(src) }, FADE_MS)
  }

  private listen(): void {
    if (this.listening) return
    this.listening = true
    document.addEventListener('visibilitychange', this.sync)
    this.calm.addEventListener('change', () => {
      if (this.calm.matches) { this.token++; this.clear() } else this.sync()
    })
  }

  private sync = (): void => {
    if (this.video) {
      if (document.hidden) this.video.pause()
      else void this.video.play().catch(() => { /* the still stays */ })
    } else if (this.entry?.live && !document.hidden && !this.calm.matches) {
      void this.show(this.entry).catch(e => logger.debug('LiveWallpaper', 'Still picture only', e))
    }
  }
}

export const liveWallpaper = new LiveWallpaper()

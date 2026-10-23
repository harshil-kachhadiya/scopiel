import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

export interface SoundPreset {
  id:    string
  name:  string
  /** Unused – icons are mapped by id in SoundPlayer (kept for API compatibility). */
  emoji: string
}

export const SOUND_PRESETS: SoundPreset[] = [
  { id: 'rain',        name: 'Rain',        emoji: '' },
  { id: 'forest',      name: 'Forest',      emoji: '' },
  { id: 'cafe',        name: 'Café',        emoji: '' },
  { id: 'lofi',        name: 'Lo-Fi',       emoji: '' },
  { id: 'white-noise', name: 'White Noise', emoji: '' },
]

const KEY_PRESET = 'scopiel_sound_preset'
const KEY_VOLUME = 'scopiel_sound_volume'
const BUFFER_SEC = 2  // seconds — shorter = faster init, still loops seamlessly

class SoundModule {
  private ctx:    AudioContext | null = null
  private gain:   GainNode    | null = null
  private source: AudioBufferSourceNode | null = null
  private currentPreset: string | null = null
  private volume  = storageManager.get<number>(KEY_VOLUME) ?? 0.5
  private muted   = false
  private playing = false

  getCurrentPreset(): string | null { return this.currentPreset }
  getVolume():        number        { return this.volume }
  isPlaying():        boolean       { return this.playing }
  isMuted():          boolean       { return this.muted }

  play(presetId: string): void {
    try {
      this.stopSource()
      this.currentPreset = presetId
      storageManager.set(KEY_PRESET, presetId)

      // ── Everything SYNCHRONOUS — no await = no gesture context loss ──────────
      const Ctx = window.AudioContext ?? (window as any).webkitAudioContext
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx  = new Ctx()
        this.gain = null
      }

      if (!this.gain) {
        this.gain = this.ctx.createGain()
        this.gain.connect(this.ctx.destination)
      }
      this.gain.gain.value = this.muted ? 0 : this.volume

      // SHORT buffer (0.1s = ~4410 samples) generated instantly — no async needed
      const SR     = this.ctx.sampleRate
      const frames = Math.ceil(SR * 0.1)
      const buf    = this.ctx.createBuffer(2, frames, SR)

      this.fillShort(presetId, buf)

      this.source        = this.ctx.createBufferSource()
      this.source.buffer = buf
      this.source.loop   = true
      this.source.connect(this.gain)
      this.source.start()

      // Resume context if needed (fire-and-forget, audio is already scheduled)
      if (this.ctx.state === 'suspended') this.ctx.resume()

      this.playing = true
      logger.info('Sound', `Playing: ${presetId}`)

    } catch (err) {
      this.playing       = false
      this.currentPreset = null
      logger.error('Sound', 'Play failed', err)
      throw err
    }
  }

  stop(): void {
    this.stopSource()
    this.currentPreset = null
    // Keep ctx + gain alive — cheaper to reuse than recreate
  }

  private stopSource(): void {
    try { this.source?.stop() } catch { /* already stopped */ }
    this.source  = null
    this.playing = false
  }

  toggleMute(): void {
    this.muted = !this.muted
    if (this.gain) this.gain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx!.currentTime, 0.05)
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v))
    storageManager.set(KEY_VOLUME, this.volume)
    if (this.gain && !this.muted) this.gain.gain.setTargetAtTime(this.volume, this.ctx!.currentTime, 0.05)
  }

  initPageVisibility(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.playing) {
        this.ctx?.suspend()
      } else if (!document.hidden && this.playing) {
        this.ctx?.resume()
      }
    })
  }

  restoreLastPreset(): void {
    const saved = storageManager.get<string>(KEY_PRESET)
    if (saved) this.play(saved)
  }

  // ─── Short buffer fill (synchronous, called within user gesture) ───────────

  private fillShort(presetId: string, buf: AudioBuffer): void {
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch)
      switch (presetId) {
        case 'white-noise': this.noiseWhite(d); break
        case 'rain':        this.noisePink(d, 0.5);  break
        case 'forest':      this.noiseBrown(d, 0.4); break
        case 'cafe':        this.noisePink(d, 0.3);  break
        case 'lofi':        this.noiseLoFi(d, buf.sampleRate, ch); break
        default:            this.noiseWhite(d)
      }
    }
  }

  private noiseWhite(d: Float32Array): void {
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.4
  }

  private noisePink(d: Float32Array, amp: number): void {
    let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0
    for (let i = 0; i < d.length; i++) {
      const w=Math.random()*2-1
      b0=0.99886*b0+w*0.0555179; b1=0.99332*b1+w*0.0750759
      b2=0.96900*b2+w*0.1538520; b3=0.86650*b3+w*0.3104856
      b4=0.55000*b4+w*0.5329522; b5=-0.7616*b5-w*0.0168980
      d[i]=(b0+b1+b2+b3+b4+b5+b6+w*0.5362)*0.11*amp; b6=w*0.115926
    }
  }

  private noiseBrown(d: Float32Array, amp: number): void {
    let last=0
    for (let i=0;i<d.length;i++) { last=(last+0.02*(Math.random()*2-1))/1.02; d[i]=last*3.5*amp }
  }

  private noiseLoFi(d: Float32Array, sr: number, ch: number): void {
    const freqs=[65.4,82.4,98.0,130.8]; const amps=[0.08,0.06,0.07,0.04]
    for (let i=0;i<d.length;i++) {
      const t=i/sr
      d[i]=freqs.reduce((s,f,j)=>s+Math.sin(2*Math.PI*f*t)*amps[j],0)+(Math.random()*2-1)*0.015
    }
  }

  // ─── Legacy (kept for reference) ──────────────────────────────────────────

  private generateBuffer(presetId: string): AudioBuffer {
    const ctx    = this.ctx!
    const frames = ctx.sampleRate * BUFFER_SEC
    const buf    = ctx.createBuffer(2, frames, ctx.sampleRate)

    switch (presetId) {
      case 'white-noise':  this.fillWhiteNoise(buf); break
      case 'rain':         this.fillPinkNoise(buf, 0.55); break
      case 'forest':       this.fillBrownNoise(buf, 0.45); break
      case 'cafe':         this.fillCafeNoise(buf); break
      case 'lofi':         this.fillLoFi(buf); break
      default:             this.fillWhiteNoise(buf)
    }
    return buf
  }

  private fillWhiteNoise(buf: AudioBuffer): void {
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch)
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.5
    }
  }

  private fillPinkNoise(buf: AudioBuffer, amp: number): void {
    // Pink noise via Voss-McCartney algorithm approximation
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch)
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1
        b0 = 0.99886*b0 + white*0.0555179; b1 = 0.99332*b1 + white*0.0750759
        b2 = 0.96900*b2 + white*0.1538520; b3 = 0.86650*b3 + white*0.3104856
        b4 = 0.55000*b4 + white*0.5329522; b5 = -0.7616*b5 - white*0.0168980
        data[i] = (b0+b1+b2+b3+b4+b5+b6 + white*0.5362) * amp * 0.11
        b6 = white * 0.115926
      }
    }
  }

  private fillBrownNoise(buf: AudioBuffer, amp: number): void {
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch)
      let last = 0
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1
        last = (last + 0.02 * white) / 1.02
        data[i] = last * 3.5 * amp
      }
    }
  }

  private fillCafeNoise(buf: AudioBuffer): void {
    // Café: pink noise with mid-range bump
    this.fillPinkNoise(buf, 0.35)
    const rate = buf.sampleRate
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch)
      for (let i = 0; i < data.length; i++) {
        // Add slight mid-range texture
        const t = i / rate
        data[i] += Math.sin(2 * Math.PI * 250 * t) * 0.02
                 + Math.sin(2 * Math.PI * 380 * t) * 0.015
      }
    }
  }

  private fillLoFi(buf: AudioBuffer): void {
    const rate = buf.sampleRate
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch)
      for (let i = 0; i < data.length; i++) {
        const t = i / rate
        // Warm chord: C major in low octave (C2, E2, G2) + gentle noise
        const chord = Math.sin(2*Math.PI*65.4*t)  * 0.08  // C2
                    + Math.sin(2*Math.PI*82.4*t)  * 0.06  // E2
                    + Math.sin(2*Math.PI*98.0*t)  * 0.07  // G2
                    + Math.sin(2*Math.PI*130.8*t) * 0.04  // C3
        const noise = (Math.random() * 2 - 1) * 0.015
        data[i] = chord + noise
      }
    }
  }
}

export const soundModule = new SoundModule()

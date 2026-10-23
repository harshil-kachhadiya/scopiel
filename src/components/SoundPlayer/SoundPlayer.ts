import { AudioWaveform, CloudRain, Coffee, Music, Square, TreePine, Volume2, VolumeX } from 'lucide'
import type { IconNode } from 'lucide'
import { soundModule, SOUND_PRESETS } from '@/modules/sound'
import { icon } from '@/utils/icons'
import { escapeHtml } from '@/utils/domHelpers'

const PRESET_ICONS: Record<string, IconNode> = {
  'rain':        CloudRain,
  'forest':      TreePine,
  'cafe':        Coffee,
  'lofi':        Music,
  'white-noise': AudioWaveform,
}
const presetIcon = (id: string | null | undefined): IconNode => PRESET_ICONS[id ?? ''] ?? Music

export class SoundPlayer {
  private readonly el: HTMLElement
  private expanded = false

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'sound-player'
    this.el.setAttribute('aria-label', 'Ambient sound player')
    this.render()
    soundModule.initPageVisibility()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  toggleMute(): void {
    soundModule.toggleMute()
    this.render()
  }

  private render(): void {
    const preset  = SOUND_PRESETS.find(p => p.id === soundModule.getCurrentPreset())
    const playing = soundModule.isPlaying()
    const muted   = soundModule.isMuted()
    const volume  = soundModule.getVolume()

    const current = soundModule.getCurrentPreset()
    this.el.classList.toggle('sound-player--open', this.expanded)
    this.el.innerHTML = `
      ${this.expanded ? `
        <div class="sound-presets" role="group" aria-label="Ambient sounds">
          ${SOUND_PRESETS.map(p => `
            <button class="sound-preset-btn ${current === p.id && playing ? 'sound-preset-btn--active' : ''}"
                    data-preset="${p.id}" aria-label="${escapeHtml(p.name)}" aria-pressed="${current === p.id && playing}">
              ${icon(presetIcon(p.id), 20)}
              <span class="sound-preset-btn__name">${escapeHtml(p.name)}</span>
            </button>
          `).join('')}
          <button class="sound-preset-btn ${!playing ? 'sound-preset-btn--active' : ''}"
                  data-preset="stop" aria-label="Stop sound" aria-pressed="${!playing}">
            ${icon(Square, 20)}
            <span class="sound-preset-btn__name">Stop</span>
          </button>
        </div>
      ` : ''}

      <div class="sound-pill ${playing ? 'sound-pill--playing' : ''}">
        <button class="sound-pill__toggle btn btn--icon" id="sound-expand" type="button"
                aria-label="${this.expanded ? 'Close sound presets' : 'Open sound presets'}"
                aria-expanded="${this.expanded}">
          ${icon(playing ? presetIcon(preset?.id) : Music, 18)}
        </button>

        <span class="sound-pill__label">
          ${escapeHtml(playing ? (preset?.name ?? 'Playing') : 'Sounds')}
        </span>

        <div class="sound-pill__volume">
          <input type="range" class="sound-volume-slider"
                 min="0" max="1" step="0.02"
                 value="${volume}" style="--fill:${Math.round(volume * 100)}%"
                 aria-label="Volume"
                 ${!playing ? 'disabled' : ''}
          />
        </div>

        <button class="sound-pill__mute btn btn--icon" type="button"
                aria-label="${muted ? 'Unmute' : 'Mute'} (M)"
                data-tooltip="${muted ? 'Unmute' : 'Mute'}  [M]"
                ${!playing ? 'disabled' : ''}>
          ${icon(muted ? VolumeX : Volume2, 18)}
        </button>
      </div>
    `

    this.wire()
  }

  private wire(): void {
    this.el.querySelector('#sound-expand')!.addEventListener('click', () => {
      this.expanded = !this.expanded
      this.render()
    })

    this.el.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.preset!
        if (id === 'stop') {
          soundModule.stop()
        } else {
          try {
            soundModule.play(id)   // synchronous now — no await needed
          } catch {
            const label = this.el.querySelector('.sound-pill__label')
            if (label) label.textContent = 'Audio unavailable'
          }
        }
        this.expanded = false
        this.render()
      })
    })

    this.el.querySelector<HTMLInputElement>('.sound-volume-slider')?.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement
      input.style.setProperty('--fill', `${Math.round(parseFloat(input.value) * 100)}%`)
      soundModule.setVolume(parseFloat(input.value))
    })

    this.el.querySelector('.sound-pill__mute')?.addEventListener('click', () => {
      soundModule.toggleMute()
      this.render()
    })
  }
}

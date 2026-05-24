import { soundModule, SOUND_PRESETS } from '@/modules/sound'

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

    this.el.innerHTML = `
      ${this.expanded ? `
        <div class="sound-presets">
          ${SOUND_PRESETS.map(p => `
            <button class="sound-preset-btn ${soundModule.getCurrentPreset() === p.id && playing ? 'sound-preset-btn--active' : ''}"
                    data-preset="${p.id}" aria-label="${p.name}" title="${p.name}">
              <span>${p.emoji}</span>
              <span class="sound-preset-btn__name">${p.name}</span>
            </button>
          `).join('')}
          <button class="sound-preset-btn ${!playing ? 'sound-preset-btn--active' : ''}"
                  data-preset="stop" aria-label="Stop" title="Stop">
            <span>⏹</span>
            <span class="sound-preset-btn__name">Stop</span>
          </button>
        </div>
      ` : ''}

      <div class="sound-pill">
        <button class="sound-pill__toggle btn btn--icon" id="sound-expand"
                aria-label="${this.expanded ? 'Close presets' : 'Open presets'}"
                aria-expanded="${this.expanded}">
          <span>${playing ? (preset?.emoji ?? '🎵') : '🎵'}</span>
        </button>

        <span class="sound-pill__label">
          ${playing ? (preset?.name ?? 'Playing') : 'Sounds'}
        </span>

        <div class="sound-pill__volume">
          <input type="range" class="sound-volume-slider"
                 min="0" max="1" step="0.02"
                 value="${volume}"
                 aria-label="Volume"
                 ${!playing ? 'disabled' : ''}
          />
        </div>

        <button class="sound-pill__mute btn btn--icon"
                aria-label="${muted ? 'Unmute' : 'Mute'} (M)"
                ${!playing ? 'disabled' : ''}>
          ${muted
            ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`
            : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`
          }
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
      btn.addEventListener('click', async () => {
        const id = btn.dataset.preset!
        if (id === 'stop') {
          soundModule.stop()
        } else {
          try {
            btn.style.opacity = '0.5'
            await soundModule.play(id)
          } catch {
            // Show error in pill
            const label = this.el.querySelector('.sound-pill__label')
            if (label) label.textContent = 'Audio unavailable'
          } finally {
            btn.style.opacity = ''
          }
        }
        this.expanded = false
        this.render()
      })
    })

    this.el.querySelector<HTMLInputElement>('.sound-volume-slider')?.addEventListener('input', (e) => {
      soundModule.setVolume(parseFloat((e.target as HTMLInputElement).value))
    })

    this.el.querySelector('.sound-pill__mute')?.addEventListener('click', () => {
      soundModule.toggleMute()
      this.render()
    })
  }
}

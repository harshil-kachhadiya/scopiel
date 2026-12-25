/**
 * Plays the sound of the timer. A service worker cannot play sound, so the background script opens this page (nobody sees it)
 * with the name of the sound behind the #. It closes itself afterwards. The sounds are made here: there are no audio files.
 */
type Tone = { at: number; hz: number; length: number; volume: number; wave?: OscillatorType }

const SOUNDS: Record<string, Tone[]> = {
  chime: [0, 1.6].flatMap(t => [{ at: t, hz: 659.3, length: 1.1, volume: .32 }, { at: t + .22, hz: 784, length: 1.1, volume: .32 }, { at: t + .44, hz: 1046.5, length: 1.7, volume: .34 }]),
  bell:  [0, 1.9].flatMap(t => [[1, .34], [2.76, .16], [5.4, .07]].map(([n, volume]) => ({ at: t, hz: 587.3 * n, length: 2.4 / Math.sqrt(n), volume }))),
  beep:  [0, .9].flatMap(t => [0, .18, .36].map(d => ({ at: t + d, hz: 1318.5, length: .13, volume: .16, wave: 'triangle' as const }))),
}

const tones = SOUNDS[location.hash.slice(1)] ?? SOUNDS.chime
const audio = new AudioContext()
const start = audio.currentTime + .08
for (const t of tones) {
  const o = audio.createOscillator(), g = audio.createGain()
  o.type = t.wave ?? 'sine'
  o.frequency.value = t.hz
  g.gain.setValueAtTime(0, start + t.at)
  g.gain.linearRampToValueAtTime(t.volume, start + t.at + .012)
  g.gain.exponentialRampToValueAtTime(.0001, start + t.at + t.length)
  o.connect(g).connect(audio.destination)
  o.start(start + t.at)
  o.stop(start + t.at + t.length)
}
setTimeout(() => window.close(), (Math.max(...tones.map(t => t.at + t.length)) + .4) * 1000)

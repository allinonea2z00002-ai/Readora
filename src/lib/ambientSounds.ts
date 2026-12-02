// Ambient sound synthesis engine — Web Audio API only.
// No audio files, no downloads, no dependencies.
//
// Every sound is generated locally from noise buffers + oscillators:
// - rain:   looped white noise through a bandpass (patter) with a slow
//           gain LFO so the patter breathes.
// - forest: soft brown noise (wind/leaves) + random bird chirps — short
//           sine glissandi scheduled at random intervals.
// - sea:    brown noise through a lowpass with a very slow gain LFO
//           (waves rolling in and out).
// - night:  a quiet noise bed + cricket chirps — high-frequency pulsed
//           sine bursts.
//
// Usage:
//   const handle = startAmbientSound(ctx, 'rain', 0.6)
//   handle.setVolume(0.4)   // 0..1
//   handle.stop()           // stops every node/timer it created
//
// The caller owns the AudioContext (create/resume/close it); this module
// only creates nodes inside it and cleans them up on stop().

export type AmbientSoundId = 'rain' | 'forest' | 'sea' | 'night'

export interface AmbientHandle {
  /** Volume 0..1 (smoothly ramped). */
  setVolume(volume: number): void
  /** Stop all oscillators, noise sources and timers; disconnect nodes. */
  stop(): void
}

interface Disposable {
  stop: () => void
}

const NOISE_SECONDS = 2

function noiseBuffer(ctx: AudioContext, kind: 'white' | 'brown'): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * NOISE_SECONDS)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1
    if (kind === 'white') {
      data[i] = white
    } else {
      // Brown noise: integrate white noise, leak a little so it stays bounded.
      last = (last + 0.02 * white) / 1.02
      data[i] = last * 3.5
    }
  }
  return buf
}

function loopedNoise(ctx: AudioContext, kind: 'white' | 'brown'): AudioBufferSourceNode {
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(ctx, kind)
  src.loop = true
  return src
}

/** Connect an LFO oscillator to an AudioParam (via a scaling gain node). */
function attachLfo(
  ctx: AudioContext,
  freqHz: number,
  amount: number,
  target: AudioParam,
  disposables: Disposable[],
): void {
  const osc = ctx.createOscillator()
  osc.frequency.value = freqHz
  const scaler = ctx.createGain()
  scaler.gain.value = amount
  osc.connect(scaler)
  scaler.connect(target)
  osc.start()
  disposables.push({
    stop: () => {
      try {
        osc.stop()
      } catch {
        /* already stopped */
      }
      osc.disconnect()
      scaler.disconnect()
    },
  })
}

/**
 * Schedule a repeating random-interval callback. Returns a stop function.
 * The callback runs after a random delay in [minMs, maxMs], then re-arms.
 */
function scheduleRandom(
  fn: () => void,
  minMs: number,
  maxMs: number,
  disposables: Disposable[],
): void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let alive = true
  const arm = () => {
    if (!alive) return
    const delay = minMs + Math.random() * (maxMs - minMs)
    timer = setTimeout(() => {
      if (!alive) return
      fn()
      arm()
    }, delay)
  }
  arm()
  disposables.push({
    stop: () => {
      alive = false
      if (timer !== null) clearTimeout(timer)
    },
  })
}

/** One short bird chirp: a sine glissando up and back down. */
function birdChirp(ctx: AudioContext, out: GainNode, when: number): void {
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  const f0 = 2300 + Math.random() * 900
  osc.frequency.setValueAtTime(f0, when)
  osc.frequency.exponentialRampToValueAtTime(f0 * 1.5, when + 0.09)
  osc.frequency.exponentialRampToValueAtTime(f0 * 0.9, when + 0.22)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, when)
  g.gain.linearRampToValueAtTime(0.14, when + 0.03)
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.26)
  osc.connect(g)
  g.connect(out)
  osc.start(when)
  osc.stop(when + 0.3)
}

/** One cricket call: 3 quick high-frequency pulses. */
function cricketCall(ctx: AudioContext, out: GainNode, when: number): void {
  const freq = 4000 + Math.random() * 600
  for (let p = 0; p < 3; p++) {
    const t = when + p * 0.09
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.05, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055)
    osc.connect(g)
    g.connect(out)
    osc.start(t)
    osc.stop(t + 0.08)
  }
}

function buildRain(ctx: AudioContext, out: GainNode, d: Disposable[]): void {
  const src = loopedNoise(ctx, 'white')
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1400
  band.Q.value = 0.7
  const low = ctx.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.value = 3800
  const layer = ctx.createGain()
  layer.gain.value = 0.55
  src.connect(band)
  band.connect(low)
  low.connect(layer)
  layer.connect(out)
  src.start()
  d.push({
    stop: () => {
      try {
        src.stop()
      } catch {
        /* already stopped */
      }
      src.disconnect()
      band.disconnect()
      low.disconnect()
      layer.disconnect()
    },
  })
  // Patter LFO: rain intensity breathes slowly.
  attachLfo(ctx, 0.7, 0.12, layer.gain, d)
  attachLfo(ctx, 0.23, 0.08, layer.gain, d)
}

function buildForest(ctx: AudioContext, out: GainNode, d: Disposable[]): void {
  const src = loopedNoise(ctx, 'brown')
  const low = ctx.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.value = 480
  const layer = ctx.createGain()
  layer.gain.value = 0.5
  src.connect(low)
  low.connect(layer)
  layer.connect(out)
  src.start()
  d.push({
    stop: () => {
      try {
        src.stop()
      } catch {
        /* already stopped */
      }
      src.disconnect()
      low.disconnect()
      layer.disconnect()
    },
  })
  attachLfo(ctx, 0.11, 0.1, layer.gain, d)
  // Birdsong at random intervals; sometimes a quick double chirp.
  scheduleRandom(
    () => {
      const now = ctx.currentTime + 0.02
      birdChirp(ctx, out, now)
      if (Math.random() < 0.4) birdChirp(ctx, out, now + 0.32)
    },
    2500,
    7000,
    d,
  )
}

function buildSea(ctx: AudioContext, out: GainNode, d: Disposable[]): void {
  const src = loopedNoise(ctx, 'brown')
  const low = ctx.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.value = 420
  const layer = ctx.createGain()
  layer.gain.value = 0.6
  src.connect(low)
  low.connect(layer)
  layer.connect(out)
  src.start()
  d.push({
    stop: () => {
      try {
        src.stop()
      } catch {
        /* already stopped */
      }
      src.disconnect()
      low.disconnect()
      layer.disconnect()
    },
  })
  // Slow swell: waves rolling in (~12 s) with a smaller secondary swell.
  attachLfo(ctx, 0.08, 0.32, layer.gain, d)
  attachLfo(ctx, 0.17, 0.1, layer.gain, d)
}

function buildNight(ctx: AudioContext, out: GainNode, d: Disposable[]): void {
  const src = loopedNoise(ctx, 'brown')
  const low = ctx.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.value = 280
  const layer = ctx.createGain()
  layer.gain.value = 0.35
  src.connect(low)
  low.connect(layer)
  layer.connect(out)
  src.start()
  d.push({
    stop: () => {
      try {
        src.stop()
      } catch {
        /* already stopped */
      }
      src.disconnect()
      low.disconnect()
      layer.disconnect()
    },
  })
  // Crickets: soft calls every second or two, sometimes in a duet.
  scheduleRandom(
    () => {
      const now = ctx.currentTime + 0.02
      cricketCall(ctx, out, now)
      if (Math.random() < 0.35) cricketCall(ctx, out, now + 0.5)
    },
    1200,
    2600,
    d,
  )
}

const BUILDERS: Record<AmbientSoundId, (ctx: AudioContext, out: GainNode, d: Disposable[]) => void> = {
  rain: buildRain,
  forest: buildForest,
  sea: buildSea,
  night: buildNight,
}

/**
 * Start one ambient sound inside an existing AudioContext.
 * Only one sound per handle — call stop() (or start a new one) before
 * starting another. The returned handle's stop() disconnects and stops
 * every node and timer this sound created.
 */
export function startAmbientSound(
  ctx: AudioContext,
  id: AmbientSoundId,
  volume: number,
): AmbientHandle {
  const disposables: Disposable[] = []
  const master = ctx.createGain()
  // Per-sound base level keeps the loudest sound (rain) from dominating.
  const baseLevel = id === 'rain' ? 0.5 : id === 'sea' ? 0.55 : id === 'forest' ? 0.6 : 0.7
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  master.gain.value = clamp(volume) * baseLevel
  master.connect(ctx.destination)
  disposables.push({ stop: () => master.disconnect() })

  BUILDERS[id](ctx, master, disposables)

  let stopped = false
  return {
    setVolume(volume: number) {
      if (stopped) return
      master.gain.setTargetAtTime(clamp(volume) * baseLevel, ctx.currentTime, 0.1)
    },
    stop() {
      if (stopped) return
      stopped = true
      // Stop in reverse creation order so downstream nodes go quiet first.
      for (let i = disposables.length - 1; i >= 0; i--) {
        disposables[i].stop()
      }
    },
  }
}

import { chords, soundGroups, type Osc, type Wave, type Patch, clamp } from './model.ts'
const tau = 2 * Math.PI
export const hz = (n: number) => 440 * 2 ** ((n - 69) / 12)
export function random(seed = 19) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
}
export const oneShot = (name: string) =>
  soundGroups.Drums.includes(name) || soundGroups.Effects.includes(name)
export const rate = 22050
// The same deterministic audio source drives the waveform overview and playback.
export function sampleData(key: string) {
  const beat = 60 / 128
  const choir = key === 'choir' || key === 'tail',
    kick = key === 'kick' || key === 'kickfill',
    snare = key === 'snare',
    wind = key === 'wind'
  const dur =
    choir && key === 'choir'
      ? 16 * beat
      : key === 'kickfill'
        ? 4 * beat
        : kick || snare || wind || choir
          ? 8 * beat
          : soundGroups.Effects.includes(key)
            ? 2.5
            : /Crash/.test(key)
              ? 1.5
              : 0.75
  const data = new Float32Array(Math.round(dur * rate)),
    rand = random()
  if (kick || snare) {
    const hits = snare
      ? [1, 3, 5, 7, 7.72]
      : key === 'kick'
        ? [0, 1, 2, 3, 4, 5, 6, 6.75, 7]
        : [0, 1, 2, 2.5, 3, 3.5, 3.75]
    const src = sampleData(kick ? 'Crypt Kick' : 'Ash Snare')
    hits.forEach((pos) => {
      const idx = Math.round(pos * rate * beat)
      for (let i = 0; i < src.length && idx + i < data.length; i++)
        data[idx + i] += src[i] * (pos % 1 ? 0.54 : 1)
    })
  } else if (choir) {
    const size = Math.round(4 * beat * rate)
    for (let bar = 0; bar < (key === 'choir' ? 4 : 2); bar++) {
      const chord = chords[bar + (key === 'tail' ? 2 : 0)]
      for (let i = 0; i < size && bar * size + i < data.length; i++) {
        const t = i / rate,
          u = i / size
        let sum = 0
        for (let j = 0; j < 4; j++) {
          const p = t * tau * hz(chord[j]) + Math.sin(28 * t + j) * 0.051
          sum +=
            Math.sin(p) +
            0.52 * Math.sin(p * 1.006) +
            0.23 * Math.sin(p * 2.01) +
            0.15 * Math.sin(p * 3) +
            0.16 * Math.sin(p * 4.99)
        }
        data[bar * size + i] =
          0.085 * sum * Math.min(1, u * 10, (1 - u) * 8) * (0.81 + 0.18 * Math.sin(t * 7))
      }
    }
  } else {
    let lp = 0,
      lp2 = 0,
      last = 0
    const isKick = /Kick/.test(key),
      isSnare = /Snare|Clap/.test(key),
      hat = /Hat|Crash/.test(key)
    const decay = key === 'Silver Hat' ? 50 : key === 'Open Hat' ? 10 : 4
    for (let i = 0; i < data.length; i++) {
      const t = i / rate,
        u = i / data.length,
        noise = rand(),
        hp = noise - last
      lp += 0.12 * (noise - lp)
      lp2 += 0.04 * (lp - lp2)
      last = noise
      let x: number
      if (isKick) {
        const phi = t * (key === 'Deep Kick' ? 42 : 51) + 4 * (1 - Math.exp(-46 * t))
        x = Math.tanh(1.8 * Math.sin(tau * phi)) * Math.exp(-9 * t) + 0.13 * noise * Math.exp(-110 * t)
      } else if (isSnare) {
        const clap = key === 'Ritual Clap',
          a = clap && t < 0.042 ? t % 0.014 : t - (clap ? 0.042 : 0)
        x =
          ((noise - lp) * 0.63 + lp * 0.5) * Math.exp(-a * (key === 'Vinyl Snare' ? 12 : 17)) +
          (clap ? 0 : 0.42 * Math.sin(tau * (187 * t + 0.7 * (1 - Math.exp(-70 * t)))) * Math.exp(-24 * t))
      } else if (hat) x = (hp * 0.35 + Math.sin(tau * t * 7350) * 0.1) * Math.exp(-decay * t)
      else if (/Rim|Tom/.test(key))
        x =
          0.6 *
          Math.sin(tau * (key === 'Iron Rim' ? 780 : 124) * t + 4 * (1 - Math.exp(-42 * t))) *
          Math.exp(-(key === 'Iron Rim' ? 56 : 9) * t)
      else if (key === 'Thunder') x = lp2 * 4 * Math.exp(-t)
      else if (key === 'White Noise') x = noise * 0.5
      else if (key === 'Reverse Cymbal') x = hp * 0.38 * u ** 2
      else
        x =
          (lp * 1.3 + lp2 * 1.7 + 0.05 * Math.sin(170 * t * t + 500 * t)) *
          (0.18 + 0.82 * u) *
          Math.min(1, u * 6, (1 - u) * 16)
      data[i] = clamp(x * Math.min(1, (1 - u) * 50), -1, 1)
    }
  }
  return data
}
export function patchFor(name: string): Patch {
  const osc = (wave: Wave, semis = 0, level = 1, spread = 0): Osc => ({ wave, level, semis, spread })
  const voice = (osc: Osc[], a: number, d: number, s: number, r: number, cut: number): Patch => ({
    name,
    source: 'Aureyx',
    osc,
    a,
    d,
    s,
    r,
    cut,
  })
  switch (name) {
    case 'Felt Piano':
      return voice(
        [osc('triangle'), osc('sine', 12, 0.25), osc('sine', 19, 0.11)],
        0.006,
        0.73,
        0.12,
        0.49,
        3100,
      )
    case 'Glass Bell':
    case 'Music Box':
      return voice(
        [osc('sine'), osc('sine', name === 'Music Box' ? 12 : 19.08, 0.35), osc('sine', 27.52, 0.12)],
        0.003,
        0.35,
        0.12,
        0.44,
        8000,
      )
    case 'Pipe Organ':
      return voice(
        [osc('sine'), osc('sine', 12, 0.8), osc('sine', 19, 0.38), osc('sine', 24, 0.16)],
        0.04,
        0.53,
        0.8,
        0.27,
        4000,
      )
    case 'Midnight Keys':
      return voice([osc('sine'), osc('triangle', 12, 0.3, 4)], 0.015, 1.1, 0.12, 0.45, 2300)
    case 'Sub Bass':
      return voice([osc('sine', 0, 1), osc('triangle', 12, 0.23)], 0.009, 0.28, 0.77, 0.095, 620)
    case 'Saw Bass':
    case 'Reese Bass':
    case 'Plucked Bass':
      return voice(
        [osc('sawtooth', 0, 0.77, name === 'Reese Bass' ? 9 : 0), osc('sine', -12, 0.84)],
        0.007,
        0.22,
        name === 'Plucked Bass' ? 0.14 : 0.73,
        0.12,
        1050,
      )
    case 'Ghost Choir':
    case 'Chapel Pad':
    case 'Vesper Strings':
      return voice(
        [
          osc(name === 'Vesper Strings' ? 'sawtooth' : 'triangle', 0, 0.85, 8),
          osc('sine', 12, 0.55),
          osc('sine', 19, 0.18),
        ],
        0.24,
        0.62,
        0.7,
        0.86,
        1700,
      )
    case 'Crystal Pluck':
      return voice([osc('square', 0, 0.6), osc('sine', 12, 0.6)], 0.005, 0.2, 0.08, 0.15, 2100)
    case 'Soft Triangle':
      return voice([osc('triangle')], 0.05, 0.33, 0.63, 0.36, 4000)
    default:
      return voice(
        [osc(name === 'Pulse Lead' ? 'square' : 'sawtooth', 0, 0.77, 6), osc('triangle', -12, 0.56)],
        0.012,
        0.3,
        0.55,
        0.22,
        2950,
      )
  }
}

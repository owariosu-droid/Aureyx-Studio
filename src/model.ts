import levels from './levels.json' with { type: 'json' }
export const palette = [
  '#b699ff',
  '#849fff',
  '#68d1e8',
  '#62d9ad',
  '#f5ad66',
  '#fa827d',
  '#e689c6',
  '#d49afa',
  '#d8ce78',
  '#8bcdc3',
]
export const uid = () => Math.random().toString(36).slice(2, 12)
export const clamp = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Number.isFinite(x) ? x : min))
export const quant = (x: number, grid: number) => Math.round(x / grid) * grid
export const noteName = (n: number) =>
  'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ')[n % 12] + (Math.floor(n / 12) - 1)
export const bare = (s: string) => s.replace(/\.[^.]+$/, '')
export const base = (s: string) => s.split(/[\\/]/).pop()!
export const pad = (n: number, l = 2) => String(n).padStart(l, '0')
export const db = (v: number) => (v > 0 ? (20 * Math.log10(v)).toFixed(1) : '−∞')
export type Wave = 'sawtooth' | 'sine' | 'triangle' | 'square'
export type Osc = {
  wave: Wave
  semis: number
  level: number
  table?: number[]
  pan?: number
  spread?: number
}
export type Patch = {
  name: string
  source: string
  osc: Osc[]
  a: number
  d: number
  s: number
  r: number
  cut: number
}
export type Note = { id: string; t: number; n: number; d: number; v: number }
export type Pattern = { id: string; name: string; len: number; parts: Record<string, Note[]> }
export type Clip = {
  id: string
  track: string
  start: number
  len: number
  offset: number
  pattern?: string
  audio?: string
  name?: string
  muted?: boolean
  gain?: number
  pitch?: number
  reverse?: boolean
  fadeIn?: number
  fadeOut?: number
}
export type Mix = {
  id: string
  name: string
  color: string
  vol: number
  pan: number
  reference?: number[]
  midHz?: number
  midQ?: number
  envelope?: GainPoint[]
  mute: boolean
  solo: boolean
  eq: boolean
  low: number
  mid: number
  high: number
  comp: boolean
  threshold: number
  ratio: number
  delay: number
  verb: number
  drive: number
  cut: number
}
export type Track = Mix & { sound: string; sample?: string; missing?: string; patch?: Patch }
export type Song = {
  version: 1
  name: string
  bpm: number
  num: number
  den: number
  tracks: Track[]
  master: Mix
  patterns: Pattern[]
  clips: Clip[]
  markers: { name: string; t: number }[]
  loop: [number, number]
  report?: string[]
}
export function mixer(id: string, name: string, color: string): Mix {
  return {
    id,
    name,
    color,
    vol: 0.78,
    pan: 0,
    mute: false,
    solo: false,
    eq: true,
    low: 0,
    mid: 0,
    high: 0,
    comp: false,
    threshold: -20,
    ratio: 3,
    delay: 0,
    verb: 0,
    drive: 0,
    cut: 20000,
  }
}
export const track = (i: number, name: string, sound = 'Felt Piano'): Track => ({
  ...mixer(uid(), name, palette[i % palette.length]),
  sound,
})
export const pattern = (name: string, len = 4): Pattern => ({ name, len, parts: {}, id: uid() })
export const clip = (track: string, start: number, len: number, pattern?: string): Clip => ({
  id: uid(),
  track,
  start,
  len,
  offset: 0,
  pattern,
})
export const note = (t: number, n: number, d: number, v = 0.82): Note => ({ id: uid(), t, n, d, v })
export const barSize = (s: Song) => (s.num * 4) / s.den
export const endOf = (s: Song) => s.clips.reduce((v, c) => Math.max(v, c.start + c.len), barSize(s))
export const active = (t: Mix, tracks: Mix[]) =>
  !t.mute && (t.id === 'master' || t.solo || !tracks.some((v) => v.solo))
export function empty(): Song {
  return {
    version: 1,
    name: 'Untitled',
    bpm: 128,
    num: 4,
    den: 4,
    tracks: [],
    clips: [],
    patterns: [],
    markers: [],
    master: { ...mixer('master', 'Master', palette[0]), vol: 0.9 },
    loop: [0, 16],
  }
}
export function blank() {
  const s = empty()
  s.patterns = [pattern('Pattern 1')]
  s.tracks = [
    track(0, 'Felt Piano'),
    track(1, 'Kick', 'Crypt Kick'),
    track(2, 'Snare', 'Ash Snare'),
    track(3, 'Closed Hat', 'Silver Hat'),
  ]
  return s
}
export const chords = [
  [50, 57, 65, 69],
  [46, 53, 62, 65],
  [41, 48, 57, 60],
  [48, 55, 64, 67],
]
export function demo() {
  const s = empty()
  s.name = 'Nocturne'
  s.master.reference = levels[8]
  s.markers = [
    { t: 0, name: 'Intro' },
    { t: 16, name: 'Verse' },
    { t: 32, name: 'Build' },
    { t: 48, name: 'Drop' },
  ]
  s.loop = [0, 64]
  const rows: [string, string, number, number, number, number][] = [
    ['Dark Piano', 'Felt Piano', 0.74, -0.1, 0.32, 0.12],
    ['Choir Pad', 'Ghost Choir', 0.54, 0.14, 0.36, 0],
    ['Bell Arp', 'Glass Bell', 0.55, 0.22, 0.2, 0.25],
    ['808 Bass', 'Sub Bass', 0.83, 0, 0, 0],
    ['Kick', 'Crypt Kick', 0.89, 0, 0, 0],
    ['Snare', 'Ash Snare', 0.64, -0.08, 0.16, 0],
    ['Hi-Hats', 'Silver Hat', 0.48, 0.18, 0.08, 0],
    ['Atmosphere', 'Nightfall', 0.42, -0.22, 0.26, 0.08],
  ]
  s.tracks = rows.map(([name, sound, vol, pan, verb, delay], i) => ({
    ...track(i, name, sound),
    vol,
    pan,
    verb,
    delay,
    reference: levels[i],
    comp: i === 0 || i === 4,
    mid: i === 0 ? 1.5 : 0,
  }))
  const add = (i: number, name: string, len: number, notes: Note[], at: number[]) => {
    const p = pattern(name, len),
      id = s.tracks[i].id
    p.parts[id] = notes
    s.patterns.push(p)
    for (const t of at) s.clips.push(clip(id, t, len, p.id))
  }
  const audio = (i: number, name: string, key: string, len: number, at: number[]) => {
    for (const t of at) s.clips.push({ ...clip(s.tracks[i].id, t, len), audio: 'factory:' + key, name })
  }
  const piano = (v: number) =>
    chords.flatMap((ch, b) =>
      ch.flatMap((n, i) => [
        note(b * 4 + i * 0.025, n, i === 0 ? 3.7 : 1.45, 0.69 - i * 0.04),
        ...(i > 0 ? [note(b * 4 + 2 + (i - 1) * 0.25, n + (v && i === 2 ? 12 : 0), 1.33, 0.48)] : []),
      ]),
    )
  add(0, 'Nocturne', 16, piano(0), [0, 16, 48])
  add(0, 'Nocturne II', 16, piano(1), [32])
  audio(1, 'Ghost Choir', 'choir', 16, [0, 32, 48])
  audio(1, 'Choir Tail', 'tail', 8, [24])
  const arp = chords.flatMap((ch, b) =>
    [1, 2, 3, 2, 1, 3, 2, 3].map((i, j) =>
      note(4 * b + j / 2, ch[i] + 12 + (j === 7 && b % 2 ? 12 : 0), 0.32, j % 2 ? 0.5 : 0.86),
    ),
  )
  add(2, 'Bell Sequence', 16, arp, [16, 48])
  add(2, 'Bell Fill', 8, arp.slice(0, 16), [32])
  const bass = chords.flatMap((ch, i) =>
    [0, 1.5, 2.5, 3.25].map((t, j) =>
      note(i * 4 + t, ch[0] - (ch[0] > 47 ? 24 : 12) + (j === 3 ? 12 : 0), [1.21, 0.78, 0.68, 0.55][j]),
    ),
  )
  add(3, 'Deep Sub', 16, bass, [16, 32, 48])
  add(
    3,
    'Sub Intro',
    8,
    bass.slice(8).map((n) => ({ ...n, t: n.t - 8, id: uid() })),
    [8],
  )
  audio(4, 'Crypt Kick', 'kick', 8, [8, 16, 24, 32, 48, 56])
  audio(4, 'Kick Fill', 'kickfill', 4, [40])
  audio(5, 'Ash Snare', 'snare', 8, [16, 24, 32, 40, 48, 56])
  const hats = Array.from({ length: 32 }, (_, i) =>
    note(i / 4, 60 + (i % 8 === 7 ? 3 : 0), 0.15, [0.52, 0.25, 0.82, 0.31][i % 4]),
  )
  add(6, 'Hat Roll', 8, hats, [8, 16, 24, 32, 48, 56])
  audio(7, 'Nightfall', 'wind', 8, [0, 24, 40, 56])
  return s
}
export function patternSong(s: Song, p: Pattern): Song {
  return {
    ...s,
    clips: s.tracks.filter((t) => p.parts[t.id]?.length).map((t) => clip(t.id, 0, p.len, p.id)),
    loop: [0, p.len],
  }
}
export function setPart(p: Pattern, id: string, notes: Note[]): Pattern {
  return { ...p, parts: { ...p.parts, [id]: notes } }
}
export const soundGroups: Record<string, string[]> = {
  Drums: [
    'Crypt Kick',
    'Ash Snare',
    'Ritual Clap',
    'Silver Hat',
    'Open Hat',
    'Iron Rim',
    'Tomb Tom',
    'Dark Crash',
    'Deep Kick',
    'Vinyl Snare',
  ],
  Bass: ['Sub Bass', 'Reese Bass', 'Saw Bass', 'Plucked Bass'],
  Keys: ['Felt Piano', 'Glass Bell', 'Pipe Organ', 'Music Box', 'Midnight Keys'],
  Synths: [
    'Velvet Lead',
    'Pulse Lead',
    'Crystal Pluck',
    'Soft Triangle',
    'Ghost Choir',
    'Chapel Pad',
    'Vesper Strings',
  ],
  Effects: ['Nightfall', 'Reverse Cymbal', 'White Noise', 'Thunder'],
}
export const sounds = Object.values(soundGroups).flat()
export function guessSound(name: string) {
  const map = [
    [/kick|bd\b/i, 'Crypt Kick'],
    [/snare|\bsd\b/i, 'Ash Snare'],
    [/clap/i, 'Ritual Clap'],
    [/open.hat|\boh\b/i, 'Open Hat'],
    [/hat|hh\b|shaker/i, 'Silver Hat'],
    [/cym|crash|ride/i, 'Dark Crash'],
    [/bass|808|sub/i, 'Sub Bass'],
    [/pad|choir|voc/i, 'Ghost Choir'],
    [/bell/i, 'Glass Bell'],
    [/pluck|arp/i, 'Crystal Pluck'],
    [/lead|serum|saw|vital/i, 'Velvet Lead'],
    [/strings/i, 'Vesper Strings'],
  ] as const
  return map.find(([re]) => re.test(name))?.[1] || 'Felt Piano'
}
export type GainPoint = { t: number; v: number }
export function envelopeAt(points: GainPoint[], time: number) {
  if (!points.length) return 1
  let last = points[0]
  if (time <= last.t) return last.v
  for (const point of points) {
    if (point.t > time) return last.v + ((point.v - last.v) * (time - last.t)) / (point.t - last.t)
    last = point
  }
  return last.v
}

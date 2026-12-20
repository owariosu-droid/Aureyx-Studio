import { type Clip, type Song, type Track, type Note } from './model.ts'
export type Hit = { at: number; d: number; c: Clip; t: Track; n?: Note }
export function events(s: Song) {
  const tracks = new Map(s.tracks.map((t) => [t.id, t])),
    patterns = new Map(s.patterns.map((p) => [p.id, p]))
  const seq: Hit[] = []
  for (const c of s.clips) {
    const t = tracks.get(c.track)
    if (!t || c.muted) continue
    if (c.audio) {
      seq.push({ at: c.start, d: c.len, c, t })
      continue
    }
    const pat = patterns.get(c.pattern!)
    if (!pat) continue
    for (const n of pat.parts[t.id] || []) {
      const a = n.t - c.offset,
        d = Math.min(c.len, a + n.d) - Math.max(0, a)
      if (d > 0) seq.push({ at: c.start + Math.max(0, a), d, c, t, n })
    }
  }
  return seq.sort((a, b) => a.at - b.at)
}

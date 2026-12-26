import type { Clip, Song, Track, Note } from './model.ts'
export type Hit = { at: number; d: number; c: Clip; t: Track; n?: Note }

// Prefix ends let a seek find long clips or sustained notes that started earlier.
// Each index belongs to one immutable array and disappears when the array does.
export function intervals<T>(items: T[], start: (item: T) => number, length: (item: T) => number) {
  const sorted = items.slice().sort((a, b) => start(a) - start(b))
  const ends = new Float64Array(sorted.length)
  let end = -Infinity
  for (let i = 0; i < sorted.length; i++) {
    end = Math.max(end, start(sorted[i]) + length(sorted[i]))
    ends[i] = end
  }
  return (from: number, to: number) => {
    let lo = 0,
      hi = ends.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (ends[mid] <= from) lo = mid + 1
      else hi = mid
    }
    const result: T[] = []
    for (let i = lo; i < sorted.length; i++) {
      const item = sorted[i],
        at = start(item)
      if (at >= to) break
      if (at + length(item) > from) result.push(item)
    }
    return result
  }
}
const noteIndexes = new WeakMap<Note[], ReturnType<typeof intervals<Note>>>()
function noteRange(notes: Note[]) {
  let range = noteIndexes.get(notes)
  if (!range) {
    range = intervals(
      notes,
      (n) => n.t,
      (n) => n.d,
    )
    noteIndexes.set(notes, range)
  }
  return range
}
export const clipRange = (clips: Clip[]) =>
  intervals(
    clips,
    (c) => c.start,
    (c) => c.len,
  )
export function score(s: Song) {
  const tracks = new Map(s.tracks.map((t) => [t.id, t]))
  const patterns = new Map(s.patterns.map((p) => [p.id, p]))
  const clips = clipRange(s.clips)
  return (from: number, to: number, includeHeld = true) => {
    const seq: Hit[] = []
    for (const c of clips(from, to)) {
      const t = tracks.get(c.track)
      if (!t || c.muted) continue
      if (c.audio) {
        if (includeHeld || c.start >= from) seq.push({ at: c.start, d: c.len, c, t })
        continue
      }
      const part = patterns.get(c.pattern!)?.parts[t.id]
      if (!part?.length) continue
      const base = c.start - c.offset
      for (const n of noteRange(part)(
        Math.max(from, c.start) - base - 1e-8,
        Math.min(to, c.start + c.len) - base + 1e-8,
      )) {
        const a = n.t - c.offset
        const at = c.start + Math.max(0, a)
        const d = Math.min(c.len, a + n.d) - Math.max(0, a)
        if (d > 0 && at < to && at + d > from && (includeHeld || at >= from)) seq.push({ at, d, c, t, n })
      }
    }
    return seq.sort((a, b) => a.at - b.at)
  }
}
export function events(s: Song) {
  return score(s)(0, Infinity)
}

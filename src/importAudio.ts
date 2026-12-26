import { bare, track, clip, guessSound, uid, type Song, type Clip } from './model.ts'
import { loadSample, media, type Media } from './engine.ts'
import { checkAbort, mediaLimit, sameAudio, yieldUI } from './media.ts'

export type Target = { track?: string; start?: number; assign?: boolean; relink?: boolean }
export type Placement = 'stack' | 'sequence'
export type Queue = { files: File[]; target: Target; ignored: string[] }
export type Issue = { name: string; reason: string }
export type BatchResult = { info: string; issues: Issue[] }
export type Item = { name: string; id: string; m: Media; matches: string[] }
const clean = (name: string) => name.normalize('NFC').trim().toLowerCase()
export function mediaUsage(s: Song) {
  const ids = new Set<string>()
  for (const t of s.tracks) if (t.sample) ids.add(t.sample)
  for (const c of s.clips) if (c.audio) ids.add(c.audio)
  return ids
}
export async function prepareAudio(
  s: Song,
  q: Queue,
  signal: AbortSignal,
  progress: (i: number, name: string) => void,
  opening = false,
) {
  const { files, target } = q
  const refs = mediaUsage(s)
  const sources = new Map<number, [string, Media][]>()
  let bytes = 0,
    reused = 0
  function add(id: string, m: Media) {
    if (!sources.has(m.bytes.size)) sources.set(m.bytes.size, [])
    sources.get(m.bytes.size)!.push([id, m])
    if (refs.has(id)) bytes += m.bytes.size
  }
  if (!opening) media.forEach((m, id) => add(id, m))
  const items: Item[] = [],
    issues: Issue[] = q.ignored.map((name) => ({ name, reason: 'Unsupported file type.' }))
  const matched = new Set<string>()
  for (const [i, f] of files.entries()) {
    const matches = s.tracks
      .filter((t) => t.missing && clean(t.missing) === clean(f.name) && !matched.has(t.id))
      .map((t) => t.id)
    if (target.relink && !matches.length) {
      if (!opening) issues.push({ name: f.name, reason: 'No missing source with this name.' })
      continue
    }
    progress(i, f.name)
    if (files.length > 1) await yieldUI()
    checkAbort(signal)
    try {
      let source: [string, Media] | undefined
      for (const pair of sources.get(f.size) || [])
        if (await sameAudio(pair[1].bytes, f, signal)) {
          source = pair
          break
        }
      const extra = source && refs.has(source[0]) ? 0 : f.size
      if (bytes + extra > mediaLimit) throw Error('The project would exceed 510 MB of embedded audio.')
      if (!source) {
        source = [uid(), await loadSample(f.name, f, signal)]
        add(...source)
      } else reused++
      const [id, m] = source
      refs.add(id)
      bytes += extra
      for (const key of matches) matched.add(key)
      items.push({ name: f.name, id, m, matches })
    } catch (e) {
      checkAbort(signal)
      issues.push({ name: f.name, reason: (e as Error).message || 'Cannot read this audio file.' })
    }
  }
  checkAbort(signal)
  return { items, issues, reused }
}
export function placeAudio(s: Song, items: Item[], target: Target, placement: Placement) {
  let cursor = target.start ?? 0,
    lane = target.track
  const clips: Clip[] = []
  const links = new Map<string, string>()
  for (const { id, name, m, matches } of items) {
    if (target.assign || matches.length) {
      for (const key of target.assign ? [target.track!] : matches) links.set(key, id)
      continue
    }
    if (!lane) {
      const t = track(s.tracks.length, bare(name), guessSound(name))
      lane = t.id
      s.tracks.push(t)
    }
    const c = { ...clip(lane, cursor, (m.buffer.duration * s.bpm) / 60), name: bare(name), audio: id }
    s.clips.push(c)
    clips.push(c)
    s.loop[1] = Math.max(s.loop[1], cursor + c.len)
    if (placement === 'sequence') cursor += c.len
    else lane = undefined
  }
  if (links.size) {
    for (const t of s.tracks)
      if (links.has(t.id)) {
        t.sample = links.get(t.id)
        t.patch = undefined
        t.missing = undefined
      }
    for (const c of s.clips)
      if (links.has(c.track) && c.audio?.startsWith('missing:')) c.audio = links.get(c.track)
  }
  return { clips, linked: links.size }
}

import { getTempo, parseFLPFile, trackIndexOf } from 'flpdiff/parser'
import {
  bare,
  base,
  barSize,
  clamp,
  clip,
  empty,
  endOf,
  guessSound,
  note,
  pattern,
  track,
  type Pattern,
  type Track,
} from './model.ts'

// Reject broken lengths before the binary decoder allocates any event arrays.
function check(data: ArrayBuffer) {
  if (data.byteLength < 22 || data.byteLength > 128 * 1024 * 1024)
    throw Error('Expected an FL Studio song under 128 MB.')
  const v = new DataView(data)
  if (
    v.getUint32(0) !== 0x464c6864 ||
    v.getUint32(4, true) !== 6 ||
    v.getUint32(14) !== 0x464c6474 ||
    v.getUint16(8, true) > 1 ||
    !v.getUint16(12, true) ||
    v.getUint32(18, true) !== data.byteLength - 22
  )
    throw Error('Invalid or incomplete FL Studio project header.')
  let count = 0
  for (let i = 22; i < data.byteLength;) {
    if (++count > 1500000) throw Error('Too many project events.')
    const op = v.getUint8(i++)
    let size = 0
    if (op < 192) size = op === 0xac ? 3 : 1 << (op >> 6)
    else
      for (let j = 0; ; j++) {
        if (i >= data.byteLength || j > 4) throw Error('Broken FL event length.')
        const b = v.getUint8(i++)
        size += (b & 127) * 128 ** j
        if (b < 128) break
      }
    i += size
    if (i > data.byteLength) throw Error('Truncated FL event data.')
  }
}
export function openFLP(data: ArrayBuffer, file: string, arrangementIndex = 0) {
  check(data)
  const project = parseFLPFile(data),
    s = empty(),
    ppq = project.header.ppq,
    meta = project.metadata
  const arrangements = project.arrangements,
    arr = arrangements[arrangementIndex] || arrangements[0]
  s.name = meta.title?.trim() || bare(file)
  s.bpm = clamp(getTempo(project) || 120, 10, 999)
  s.num = clamp(meta.timeSignatureNumerator || 4, 1, 32)
  s.den = [1, 2, 4, 8, 16, 32].includes(meta.timeSignatureDenominator || 0)
    ? meta.timeSignatureDenominator!
    : 4
  const bar = barSize(s)
  const byID = new Map<number, Track>(),
    patterns = new Map<number, Pattern>()
  const channel = (id: number) => {
    const found = byID.get(id)
    if (found) return found
    const c = project.channels.find((c) => c.iid === id),
      sample = c?.sample_path && base(c.sample_path)
    const name =
      c?.name ||
      (sample && bare(sample)) ||
      c?.plugin?.name ||
      c?.plugin?.internalName ||
      'Channel ' + (id + 1)
    const t = track(
      s.tracks.length,
      name,
      guessSound([name, sample, c?.plugin?.name, c?.plugin?.internalName].join(' ')),
    )
    if (sample) t.missing = sample
    if (c?.levels) {
      t.vol = clamp(c.levels.volume / 12800, 0, 1.4)
      t.pan = clamp(c.levels.pan / 6400 - 1, -1, 1)
    }
    t.mute = c?.enabled === false
    byID.set(id, t)
    s.tracks.push(t)
    return t
  }
  let notes = 0,
    skipped = 0,
    uncued = 0
  for (const raw of project.patterns) {
    const p = pattern(raw.name || 'Pattern ' + raw.id, bar)
    let end = 0
    for (const n of raw.notes) {
      const t = channel(n.channel_iid),
        at = n.position / ppq,
        d = !n.length || n.length > 0x7fffffff ? 0.25 : n.length / ppq
      if (at > 1000000 || d > 1000000 || n.key > 127) {
        skipped++
        continue
      }
      ;(p.parts[t.id] ??= []).push(note(at, n.key, d, clamp(n.velocity / 127, 0, 1)))
      end = Math.max(end, at + d)
      notes++
    }
    p.len = Math.max(end, raw.length ? raw.length / ppq : Math.ceil(end / bar) * bar, bar)
    patterns.set(raw.id, p)
    s.patterns.push(p)
  }
  const push = (c: ReturnType<typeof clip>) => {
    if (s.clips.length >= 100000) throw Error('This project exceeds the 100,000 clip limit.')
    s.clips.push(c)
  }
  for (const item of arr?.clips || []) {
    const start = item.position / ppq,
      len = item.length / ppq
    if (!len || len > 1000000 || start > 1000000) {
      skipped++
      continue
    }
    const muted = !!(item.item_flags & 0x1000) || arr.tracks[trackIndexOf(arr, item, meta)]?.enabled === false
    if (item.item_index > 0x5000) {
      const p = patterns.get(item.item_index - 0x5000)
      if (!p || !Object.keys(p.parts).length) {
        skipped++
        continue
      }
      // FL stores the same four bytes as a tick integer for patterns and float seconds for audio.
      const bytes = new DataView(new ArrayBuffer(4))
      bytes.setFloat32(0, item.start_offset, true)
      const raw = bytes.getInt32(0, true)
      const offset = raw >= 0 && raw < 100000000 ? raw / ppq : 0
      for (const id of Object.keys(p.parts)) push({ ...clip(id, start, len, p.id), muted, offset })
    } else {
      const c = project.channels.find((ch) => ch.iid === item.item_index)
      if (!c || c.kind === 'automation') {
        skipped++
        continue
      }
      const t = channel(c.iid),
        path = t.missing || t.name + '.wav'
      t.missing = path
      push({
        ...clip(t.id, start, len),
        audio: 'missing:' + path,
        name: t.name,
        muted,
        offset: (clamp(item.start_offset, 0, 86400) * s.bpm) / 60,
      })
    }
  }
  if (!s.clips.length) {
    let cursor = 0
    for (const p of s.patterns) {
      const ids = Object.keys(p.parts)
      if (!ids.length) continue
      for (const id of ids) push(clip(id, cursor, p.len, p.id))
      cursor += p.len
      uncued++
    }
  }
  for (const c of project.channels) if (c.kind !== 'automation' && !byID.has(c.iid)) channel(c.iid)
  if (!s.tracks.length) s.tracks = [track(0, 'Felt Piano')]
  if (!s.patterns.length) s.patterns.push(pattern('Pattern 1', bar))
  s.patterns.sort((a, b) => Number(!!Object.keys(b.parts).length) - Number(!!Object.keys(a.parts).length))
  s.markers = (arr?.timemarkers || [])
    .filter((m) => m.kind === 'marker' && m.name)
    .map((m) => ({ name: m.name!, t: m.position / ppq }))
  s.loop = [0, endOf(s)]
  const v = meta.version
  s.report = [
    'FL Studio ' +
      (v ? [v.major, v.minor, v.patch].join('.') : 'project') +
      ' · ' +
      s.bpm +
      ' BPM · ' +
      ppq +
      ' PPQ',
    notes +
      ' source notes · ' +
      s.patterns.length +
      (s.patterns.length === 1 ? ' pattern · ' : ' patterns · ') +
      s.clips.length +
      ' clips on ' +
      s.tracks.length +
      ' channel tracks.',
    ...(arrangements.length > 1
      ? [
          'Opened ' +
            (arr.name || 'arrangement 1') +
            ' of ' +
            arrangements.length +
            '. Other playlists were left out.',
        ]
      : []),
    ...(uncued ? ['No usable playlist placements. Patterns were laid out in sequence.'] : []),
    ...(skipped
      ? [
          skipped +
            (skipped === 1
              ? ' unsupported or empty item was skipped.'
              : ' unsupported or empty items were skipped.'),
        ]
      : []),
    'Channel sounds use Aureyx instruments unless matching samples are supplied. Plug-in states, automation, slide notes, stretching and mixer routing do not transfer. The original file stays intact.',
  ]
  return s
}

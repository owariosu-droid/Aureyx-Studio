import { zipSync, Zip, ZipPassThrough, strFromU8, strToU8 } from 'fflate'
import { parseMidi, writeMidi, type MidiEvent } from 'midi-file'
import {
  active,
  bare,
  barSize,
  clip,
  endOf,
  empty,
  guessSound,
  note,
  pattern,
  track,
  type Song,
  type Note,
} from './model.ts'
import { events } from './events.ts'
import { media, loadSample, render, waveFile, type Media } from './engine.ts'
import ArchiveReader from './archive.worker?worker&inline'
import { checkAbort } from './media.ts'
import FlpReader from './import.worker?worker&inline'
declare global {
  interface Window {
    webkit?: { messageHandlers?: { aureyx?: { postMessage: (data: string) => Promise<string> } } }
    macAction?: (tag: number) => void
  }
}
export const native = window.webkit?.messageHandlers?.aureyx
export const safe = (name: string) =>
  name
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .trim()
    .slice(0, 125) || 'Aureyx'
export async function preferences(key: string, value?: string) {
  try {
    if (value === undefined) return localStorage.getItem(key)
    localStorage.setItem(key, value)
  } catch {}
}
export async function save(blob: Blob, name: string, quick = false) {
  if (!native) throw Error('Open Aureyx Studio.app to save files.')
  if ((await native.postMessage((quick ? 'quick:' : 'save:') + name)) !== 'ok') return false
  try {
    // Limit the peak WebKit bridge allocation to one chunk, even for long exports.
    const size = 384 * 1024
    for (let i = 0; i < blob.size; i += size) {
      const text = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result).split(',')[1])
        r.onerror = () => reject(r.error)
        r.readAsDataURL(blob.slice(i, i + size))
      })
      await native.postMessage('data:' + text)
    }
    await native.postMessage('finish')
  } catch (e) {
    await native.postMessage('abort')
    throw e
  }
  return true
}
function zip(files: Record<string, Uint8Array>) {
  return new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' })
}
export function unpack(b: ArrayBuffer, signal: AbortSignal) {
  checkAbort(signal)
  return new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    const w = new ArchiveReader()
    function finish() {
      w.terminate()
      signal.removeEventListener('abort', abort)
    }
    function abort() {
      finish()
      reject(new DOMException('Import cancelled', 'AbortError'))
    }
    signal.addEventListener('abort', abort, { once: true })
    w.onmessage = ({ data }) => {
      finish()
      if (data.error) reject(Error(data.error))
      else resolve(data.data)
    }
    w.onerror = (e) => {
      finish()
      reject(Error(e.message || 'Could not read this ZIP.'))
    }
    w.postMessage(b, [b])
  })
}
// Store media in chunks so a save does not hold all inputs and a second full ZIP buffer.
export async function archive(s: Song, status?: (v: string) => void) {
  let total = 0
  const assets: Record<string, string> = {},
    chunks: BlobPart[] = []
  const zip = new Zip((err, data) => {
    if (err) throw err
    chunks.push(data as BlobPart)
  })
  const used = new Set([...s.tracks.map((t) => t.sample), ...s.clips.map((c) => c.audio)])
  for (const [id, m] of media)
    if (used.has(id)) {
      total += m.bytes.size
      if (total > 510 * 1024 * 1024) throw Error('Project media exceeds 510 MB. Trim the source files first.')
      status?.('Saving ' + m.name)
      assets[id] = m.name
      const entry = new ZipPassThrough(id + '.bin')
      zip.add(entry)
      const chunk = 1024 * 1024
      for (let i = 0; i < m.bytes.size; i += chunk)
        entry.push(new Uint8Array(await m.bytes.slice(i, i + chunk).arrayBuffer()), i + chunk >= m.bytes.size)
    }
  const json = strToU8(JSON.stringify({ song: s, assets }))
  if (total + json.length > 512 * 1024 * 1024) throw Error('Project exceeds 512 MB.')
  const project = new ZipPassThrough('project.json')
  zip.add(project)
  project.push(json, true)
  zip.end()
  return new Blob(chunks, { type: 'application/zip' })
}
export async function restore(b: ArrayBuffer, signal: AbortSignal, status: (v: string) => void) {
  const data = await unpack(b, signal),
    obj = JSON.parse(strFromU8(data['project.json'])),
    s: Song = obj.song
  if (
    s?.version !== 1 ||
    !Array.isArray(s.tracks) ||
    !s.tracks.length ||
    !s.patterns?.length ||
    !Array.isArray(s.clips) ||
    !s.master ||
    !(s.bpm >= 10 && s.bpm <= 999) ||
    !(s.num >= 1 && s.num <= 32 && s.den > 0 && s.den <= 32) ||
    !(s.loop[1] > s.loop[0] && s.loop[0] >= 0)
  )
    throw Error('Invalid Aureyx project.')
  const validName = (v: unknown) => typeof v === 'string'
  if (
    !validName(s.name) ||
    !Array.isArray(s.markers) ||
    !s.markers.every((m) => validName(m.name) && Number.isFinite(m.t)) ||
    !s.patterns.every((p) => validName(p.id) && validName(p.name) && Number.isFinite(p.len)) ||
    !s.tracks.every(
      (t) =>
        validName(t.sound) &&
        validName(t.id) &&
        validName(t.name) &&
        (!t.envelope || t.envelope.every((p) => Number.isFinite(p.t) && p.v >= 0 && p.v <= 1)),
    )
  )
    throw Error('Invalid Aureyx track data.')
  for (const p of s.patterns)
    for (const part of Object.values(p.parts)) {
      if (
        !Array.isArray(part) ||
        !part.every(
          (n) =>
            Number.isInteger(n.n) &&
            n.n >= 0 &&
            n.n <= 127 &&
            n.d > 0 &&
            Number.isFinite(n.t) &&
            n.v >= 0 &&
            n.v <= 1,
        )
      )
        throw Error('Invalid note data.')
    }
  const ids = new Set(s.tracks.map((t) => t.id))
  if (
    s.clips.some((c) => !ids.has(c.track) || !(c.start >= 0 && c.len > 0 && c.start + c.len <= 2000000)) ||
    s.patterns.some((p) => !p.parts || p.len <= 0 || !Object.values(p.parts).every(Array.isArray))
  )
    throw Error('Invalid pattern or clip data.')
  const loaded = new Map<string, Media>()
  for (const [id, name] of Object.entries(obj.assets)) {
    if (!/^[a-z\d]+$/i.test(id) || typeof name !== 'string' || !data[id + '.bin'])
      throw Error('Corrupt project media.')
    status('Opening ' + name)
    const file = new Blob([data[id + '.bin'] as BlobPart])
    delete data[id + '.bin']
    loaded.set(id, await loadSample(name, file, signal))
  }
  return { s, loaded }
}
export function readFLP(buffer: ArrayBuffer, name: string) {
  return new Promise<Song>((resolve, reject) => {
    const w = new FlpReader()
    const timer = setTimeout(() => {
      w.terminate()
      reject(Error('Reading the FL project took too long.'))
    }, 60000)
    w.onerror = (e) => {
      w.terminate()
      clearTimeout(timer)
      reject(Error(e.message || 'Cannot run FLP reader.'))
    }
    w.onmessage = (e) => {
      w.terminate()
      clearTimeout(timer)
      if (e.data.error) reject(Error(e.data.error))
      else resolve(e.data.song)
    }
    w.postMessage({ buffer, name }, [buffer])
  })
}
export function readMidi(b: Uint8Array, name: string) {
  const file = parseMidi(b),
    ppq = file.header.ticksPerBeat
  if (!ppq) throw Error('Only beat-timed MIDI files are supported.')
  const s = empty(),
    p = pattern('MIDI')
  s.name = bare(name)
  s.patterns = [p]
  s.bpm = 120
  let tempo = false,
    meter = false,
    latest = 0
  for (const stream of file.tracks) {
    let pos = 0,
      label = ''
    const map = new Map<number, Note[]>(),
      pending = new Map<string, Note>()
    for (const e of stream) {
      pos += e.deltaTime / ppq
      if (e.type === 'setTempo' && !tempo) {
        tempo = true
        s.bpm = 60000000 / e.microsecondsPerBeat
      }
      if (e.type === 'timeSignature' && !meter) {
        meter = true
        s.num = e.numerator
        s.den = e.denominator
      }
      if (e.type === 'trackName') label = e.text
      if (e.type === 'marker') s.markers.push({ t: pos, name: e.text })
      if (e.type !== 'noteOn' && e.type !== 'noteOff') continue
      const key = e.channel + '-' + e.noteNumber
      if (e.type === 'noteOn' && e.velocity) {
        const n = note(pos, e.noteNumber, 0.25, e.velocity / 127)
        pending.set(key, n)
        if (!map.has(e.channel)) map.set(e.channel, [])
        map.get(e.channel)!.push(n)
        latest = Math.max(latest, pos + 0.01)
      } else {
        const n = pending.get(key)
        if (n) n.d = Math.max(0.01, pos - n.t)
        pending.delete(key)
        latest = Math.max(latest, pos)
      }
    }
    for (const [ch, notes] of map) {
      const t = track(s.tracks.length, label || 'MIDI ' + (ch + 1), guessSound(label))
      s.tracks.push(t)
      p.parts[t.id] = notes
    }
  }
  if (!s.tracks.length) throw Error('No MIDI notes found.')
  if (!(s.num >= 1 && s.num <= 32 && s.den >= 1 && s.den <= 32 && s.bpm >= 10 && s.bpm <= 999))
    throw Error('Unsupported MIDI tempo or meter.')
  p.len = Math.ceil(latest / barSize(s)) * barSize(s)
  s.loop = [0, p.len]
  s.clips = s.tracks.map((t) => clip(t.id, 0, p.len, p.id))
  s.report = [
    'Imported MIDI notes and the first tempo and time signature. Program changes, tempo changes and controllers are not mapped.',
  ]
  return s
}
export function midi(s: Song) {
  const header: MidiEvent[] = [
    { type: 'setTempo', deltaTime: 0, microsecondsPerBeat: Math.round(6e7 / s.bpm) },
    {
      type: 'timeSignature',
      deltaTime: 0,
      numerator: s.num,
      denominator: s.den,
      metronome: 24,
      thirtyseconds: 8,
    },
    { type: 'endOfTrack', deltaTime: 0 },
  ]
  const tracks = [header],
    byTrack = new Map<string, ReturnType<typeof events>>()
  for (const h of events(s)) {
    if (!h.n) continue
    if (!byTrack.has(h.t.id)) byTrack.set(h.t.id, [])
    byTrack.get(h.t.id)!.push(h)
  }
  s.tracks.forEach((t, i) => {
    const stream: MidiEvent[] = []
    if (!active(t, s.tracks)) return
    const channel = i % 16
    for (const h of byTrack.get(t.id) || []) {
      if (!h.n || h.t.id !== t.id) continue
      const noteNumber = Math.max(0, Math.min(127, h.n.n + Math.round(h.c.pitch || 0)))
      const on = Math.round(h.at * 480)
      stream.push(
        { type: 'noteOn', deltaTime: on, channel, noteNumber, velocity: Math.round(h.n.v * 127) },
        {
          type: 'noteOff',
          deltaTime: Math.max(on + 1, Math.round((h.at + h.d) * 480)),
          channel,
          noteNumber,
          velocity: 0,
        },
      )
    }
    if (stream.length) {
      stream.sort((a, b) => a.deltaTime - b.deltaTime)
      let last = 0
      for (const e of stream) {
        const pos = e.deltaTime
        e.deltaTime -= last
        last = pos
      }
      tracks.push([
        { type: 'trackName', deltaTime: 0, text: t.name },
        ...stream,
        { type: 'endOfTrack', deltaTime: 0 },
      ])
    }
  })
  if (tracks.length < 2) throw Error('No audible MIDI parts. Audio clips require WAV export.')
  return new Uint8Array(
    writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: 480 }, tracks }),
  )
}
export type RenderOptions = {
  format: string
  bits: number
  rate: number
  normalize: boolean
  tail: boolean
  loop: boolean
}
export async function exportSong(s: Song, o: RenderOptions, status: (v: string) => void) {
  const name = safe(s.name)
  if (o.format === 'midi') return save(new Blob([midi(s)], { type: 'audio/midi' }), name + '.mid')
  const [a, b] = o.loop ? s.loop : [0, endOf(s)]
  const bounce = async (song: Song) =>
    waveFile(await render(song, o.rate, a, b, o.tail ? 2 : 0), o.bits, o.normalize)
  if (o.format === 'stems') {
    const files: Record<string, Uint8Array> = {}
    const used = new Set(
      s.clips.filter((c) => !c.muted && c.start < b && c.start + c.len > a).map((c) => c.track),
    )
    const audible = s.tracks.filter((t) => active(t, s.tracks) && used.has(t.id))
    if (!audible.length) throw Error('No audible tracks to render.')
    if ((((audible.length * (b - a + (o.tail ? s.bpm / 30 : 0)) * 60) / s.bpm) * o.rate * o.bits) / 4 > 480e6)
      throw Error('Choose a shorter loop or fewer solo tracks to keep stems under 480 MB.')
    for (const [i, t] of audible.entries()) {
      status('Rendering ' + (i + 1) + ' / ' + audible.length + ' · ' + t.name)
      files[i + 1 + ' ' + safe(t.name) + '.wav'] = await bounce({ ...s, tracks: [t] })
    }
    return save(zip(files), name + ' Stems.zip')
  }
  status('Rendering stereo mix…')
  return save(new Blob([await bounce(s)], { type: 'audio/wav' }), name + '.wav')
}

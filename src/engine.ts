import { type Osc, type Track, type Mix, type Song, clamp, endOf, uid, envelopeAt } from './model.ts'
import { hz, patchFor, sampleData, oneShot, rate } from './voices.ts'
import { score, type Hit } from './events.ts'
import { type Media, readAudio } from './media.ts'
export type { Media } from './media.ts'
export const media = new Map<string, Media>()
let context: AudioContext | undefined
let suspendTimer = 0
function idle(delay = 2800) {
  window.clearTimeout(suspendTimer)
  suspendTimer = window.setTimeout(() => {
    if (!engine.running && context?.state === 'running') void context.suspend()
  }, delay)
}
export const ctx = () => (context ??= new AudioContext({ latencyHint: 'interactive' }))
export function awaken() {
  window.clearTimeout(suspendTimer)
  const c = ctx()
  if (c.state !== 'running') void c.resume()
  return c
}
export async function loadSample(name: string, blob: Blob, signal?: AbortSignal) {
  try {
    return await readAudio(name, blob, (bytes) => ctx().decodeAudioData(bytes), signal)
  } finally {
    if (context && !engine.running) idle()
  }
}
const factory = new Map<string, AudioBuffer>()
function bufferFor(id: string) {
  if (!id.startsWith('factory:')) return media.get(id)?.buffer
  if (!factory.has(id)) {
    const data = sampleData(id.slice(8)),
      a = new AudioBuffer({ numberOfChannels: 1, length: data.length, sampleRate: rate })
    a.getChannelData(0).set(data)
    factory.set(id, a)
  }
  return factory.get(id)!
}
const reversed = new WeakMap<AudioBuffer, AudioBuffer>()
function reverse(b: AudioBuffer) {
  if (!reversed.has(b)) {
    const buf = new AudioBuffer({
      numberOfChannels: b.numberOfChannels,
      length: b.length,
      sampleRate: b.sampleRate,
    })
    for (let i = 0; i < b.numberOfChannels; i++) {
      const arr = buf.getChannelData(i)
      arr.set(b.getChannelData(i))
      arr.reverse()
    }
    reversed.set(b, buf)
  }
  return reversed.get(b)!
}
const shaper = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 4))
const viewers = new Map<string, number>()
export function watchMeter(id: string) {
  viewers.set(id, (viewers.get(id) || 0) + 1)
  engine.graph?.buses.get(id)?.monitor(true)
  return () => {
    const count = (viewers.get(id) || 1) - 1
    if (count) viewers.set(id, count)
    else {
      viewers.delete(id)
      engine.graph?.buses.get(id)?.monitor(false)
    }
  }
}
function bus(c: BaseAudioContext, m: Mix, dest: AudioNode, bpm: number, live: boolean) {
  const input = c.createGain(),
    low = c.createBiquadFilter(),
    mid = c.createBiquadFilter(),
    high = c.createBiquadFilter(),
    lp = c.createBiquadFilter()
  low.type = 'lowshelf'
  low.frequency.value = 170
  mid.type = 'peaking'
  mid.frequency.value = 1100
  mid.Q.value = 0.9
  high.type = 'highshelf'
  high.frequency.value = 6000
  lp.type = 'lowpass'
  lp.Q.value = -3
  const comp = m.comp ? c.createDynamicsCompressor() : null,
    pan = c.createStereoPanner(),
    vol = c.createGain()
  if (comp) {
    comp.attack.value = 0.006
    comp.release.value = 0.16
    comp.knee.value = 10
  }
  input.connect(low).connect(mid).connect(high).connect(lp)
  let out: AudioNode = lp
  const feedback: AudioNode[] = []
  let echo: AudioParam | undefined, room: AudioParam | undefined, drive: AudioParam | undefined
  if (m.drive) {
    const ws = c.createWaveShaper(),
      pre = c.createGain()
    drive = pre.gain
    pre.gain.value = m.drive * 5 + 0.35
    ws.curve = shaper
    out = out.connect(pre).connect(ws)
  }
  if (comp) out = out.connect(comp)
  const automation = m.envelope?.length ? c.createGain() : null
  if (automation) out = out.connect(automation)
  out.connect(pan).connect(vol).connect(dest)
  let meter: AnalyserNode[] | undefined
  let split: ChannelSplitterNode | undefined
  function monitor(on: boolean) {
    if (!live || on === !!split) return
    if (!on && split) {
      vol.disconnect(split)
      split.disconnect()
      split = undefined
      meter = undefined
    } else if (on) {
      const node = (split = c.createChannelSplitter(2))
      vol.connect(node)
      meter = [c.createAnalyser(), c.createAnalyser()]
      meter.forEach((v, i) => {
        v.fftSize = 512
        node.connect(v, i)
      })
    }
  }
  monitor(viewers.has(m.id))
  // Post-fader sends. A channel only incurs delay/reverb memory when it uses the send.
  if (m.delay) {
    const delay = c.createDelay((0.75 * 60) / bpm + 0.01),
      fb = c.createGain(),
      wet = c.createGain()
    delay.delayTime.value = (0.75 * 60) / bpm
    fb.gain.value = 0.36
    echo = wet.gain
    feedback.push(fb)
    wet.gain.value = m.delay
    vol.connect(delay).connect(fb).connect(delay)
    delay.connect(wet).connect(dest)
  }
  if (m.verb) {
    const wet = c.createGain()
    room = wet.gain
    wet.gain.value = m.verb * 0.47
    wet.connect(dest)
    for (const sec of [0.043, 0.061, 0.079, 0.101]) {
      const delay = c.createDelay(0.13),
        fb = c.createGain(),
        filt = c.createBiquadFilter()
      feedback.push(fb)
      fb.gain.value = 0.71
      delay.delayTime.value = sec
      filt.frequency.value = 4100
      vol.connect(delay).connect(filt).connect(fb).connect(delay)
      filt.connect(wet)
    }
  }
  const update = (t: Mix, on: boolean, immediate = false) => {
    const set = (p: AudioParam, v: number) => {
      if (immediate) p.value = v
      else p.setTargetAtTime(v, c.currentTime, 0.009)
    }
    set(vol.gain, on ? t.vol : 0)
    set(pan.pan, t.pan)
    if (echo) set(echo, t.delay)
    if (room) set(room, t.verb * 0.47)
    if (drive) set(drive, t.drive * 5 + 0.35)
    set(low.gain, t.eq ? t.low : 0)
    set(high.gain, t.eq ? t.high : 0)
    set(mid.gain, t.eq ? t.mid : 0)
    set(lp.frequency, Math.min(t.cut, c.sampleRate * 0.48))
    set(mid.frequency, t.midHz ?? 1100)
    set(mid.Q, t.midQ ?? 0.9)
    if (comp) {
      set(comp.threshold, t.threshold)
      set(comp.ratio, t.ratio)
    }
  }
  update(m, !m.mute, true)
  return {
    input,
    get meter() {
      return meter
    },
    monitor,
    update,
    vol,
    automation,
    dispose() {
      monitor(false)
      vol.disconnect()
      for (const node of feedback) node.disconnect()
    },
  }
}
type Bus = ReturnType<typeof bus>
function graph(c: BaseAudioContext, s: Song, live: boolean) {
  const sink = c.createGain(),
    master = bus(c, s.master, sink, s.bpm, live),
    buses = new Map<string, Bus>()
  const limiter = c.createDynamicsCompressor()
  limiter.threshold.value = -2
  limiter.ratio.value = 16
  limiter.knee.value = 2
  limiter.attack.value = 0.002
  limiter.release.value = 0.11
  sink.connect(limiter).connect(c.destination)
  buses.set('master', master)
  let state = s
  let currentTracks = new Map(s.tracks.map((t) => [t.id, t]))
  let solo = s.tracks.some((t) => t.solo)
  const get = (t: Track) => {
    if (!buses.has(t.id)) {
      const mix = currentTracks.get(t.id) || t
      const b = bus(c, mix, master.input, s.bpm, live)
      b.update(mix, !mix.mute && (!solo || mix.solo), true)
      buses.set(t.id, b)
    }
    return buses.get(t.id)!
  }
  const automate = (first: number, end: number, when: number) => {
    for (const t of s.tracks) {
      if (!t.envelope?.length) continue
      const g = get(t).automation!.gain,
        at = (b: number) => when + ((b - first) * 60) / s.bpm
      g.setValueAtTime(envelopeAt(t.envelope, first), when)
      for (const p of t.envelope) if (p.t > first && p.t < end) g.linearRampToValueAtTime(p.v, at(p.t))
      g.linearRampToValueAtTime(envelopeAt(t.envelope, end), at(end))
    }
  }
  return {
    sink,
    buses,
    get,
    master,
    automate,
    setState: (next: Song) => {
      if (state.master !== next.master) master.update(next.master, !next.master.mute)
      if (state.tracks !== next.tracks) {
        const soloed = next.tracks.some((t) => t.solo)
        for (const t of next.tracks) {
          if (soloed !== solo || currentTracks.get(t.id) !== t)
            buses.get(t.id)?.update(t, !t.mute && (!soloed || t.solo))
          currentTracks.set(t.id, t)
        }
        solo = soloed
      }
      state = next
    },
  }
}
const waves = new WeakMap<BaseAudioContext, WeakMap<number[], PeriodicWave>>()
function wavetable(c: BaseAudioContext, table: number[]) {
  if (!waves.has(c)) waves.set(c, new WeakMap())
  const cache = waves.get(c)!
  if (!cache.has(table)) {
    const a = new Float32Array(97),
      b = new Float32Array(97)
    for (let h = 1; h < a.length; h++)
      for (let j = 0; j < table.length; j++) {
        const arg = (2 * Math.PI * h * j) / table.length
        a[h] += table[j] * Math.cos(arg)
        b[h] += table[j] * Math.sin(arg)
      }
    cache.set(table, c.createPeriodicWave(a, b))
  }
  return cache.get(table)!
}
function hit(
  c: BaseAudioContext,
  out: AudioNode,
  h: Hit,
  when: number,
  d: number,
  skip: number,
  bpm: number,
  own?: (s: AudioScheduledSourceNode) => void,
) {
  const { t, n, c: cl } = h
  const id = cl.audio || t.sample || (!t.patch && oneShot(t.sound) ? 'factory:' + t.sound : '')
  const amp = c.createGain(),
    v = (n?.v ?? 1) * (cl.gain ?? 1),
    det = cl.pitch || 0
  amp.connect(out)
  if (id) {
    const b = bufferFor(id)
    if (!b) return
    const src = c.createBufferSource()
    src.buffer = cl.reverse ? reverse(b) : b
    const speed = 2 ** (((n?.n ?? 60) - 60 + det) / 12)
    src.playbackRate.value = speed
    const offset = ((cl.audio ? (cl.offset * 60) / bpm : 0) + skip) * speed
    const len = Math.min(cl.audio || t.sample ? d : Math.max(d, 0.64), (b.duration - offset) / speed)
    if (len <= 0.001) return
    const fi = Math.min(((cl.fadeIn || 0) * 60) / bpm, len * 0.49),
      fo = Math.min(((cl.fadeOut || 0) * 60) / bpm, len * 0.49)
    amp.gain.setValueAtTime(fi ? 0 : v * 0.68, when)
    if (fi) amp.gain.linearRampToValueAtTime(v * 0.68, when + fi)
    amp.gain.setValueAtTime(v * 0.68, when + len - Math.max(0.001, fo))
    amp.gain.linearRampToValueAtTime(0, when + len)
    src.connect(amp)
    src.start(when, offset)
    src.stop(when + len)
    own?.(src)
    return
  }
  const p = t.patch || patchFor(t.sound),
    a = Math.min(d * 0.85, p.a),
    at = when + a,
    end = when + d,
    decay = Math.min(p.d, end - at),
    peak = v * 0.29
  const filter = c.createBiquadFilter()
  filter.frequency.value = Math.min(p.cut, c.sampleRate * 0.47)
  filter.Q.value = -3
  filter.connect(amp)
  amp.gain.setValueAtTime(0, when)
  amp.gain.linearRampToValueAtTime(peak, at)
  amp.gain.exponentialRampToValueAtTime(Math.max(0.00001, peak * (1 - ((1 - p.s) * decay) / p.d)), at + decay)
  amp.gain.setTargetAtTime(0, end, p.r / 4)
  const play = (o: Osc, cents: number) => {
    const osc = c.createOscillator(),
      gain = c.createGain()
    if (o.table) osc.setPeriodicWave(wavetable(c, o.table))
    else osc.type = o.wave
    osc.frequency.value = clamp(hz((n?.n ?? 60) + o.semis + det + cents / 100), 10, 20000)
    gain.gain.value = o.level * (o.spread ? 0.56 : 1)
    osc.connect(gain)
    if (o.pan) {
      const stereo = c.createStereoPanner()
      stereo.pan.value = o.pan
      gain.connect(stereo).connect(filter)
    } else gain.connect(filter)
    osc.start(when)
    osc.stop(end + p.r * 1.8)
    own?.(osc)
  }
  for (const o of p.osc) {
    play(o, o.spread || 0)
    if (o.spread) play(o, -o.spread)
  }
}
let cancelPreview = () => {}
export function preview(t: Track, key = 60, dur = 0.55) {
  cancelPreview()
  const c = awaken(),
    out = c.createGain()
  out.gain.value = 0.58
  out.connect(c.destination)
  const h: Hit = {
    t,
    c: { id: uid(), track: t.id, start: 0, len: 4, offset: 0 },
    at: 0,
    d: 1,
    n: { id: uid(), v: 0.8, t: 0, d: 1, n: key },
  }
  hit(c, out, h, c.currentTime, dur, 0, 120)
  cancelPreview = () => {
    out.gain.setTargetAtTime(0, c.currentTime, 0.01)
    setTimeout(() => out.disconnect(), 65)
  }
  setTimeout(() => out.disconnect(), (dur + 3) * 1000)
  idle((dur + 3) * 1000)
  return cancelPreview
}
export const engine = {
  running: false,
  loop: true,
  click: false,
  position: 0,
  stopAt: 0,
  graph: null as ReturnType<typeof graph> | null,
  timer: 0,
  startTime: 0,
  from: 0,
  bpm: 120,
  finish: () => {},
  sources: new Set<AudioScheduledSourceNode>(),
  now() {
    if (!this.running) return this.position
    const b = (Math.max(0, ctx().currentTime - this.startTime) * this.bpm) / 60 + this.from
    return this.loop && b >= this.stopAt
      ? this.loopStart + ((b - this.stopAt) % (this.stopAt - this.loopStart))
      : b
  },
  loopStart: 0,
  stop() {
    if (!this.running) return
    this.position = this.now()
    this.running = false
    window.clearInterval(this.timer)
    const g = this.graph!
    g.sink.gain.setTargetAtTime(0, ctx().currentTime, 0.006)
    for (const s of this.sources) {
      try {
        s.stop(ctx().currentTime + 0.04)
      } catch {}
    }
    this.sources.clear()
    this.graph = null
    idle()
    setTimeout(() => {
      g.sink.disconnect()
      g.buses.forEach((b) => b.dispose())
    }, 60)
  },
  mix(s: Song) {
    this.graph?.setState(s)
  },
  start(s: Song, pos: number) {
    this.stop()
    const c = awaken(),
      g = graph(c, s, true),
      timeline = score(s),
      sec = 60 / s.bpm
    this.graph = g
    this.bpm = s.bpm
    this.loopStart = s.loop[0]
    this.stopAt = this.loop ? s.loop[1] : endOf(s)
    this.from =
      pos >= this.stopAt || (this.loop && pos < this.loopStart) ? (this.loop ? this.loopStart : 0) : pos
    this.startTime = c.currentTime + 0.045
    this.running = true
    let from = this.from,
      origin = this.startTime,
      scheduled = from,
      tick = Math.ceil(from / (4 / s.den))
    g.automate(from, this.stopAt, origin)
    const own = (src: AudioScheduledSourceNode) => {
      this.sources.add(src)
      src.onended = () => this.sources.delete(src)
    }
    const schedule = () => {
      const horizon = c.currentTime + 0.155
      for (let pass = 0; pass < 64; pass++) {
        const at = (beat: number) => origin + (beat - from) * sec
        const until = Math.min(this.stopAt, from + (horizon - origin) / sec)
        if (until > scheduled) {
          for (const h of timeline(scheduled, until, scheduled === from)) {
            const b = Math.max(from, h.at),
              d = (Math.min(this.stopAt, h.at + h.d) - b) * sec
            if (d > 0.001)
              hit(c, g.get(h.t).input, h, Math.max(c.currentTime, at(b)), d, (b - h.at) * sec, s.bpm, own)
          }
          scheduled = until
        }
        while ((tick * 4) / s.den < this.stopAt && at((tick * 4) / s.den) < horizon) {
          if (this.click) {
            const o = c.createOscillator(),
              v = c.createGain(),
              t = at((tick * 4) / s.den)
            o.frequency.value = tick % s.num ? 980 : 1460
            v.gain.setValueAtTime(0.17, t)
            v.gain.exponentialRampToValueAtTime(0.0001, t + 0.052)
            o.connect(v).connect(g.sink)
            o.start(t)
            o.stop(t + 0.06)
            own(o)
          }
          tick++
        }
        const end = at(this.stopAt)
        if (this.loop && end <= horizon) {
          origin = end
          from = this.loopStart
          scheduled = from
          tick = Math.ceil(from / (4 / s.den))
          g.automate(from, this.stopAt, origin)
        } else {
          if (!this.loop && end <= c.currentTime) {
            this.stop()
            this.position = 0
            this.finish()
          }
          break
        }
      }
    }
    this.timer = window.setInterval(schedule, 42)
    schedule()
  },
}
export async function render(s: Song, rate: number, start: number, end: number, tail: number) {
  const sec = 60 / s.bpm,
    length = Math.ceil(((end - start) * sec + tail) * rate)
  if (length > rate * 60 * 12)
    throw Error('Render up to 12 minutes at a time. Set a shorter loop and choose Loop region.')
  const c = new OfflineAudioContext(2, length, rate),
    g = graph(c, s, false)
  g.automate(start, end, 0)
  const solo = s.tracks.some((t) => t.solo)
  for (const h of score(s)(start, end)) {
    if (h.t.mute || (solo && !h.t.solo)) continue
    const at = Math.max(h.at, start)
    hit(
      c,
      g.get(h.t).input,
      h,
      (at - start) * sec,
      (Math.min(end, h.at + h.d) - at) * sec,
      (at - h.at) * sec,
      s.bpm,
    )
  }
  return c.startRendering()
}
export function waveFile(b: AudioBuffer, bits: number, normalize = false) {
  const size = bits / 8,
    bytes = b.length * 2 * size,
    buf = new ArrayBuffer(44 + bytes),
    v = new DataView(buf)
  const str = (i: number, s: string) => {
    for (const c of s) v.setUint8(i++, c.charCodeAt(0))
  }
  str(0, 'RIFF')
  v.setUint32(4, 36 + bytes, true)
  str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 2, true)
  v.setUint32(24, b.sampleRate, true)
  v.setUint32(28, b.sampleRate * size * 2, true)
  v.setUint16(32, 2 * size, true)
  v.setUint16(34, bits, true)
  str(36, 'data')
  v.setUint32(40, bytes, true)
  const channels = [b.getChannelData(0), b.getChannelData(1)]
  let peak = normalize ? 0.00001 : 1
  if (normalize)
    for (const ch of channels) for (let i = 0; i < b.length; i++) peak = Math.max(Math.abs(ch[i]), peak)
  let off = 44
  for (let i = 0; i < b.length; i++)
    for (let ch = 0; ch < 2; ch++) {
      const x = Math.round(clamp(channels[ch][i] / peak, -1, 1) * (2 ** (bits - 1) - 1))
      v.setUint16(off, x & 65535, true)
      if (bits === 24) v.setUint8(off + 2, x >> 16)
      off += size
    }
  return new Uint8Array(buf)
}

import { unzlibSync } from 'fflate'
import { decode } from 'cborg'
import { decompress } from 'fzstd'
import { bare, clamp, type Patch, type Osc, type Wave } from './model.ts'
const text = (b: Uint8Array) => new TextDecoder().decode(b).split('\0')[0]
const shape = (n: string): Wave =>
  /sin|sub/i.test(n) ? 'sine' : /squ|puls/i.test(n) ? 'square' : /triang/i.test(n) ? 'triangle' : 'sawtooth'
const bytes = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0))
function frame(b?: Uint8Array, pos = 0) {
  if (!b || b.byteLength < 8192) return
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const offset =
    Math.min(Math.floor(b.byteLength / 8192) - 1, Math.floor((b.byteLength / 8192) * clamp(pos, 0, 1))) * 8192
  // Keep a static frame at the oscillator's start position. A short Fourier series
  // is sufficient for the polyphonic preview, regardless of the source table size.
  return Array.from({ length: 256 }, (_, i) => clamp(v.getFloat32(offset + i * 32, true), -1, 1))
}
function lineFrame(points?: number[]) {
  if (!Array.isArray(points) || points.length < 4 || points.length % 2) return
  let j = 2
  return Array.from({ length: 256 }, (_, i) => {
    const x = i / 256
    while (j < points.length - 2 && points[j] < x) j += 2
    const p = clamp((x - points[j - 2]) / Math.max(0.00001, points[j] - points[j - 2]), 0, 1)
    return 1 - 2 * clamp(points[j - 1] * (1 - p) + points[j + 1] * p, 0, 1)
  })
}
function vital(b: Uint8Array, name: string): Patch {
  const json = JSON.parse(text(b)),
    s = json.settings
  if (!s || !Object.keys(s).some((k) => k.startsWith('osc_')))
    throw Error('No oscillator settings in this Vital file.')
  const osc: Osc[] = []
  for (let i = 1; i <= 3; i++) {
    const get = (key: string, fallback = 0) => Number(s['osc_' + i + '_' + key] ?? fallback)
    if (!get('on', i === 1 ? 1 : 0)) continue
    const wt = s.wavetables?.[i - 1],
      frames = wt?.groups?.[0]?.components?.[0]?.keyframes || []
    const near = frames.reduce(
      (a: any, c: any) =>
        Math.abs(c.position - get('wave_frame')) < Math.abs(a.position - get('wave_frame')) ? c : a,
      frames[0],
    )
    osc.push({
      wave: shape(wt?.name),
      level: get('level', 0.7),
      semis: get('transpose') + get('tune'),
      pan: get('pan'),
      spread: get('unison_voices') > 1 ? get('unison_detune', 3) : 0,
      table: near?.wave_data ? frame(bytes(near.wave_data)) : lineFrame(near?.line?.points),
    })
  }
  return {
    name: json.preset_name || name,
    source: 'Vital',
    osc,
    a: (s.env_1_attack ?? 0.25) ** 4,
    d: (s.env_1_decay ?? 0.8) ** 4,
    s: s.env_1_sustain ?? 1,
    r: (s.env_1_release ?? 0.5) ** 4,
    cut: s.filter_1_on ? 440 * 2 ** ((s.filter_1_cutoff - 69) / 12) : 18000,
  }
}
function serum1(b: Uint8Array, name: string): Patch {
  const view = new DataView(b.buffer, b.byteOffset, b.length)
  if (text(b.slice(0, 4)) !== 'CcnK' || text(b.slice(8, 12)) !== 'FPCh' || text(b.slice(16, 20)) !== 'XfsX')
    throw Error('Only Serum 1 FXP program chunks are supported.')
  const span = view.getUint32(b.length - 4, true)
  const split = span > 64 && 60 + span < b.length - 6 && b[60 + span] === 120
  const state = unzlibSync(b.subarray(60, split ? 60 + span : b.length), { out: new Uint8Array(524288) })
  const v = new DataView(state.buffer, state.byteOffset, state.length)
  if (state.length < 0x4972) throw Error('Incomplete Serum preset.')
  const p = (i: number) => clamp(v.getFloat32(0x3460 + i * 4, true), 0, 1)
  const size = v.getUint32(0x4968, true),
    sizeB = v.getUint32(0x496c, true)
  let waves: Uint8Array | undefined
  if (split && size + sizeB <= 8 * 1024 * 1024)
    waves = unzlibSync(b.subarray(60 + span, b.length - 4), { out: new Uint8Array(size + sizeB) })
  const osc: Osc[] = []
  for (const i of [0, 1]) {
    if (!p(212 + i)) continue
    const k = i * 13
    osc.push({
      wave: shape(text(state.slice(0x3c08 + i * 512, 0x3e08 + i * 512))),
      level: p(k + 1),
      pan: p(k + 2) * 2 - 1,
      semis: Math.round(8 * p(k + 3) - 4) * 12 + Math.round(p(k + 4) * 24 - 12) + 2 * p(k + 5) - 1,
      spread: p(k + 6) > 0.05 ? p(k + 7) * 12 : 0,
      table: frame(i ? waves?.subarray(size) : waves?.subarray(0, size), p(k + 11)),
    })
  }
  if (p(215)) osc.push({ wave: 'sine', level: p(33), semis: -12 })
  return {
    name: text(b.subarray(28, 56)) || name,
    source: 'Serum',
    osc,
    a: 32 * p(35) ** 4,
    d: 32 * p(37) ** 4,
    s: p(38) ** 2,
    r: 32 * p(39) ** 4,
    cut: p(216) ? 20 * 1000 ** p(45) : 18000,
  }
}
function serum2(b: Uint8Array, name: string): Patch {
  const v = new DataView(b.buffer, b.byteOffset, b.length)
  if (text(b.subarray(0, 9)) !== 'XferJson') throw Error('Expected a Serum 2 preset.')
  const end = 17 + v.getUint32(9, true),
    len = v.getUint32(end, true)
  if (len > 32 * 1024 * 1024 || v.getUint32(end + 4, true) !== 2) throw Error('Unsupported Serum 2 payload.')
  const meta = JSON.parse(text(b.subarray(17, end)))
  const data: any = decode(decompress(b.subarray(end + 8), new Uint8Array(len)), { allowIndefinite: true })
  const osc: Osc[] = []
  for (const i of [0, 1, 2, 4]) {
    const o = data['Oscillator' + i],
      p = o?.plainParams
    if (!o || !(p?.kParamEnable ?? i === 0)) continue
    const wt = o['WTOsc' + i],
      raw = wt?.data || wt?.wavetableData || wt?.sampleData
    osc.push({
      wave: i === 4 ? 'sine' : shape(wt?.relativePathToWT),
      semis: 12 * (p.kParamOctave ?? 0) + (p.kParamPitch ?? 0) + (p.kParamFine ?? 0) / 100,
      level: p.kParamVolume ?? 0.75,
      pan: p.kParamPan ?? 0,
      table:
        raw instanceof Uint8Array ? frame(raw, ((wt.plainParams?.kParamTablePos ?? 1) - 1) / 255) : undefined,
    })
  }
  const e = data.Env0?.plainParams || {}
  return {
    name: meta.presetName || name,
    source: 'Serum 2',
    osc,
    a: e.kParamAttack ?? 0.005,
    d: e.kParamDecay ?? 2,
    s: e.kParamSustain ?? 1,
    r: e.kParamRelease ?? 0.075,
    cut: 18000,
  }
}
export function readPatch(file: string, b: Uint8Array) {
  if (b.length > 32 * 1024 * 1024) throw Error('Synth preset exceeds 32 MB.')
  const decoder = /\.vital$/i.test(file) ? vital : /\.fxp$/i.test(file) ? serum1 : serum2
  const p = decoder(b, bare(file))
  if (!p.osc.length)
    throw Error('No active wavetable oscillators. Sample and noise-only presets need rendered audio.')
  p.name = String(p.name)
  p.a = clamp(p.a, 0.003, 12)
  p.d = clamp(p.d, 0.01, 12)
  p.s = clamp(p.s, 0, 1)
  p.r = clamp(p.r, 0.015, 10)
  p.cut = clamp(p.cut, 40, 20000)
  for (const o of p.osc) {
    o.semis = clamp(o.semis, -72, 72)
    o.level = clamp(o.level, 0, 1)
    o.pan = clamp(o.pan || 0, -1, 1)
    o.spread = clamp(o.spread || 0, 0, 30)
  }
  return p
}

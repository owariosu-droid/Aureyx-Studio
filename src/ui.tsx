import { useEffect, useState, type CSSProperties, type ReactNode, type PointerEvent as PE } from 'react'
import { AudioLines, Bell, Drum, Guitar, Piano, Waves, Wind, X } from 'lucide-react'
import { engine, watchMeter } from './engine'
import { clamp, pad, type Mix } from './model'
import type { Studio } from './studio'
export const color = (c: string) => ({ '--c': c }) as CSSProperties
export function Glyph({ sound }: { sound: string }) {
  const I = /piano|key|organ/i.test(sound)
    ? Piano
    : /bass/i.test(sound)
      ? Guitar
      : /bell/i.test(sound)
        ? Bell
        : /choir|pad/i.test(sound)
          ? Waves
          : /kick|snare|clap|hat|tom|rim|crash/i.test(sound)
            ? Drum
            : /night|noise|wind/i.test(sound)
              ? Wind
              : AudioLines
  return <I size={17} />
}
export function Icon({
  children,
  title,
  click,
  active = false,
  cls = '',
  disabled = false,
}: {
  children: ReactNode
  title: string
  click: () => void
  active?: boolean
  cls?: string
  disabled?: boolean
}) {
  return (
    <button
      aria-label={title}
      title={title}
      className={'icon ' + cls + (active ? ' active' : '')}
      onClick={click}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
export function drag(e: PE, move: (dx: number, dy: number, ev: PointerEvent) => void, finish?: () => void) {
  const x = e.clientX,
    y = e.clientY
  const onmove = (v: PointerEvent) => move(v.clientX - x, v.clientY - y, v)
  const end = () => {
    window.removeEventListener('pointermove', onmove)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
    finish?.()
  }
  window.addEventListener('pointermove', onmove)
  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)
}
export function Knob({
  value,
  onChange,
  min = -1,
  max = 1,
  reset = 0,
  title,
  size = 26,
  step = 0.01,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  reset?: number
  title: string
  size?: number
  step?: number
}) {
  const fract = (value - min) / (max - min),
    ang = fract * 270 - 135
  const [show, toggle] = useState(false)
  const v =
    title === 'Pan'
      ? value === 0
        ? 'Center'
        : Math.abs(Math.round(value * 100)) + (value > 0 ? 'R' : 'L')
      : value.toFixed(2)
  return (
    <div
      className="knob"
      style={{
        width: size,
        height: size,
        background:
          'conic-gradient(from 225deg,var(--c) ' +
          fract * 270 +
          'deg,#3a3a43 0deg 270deg,transparent 270deg)',
      }}
      title={title + ' · ' + v + ' · Drag vertically · Double-click to reset'}
      role="slider"
      tabIndex={0}
      aria-label={title}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      onKeyDown={(e) => {
        if (e.key.startsWith('Arrow'))
          onChange(clamp(value + (e.key === 'ArrowUp' || e.key === 'ArrowRight' ? step : -step), min, max))
      }}
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
        toggle(true)
        drag(
          e,
          (x, y, ev) =>
            onChange(
              clamp(
                Math.round((value + ((x - y) * (max - min)) / (ev.shiftKey ? 650 : 140)) / step) * step,
                min,
                max,
              ),
            ),
          () => toggle(false),
        )
      }}
      onDoubleClick={() => onChange(reset)}
    >
      <i style={{ transform: 'rotate(' + ang + 'deg)' }} />
      {show && <output>{v}</output>}
    </div>
  )
}
export function ToggleMS({ u, t }: { u: Studio; t: Mix }) {
  return (
    <div className="ms">
      <button
        title={'Mute ' + t.name}
        className={t.mute ? 'muted' : ''}
        onClick={(e) => {
          e.stopPropagation()
          u.editTrack(t.id, { mute: !t.mute })
        }}
      >
        M
      </button>
      {t.id !== 'master' && (
        <button
          title={'Solo ' + t.name}
          className={t.solo ? 'solo' : ''}
          onClick={(e) => {
            e.stopPropagation()
            u.editTrack(t.id, { solo: !t.solo })
          }}
        >
          S
        </button>
      )}
    </div>
  )
}
const scaleLevel = (rms: number) => clamp(1 + (20 * Math.log10(rms + 0.00001)) / 55, 0, 1)
export function Meter({
  id,
  horizontal = false,
  reference,
}: {
  id: string
  horizontal?: boolean
  reference?: number[]
}) {
  useEffect(() => watchMeter(id), [id])
  const ref = reference || [0, 0]
  return (
    <div
      data-bus={id}
      title={reference ? 'Demo stem peak RMS · Live while playing' : 'Stereo level'}
      style={{ '--level': scaleLevel(ref[0]), '--right': scaleLevel(ref[1]) } as CSSProperties}
      className={'meter ' + (horizontal ? 'stereo' : '')}
    >
      <div>
        <i />
      </div>
      <div>
        <i />
      </div>
    </div>
  )
}
export function clock(u: Studio, t: number) {
  const b = (t * u.song.den) / 4
  return (
    pad(1 + Math.floor(b / u.song.num), 3) +
    ':' +
    pad(1 + (Math.floor(b) % u.song.num)) +
    ':' +
    pad(Math.floor((b % 1) * 960), 3)
  )
}
// No React renders, timers, or analyser reads when stopped. Only the transport,
// currently mounted meters and cursor positions need to move during playback.
export function useAnimation(u: Studio) {
  useEffect(() => {
    let req = 0,
      last = -100
    const samples = new Float32Array(512)
    const animate = (now: number) => {
      if (engine.running) req = requestAnimationFrame(animate)
      if (engine.running && document.hidden) return
      if (now - last < (u.eco ? 65 : 30)) return
      last = now
      const pos = Math.max(0, engine.now())
      const readout = document.getElementById('clock')
      if (readout) readout.textContent = clock(u, pos)
      const seconds = (pos * 60) / u.song.bpm
      const elapsed = document.getElementById('elapsed')
      if (elapsed)
        elapsed.textContent =
          pad(Math.floor(seconds / 60)) +
          ':' +
          pad(Math.floor(seconds % 60)) +
          '.' +
          pad(Math.floor((seconds % 1) * 100))
      document.querySelectorAll<HTMLElement>('[data-head]').forEach((el) => {
        const scale = Number(el.dataset.head),
          offset = Number(el.dataset.offset || 0)
        const beat = el.dataset.kind === 'piano' ? (pos - offset + u.pat.len) % u.pat.len : pos
        el.style.transform = 'translateX(' + beat * scale + 'px)'
        if (el.id === 'arrhead' && engine.running && u.follow && !u.mode) {
          const scroller = document.getElementById('sequence')!
          const width = scroller.clientWidth - parseFloat(el.dataset.header!)
          if (beat * scale > scroller.scrollLeft + width || beat * scale < scroller.scrollLeft)
            scroller.scrollLeft = beat * scale
        }
      })
      document.querySelectorAll<HTMLElement>('[data-bus]').forEach((el) => {
        const id = el.dataset.bus!,
          b = engine.graph?.buses.get(id)
        if (!engine.running) return
        for (const [i, key] of ['level', 'right'].entries()) {
          let rms = 0
          if (b?.meter) {
            b.meter[i].getFloatTimeDomainData(samples)
            for (const v of samples) rms += v * v
          }
          const value = scaleLevel(Math.sqrt(rms / 512)),
            prev = Number(el.dataset[key] || 0)
          const current = Math.max(value, prev - 0.052)
          if (prev === current && el.dataset[key] != null) continue
          el.dataset[key] = String(current)
          el.style.setProperty('--' + key, String(current))
        }
      })
    }
    animate(performance.now())
    return () => cancelAnimationFrame(req)
  }, [
    u.playing,
    u.eco,
    u.follow,
    u.dock,
    u.position,
    u.mode,
    u.pat,
    u.song.bpm,
    u.song.num,
    u.song.den,
    u.zoom,
  ])
}
export function Dialog({
  u,
  title,
  children,
  wide = false,
}: {
  u: Studio
  title: string
  children: ReactNode
  wide?: boolean
}) {
  const close = () => {
    u.ask(null)
    u.open('')
  }
  return (
    <div
      className="veil"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section role="dialog" aria-label={title} className={'dialog ' + (wide ? 'wide' : '')}>
        <header>
          <h2>{title}</h2>
          <Icon title="Close" click={close}>
            <X />
          </Icon>
        </header>
        {children}
      </section>
    </div>
  )
}
export function Range({
  name,
  value,
  min,
  max,
  onChange,
  step = 0.01,
  unit = '',
}: {
  name: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  step?: number
  unit?: string
}) {
  const [editing, set] = useState(false)
  const precision = step === 1 ? 0 : step === 0.1 ? 1 : step < 0.01 ? 3 : 2
  return (
    <div className="range">
      <span>{name}</span>
      <input
        type="range"
        aria-label={name}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
      {editing ? (
        <input
          className="precise"
          type="number"
          autoFocus
          aria-label={name + ' exact value'}
          defaultValue={+value.toFixed(5)}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              if (e.key === 'Escape') e.currentTarget.value = ''
              e.currentTarget.blur()
            }
          }}
          onBlur={(e) => {
            const x = e.target.valueAsNumber
            if (Number.isFinite(x)) onChange(clamp(step === 1 ? Math.round(x) : x, min, max))
            set(false)
          }}
        />
      ) : (
        <button className="read-value" title="Enter exact value" onClick={() => set(true)}>
          {value.toFixed(precision)}
          {unit}
        </button>
      )}
    </div>
  )
}

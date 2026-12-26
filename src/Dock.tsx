import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import {
  SlidersVertical,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Piano,
  Grid2X2,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Power,
  Scissors,
  ArrowLeft,
  AudioWaveform,
  Upload,
  Trash2,
} from 'lucide-react'
import { type Dock, type Studio } from './studio'
import { Knob, Meter, ToggleMS, Icon, color, drag, Glyph, Range } from './ui'
import { clamp, db, note, noteName, pad, quant, sounds, type Mix, type Note } from './model'
import { engine, media, preview } from './engine'
import { Wave } from './Browser'
import { Snap, useSize } from './Arrangement'
import { patchFor, oneShot } from './voices'
function Strip({ t, u, i }: { t: Mix; u: Studio; i: number }) {
  const master = i < 0
  return (
    <article
      className={'strip ' + (master ? 'master ' : '') + (u.mix.id === t.id ? 'current' : '')}
      style={color(master ? 'var(--accent)' : t.color)}
      onClick={() => u.focus(t.id)}
    >
      <div className="strip-top" title={t.name}>
        {!master && <small>{pad(i + 1)}</small>}
        <b>{t.name}</b>
      </div>
      <div className="strip-knobs">
        <Knob title="Pan" value={t.pan} size={24} onChange={(pan) => u.editTrack(t.id, { pan }, 'pan')} />
      </div>
      <div className="levels">
        <div
          className="fader"
          title={t.name + ' volume · ' + db(t.vol) + ' dB'}
          onDoubleClick={() => u.editTrack(t.id, { vol: 1 })}
        >
          <div className="rail" />
          <div className="cap" style={{ bottom: Math.sqrt(t.vol / 1.42) * 100 + '%' }}>
            <i />
          </div>
          <input
            type="range"
            aria-label={t.name + ' volume'}
            min="0"
            max="1"
            step=".001"
            value={Math.sqrt(t.vol / 1.42)}
            onChange={(e) => u.editTrack(t.id, { vol: (+e.target.value) ** 2 * 1.42 }, 'vol')}
          />
        </div>
        <Meter id={t.id} reference={!u.dirty ? t.reference : undefined} />
      </div>
      <div className="strip-end">
        <ToggleMS u={u} t={t} />
        <button
          title="Enter fader level in dB"
          className="fader-value"
          onClick={() =>
            u.ask({
              title: t.name + ' · Level in dB (−90 to +3)',
              value: t.vol ? db(t.vol) : '-90',
              done: (v) => {
                if (!Number.isFinite(Number(v))) return u.toast('Enter a level in decibels')
                u.editTrack(t.id, { vol: +v <= -90 ? 0 : 10 ** (Math.min(3, +v) / 20) })
              },
            })
          }
        >
          {db(t.vol)}
        </button>
      </div>
    </article>
  )
}
const effects = ['Parametric EQ', 'Compressor', 'Saturation', 'Tempo Delay', 'Reverb', 'Low-pass Filter']
function Effects({ u }: { u: Studio }) {
  const m = u.mix,
    [slot, select] = useState(-1)
  const center = 20 + (160 * Math.log((m.midHz ?? 1100) / 100)) / Math.log(120),
    width = clamp(40 / (m.midQ ?? 0.9), 8, 72)
  const lit = [m.eq, m.comp, m.drive > 0, m.delay > 0, m.verb > 0, m.cut < 19999]
  const options = [
    { eq: !m.eq },
    { comp: !m.comp },
    { drive: m.drive ? 0 : 0.3 },
    { delay: m.delay ? 0 : 0.22 },
    { verb: m.verb ? 0 : 0.33 },
    { cut: m.cut < 19999 ? 20000 : 1000 },
  ]
  const ranges = (key: keyof Mix, name: string, min: number, max: number, step = 0.01, unit = '') => (
    <Range
      name={name}
      min={min}
      max={max}
      step={step}
      value={(m[key] as number) ?? (key === 'midHz' ? 1100 : 0.9)}
      unit={unit}
      onChange={(v) => u.editTrack(m.id, { [key]: v }, key)}
    />
  )
  const enable = (i: number) => u.editTrack(m.id, options[i])
  return (
    <div className="effects" style={color(m.color)}>
      <div className="fx-title">
        {slot < 0 ? (
          <>
            <SlidersVertical size={14} />
            <b>Effects</b>
            <span>·</span>
            <em>{m.name}</em>
          </>
        ) : (
          <>
            <Icon title="Effects rack" click={() => select(-1)}>
              <ArrowLeft size={14} />
            </Icon>
            <b>{effects[slot]}</b>
            <button title="Bypass" className={lit[slot] ? 'on' : ''} onClick={() => enable(slot)}>
              <Power size={16} />
            </button>
          </>
        )}
      </div>
      {slot < 0 ? (
        <div className="slots">
          {effects.map((name, i) => (
            <div className={'slot ' + (lit[i] ? 'enabled' : '')} key={name}>
              <button
                className="enable"
                title={(lit[i] ? 'Bypass ' : 'Enable ') + name}
                onClick={() => enable(i)}
              >
                <i />
              </button>
              <button onClick={() => select(i)}>
                {name}
                <ChevronRight size={14} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="processors">
          {slot < 2 && !lit[slot] && (
            <button className="textbtn" onClick={() => enable(slot)}>
              Bypassed · Enable
            </button>
          )}
          {slot === 0 && (
            <>
              <svg viewBox="0 0 200 54" className="eq-graph">
                <path d="M0 27H200M50 0V54M100 0V54M150 0V54" stroke="#33333b" strokeDasharray="2,3" />
                <path
                  d={
                    'M0 ' +
                    (27 - m.low * 1.3) +
                    ' Q40 ' +
                    (27 - m.low * 1.3) +
                    ' ' +
                    Math.max(1, center - width) +
                    ' 27 Q' +
                    center +
                    ' ' +
                    (27 - m.mid * 2.5) +
                    ' ' +
                    Math.min(199, center + width) +
                    ' 27 Q163 ' +
                    (27 - m.high * 1.3) +
                    ' 200 ' +
                    (27 - m.high * 1.3)
                  }
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                />
              </svg>
              {ranges('low', 'Low', -18, 18, 0.5, ' dB')}
              {ranges('mid', 'Mid', -18, 18, 0.5, ' dB')}
              {ranges('high', 'High', -18, 18, 0.5, ' dB')}
              {ranges('midHz', 'Mid freq', 100, 12000, 1, ' Hz')}
              {ranges('midQ', 'Mid Q', 0.1, 12, 0.1)}
            </>
          )}
          {slot === 1 && (
            <>
              {ranges('threshold', 'Threshold', -60, 0, 1, ' dB')}
              {ranges('ratio', 'Ratio', 1, 20, 0.5, '×')}
              <p>
                6 ms attack · 160 ms release
                <br />
                10 dB soft knee
              </p>
            </>
          )}
          {slot === 2 && ranges('drive', 'Drive', 0, 1)}
          {slot === 3 && (
            <>
              {ranges('delay', 'Send', 0, 1)}
              <p>Dotted eighth · 36% feedback</p>
            </>
          )}
          {slot === 4 && (
            <>
              {ranges('verb', 'Send', 0, 1)}
              <p>Dark chamber · Post-fader</p>
            </>
          )}
          {slot === 5 && ranges('cut', 'Cutoff', 40, 20000, 1, ' Hz')}
        </div>
      )}
    </div>
  )
}
function Mixer({ u }: { u: Studio }) {
  const { ref, w } = useSize<HTMLDivElement>()
  const [offset, scroll] = useState(0)
  const tracks = u.song.tracks,
    virtual = tracks.length > 20,
    column = 78
  const first = virtual ? Math.max(0, Math.min(tracks.length - 1, Math.floor(offset / column) - 2)) : 0
  const end = virtual ? Math.min(tracks.length, Math.ceil((offset + w) / column) + 2) : tracks.length
  useEffect(() => {
    const el = ref.current
    if (!el || !virtual) return
    const i = tracks.findIndex((t) => t.id === u.tr.id)
    if (i * column < el.scrollLeft || (i + 1) * column > el.scrollLeft + el.clientWidth)
      el.scrollLeft = Math.max(0, i * column - (el.clientWidth - column) / 2)
  }, [u.tr.id, virtual])
  return (
    <div className="mixer">
      <div
        className={'channels' + (virtual ? ' windowed' : '')}
        ref={ref}
        onScroll={(e) => scroll(e.currentTarget.scrollLeft)}
      >
        {first > 0 && <div style={{ flex: '0 0 ' + first * column + 'px' }} />}
        {tracks.slice(first, end).map((t, i) => (
          <Strip key={t.id} t={t} u={u} i={first + i} />
        ))}
        {end < tracks.length && <div style={{ flex: '0 0 ' + (tracks.length - end) * column + 'px' }} />}
      </div>
      <Strip t={u.song.master} u={u} i={-1} />
      <Effects u={u} />
    </div>
  )
}
function PatternTools({ u }: { u: Studio }) {
  return (
    <>
      <button
        className="pattern-name"
        onClick={() =>
          u.ask({
            title: 'Rename pattern',
            value: u.pat.name,
            done: (name) =>
              u.change((s) => {
                s.patterns.find((p) => p.id === u.pat.id)!.name = name
              }),
          })
        }
      >
        {u.pat.name}
      </button>
      <label className="barselect">
        <select
          aria-label="Pattern length"
          value={u.pat.len}
          onChange={(e) => {
            const len = +e.target.value
            u.change((s) => {
              s.patterns.find((p) => p.id === u.pat.id)!.len = len
              for (const c of s.clips) if (c.pattern === u.pat.id && c.len === u.pat.len) c.len = len
            })
          }}
        >
          {[...new Set([u.pat.len, ...[1, 2, 4, 8, 16, 32].map((n) => n * u.bar)])]
            .sort((a, b) => a - b)
            .map((n) => (
              <option key={n} value={n}>
                {+(n / u.bar).toFixed(2)} {n === u.bar ? 'bar' : 'bars'}
              </option>
            ))}
        </select>
        <ChevronDown size={12} />
      </label>
      <button
        className="textbtn addpattern"
        title="Place pattern on the playlist at the playhead"
        onClick={() => {
          u.place(Math.max(0, quant(engine.now(), u.snap)), u.tr.id, true)
          u.toast('Pattern added to the arrangement')
        }}
      >
        <Plus size={13} />
        To playlist
      </button>
    </>
  )
}
function Rack({ u }: { u: Studio }) {
  const [page, set] = useState(0),
    steps = Math.min(32, Math.round(u.bar * 4))
  const p = Math.min(page, Math.max(0, Math.ceil(u.pat.len / u.bar) - 1))
  return (
    <div className="rack">
      <div className="subbar">
        <button disabled={p === 0} onClick={() => set(p - 1)}>
          <ChevronLeft size={14} />
        </button>
        Bar {p + 1}
        <button disabled={(p + 1) * u.bar >= u.pat.len} onClick={() => set(p + 1)}>
          <ChevronRight size={14} />
        </button>
        <span className="spacer" />
        Click to toggle · Right-click for accents{' '}
        <button className="textbtn" onClick={() => u.open('track')}>
          <Plus size={14} />
          Channel
        </button>
      </div>
      <div className="rack-rows">
        {u.song.tracks.map((t) => {
          const list = u.pat.parts[t.id] || []
          return (
            <div
              className={'rack-row ' + (t.id === u.tr.id ? 'current' : '')}
              style={color(t.color)}
              key={t.id}
              onClick={() => u.focus(t.id)}
            >
              <ToggleMS u={u} t={t} />
              <button
                className="rack-sound"
                title="Audition · Double-click to edit instrument"
                onClick={() => preview(t)}
                onDoubleClick={() => u.setDock('Instrument')}
              >
                <Glyph sound={t.sound} />
                {t.name}
              </button>
              {Array.from({ length: steps }, (_, i) => {
                const time = p * u.bar + i * 0.25,
                  ns = list.filter((n) => n.t >= time - 0.00001 && n.t < time + 0.24999)
                const toggle = (accent = false) =>
                  u.change((s) => {
                    const part = s.patterns.find((p) => p.id === u.pat.id)!
                    const notes = (part.parts[t.id] ??= [])
                    if (ns.length) {
                      if (accent)
                        for (const n of notes) {
                          if (ns.some((x) => x.id === n.id)) n.v = n.v > 0.95 ? 0.6 : 1
                        }
                      else part.parts[t.id] = notes.filter((n) => !ns.some((x) => x.id === n.id))
                    } else {
                      notes.push(note(time, 60, 0.24, accent ? 1 : 0.78))
                      preview(t, 60, 0.15)
                    }
                  })
                return (
                  <button
                    key={i}
                    aria-label={t.name + ' step ' + (i + 1)}
                    aria-pressed={!!ns.length}
                    disabled={time >= u.pat.len}
                    className={
                      'step ' +
                      (Math.floor(i / 4) % 2 ? 'alt ' : '') +
                      (ns.length ? 'lit' : '') +
                      (ns[0]?.v > 0.95 ? ' accent' : '')
                    }
                    onClick={() => toggle()}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      toggle(true)
                    }}
                  />
                )
              })}
              <Icon title="Edit notes" click={() => u.setDock('Piano roll')}>
                <Piano size={16} />
              </Icon>
            </div>
          )
        })}
      </div>
    </div>
  )
}
function PianoRoll({ u }: { u: Studio }) {
  const { ref, w, h } = useSize<HTMLDivElement>(),
    [picked, pick] = useState(''),
    [px, zoom] = useState(48),
    [scroll, setScroll] = useState(0)
  const list = u.pat.parts[u.tr.id] || [],
    cur = list.find((n) => n.id === picked)
  const unit = Math.max((w - 64) / u.pat.len, px),
    height = 17,
    sz = Math.max(u.snap, 0.125)
  const center = list.length ? Math.round(list.reduce((v, n) => v + n.n, 0) / list.length) : 60
  useEffect(() => {
    if (h) ref.current!.scrollTop = (127 - center) * height - h / 2
  }, [u.tr.id, u.pat.id, h])
  const remove = (id: string) => {
    u.parts((p, l) => {
      p.parts[u.tr.id] = l.filter((n) => n.id !== id)
    })
    pick('')
  }
  useEffect(() => {
    if (!cur || u.modal || u.prompt || u.busy) return
    const handle = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.matches?.('input,select,textarea')) return
      const k = e.key
      const duplicate = (e.metaKey || e.ctrlKey) && k.toLowerCase() === 'd'
      if (
        !duplicate &&
        !['Backspace', 'Delete', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(k)
      )
        return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (k === 'Backspace' || k === 'Delete') {
        remove(cur.id)
        return
      }
      if (duplicate) {
        const pos = cur.t + cur.d
        if (pos >= u.pat.len) {
          u.toast('Extend the pattern to duplicate this note.')
          return
        }
        const copy = note(pos, cur.n, Math.min(cur.d, u.pat.len - pos), cur.v)
        u.parts((_, notes) => {
          notes.push(copy)
        })
        pick(copy.id)
        return
      }
      const dx = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0
      const dy = k === 'ArrowDown' ? -1 : k === 'ArrowUp' ? 1 : 0
      const pitch = clamp(cur.n + dy * (e.shiftKey ? 12 : 1), 0, 127)
      u.parts((pat, notes) => {
        const n = notes.find((v) => v.id === cur.id)!
        n.n = pitch
        n.t = clamp(n.t + dx * u.snap, 0, pat.len - n.d)
      }, 'keys' + cur.id)
      if (dy) preview(u.tr, pitch, 0.18)
    }
    window.addEventListener('keydown', handle, true)
    return () => window.removeEventListener('keydown', handle, true)
  }, [cur, u.tr, u.modal, u.prompt, u.snap])
  function move(e: PE<HTMLDivElement>, n: Note) {
    e.stopPropagation()
    if (e.button !== 0) return
    if (u.tool === 'Erase') return remove(n.id)
    pick(n.id)
    preview(u.tr, n.n, 0.22)
    const resize = e.currentTarget.getBoundingClientRect().right - e.clientX < 7
    drag(e, (dx, dy) => {
      const diff = quant(dx / unit, u.snap)
      u.parts((p, list) => {
        const a = list.find((v) => v.id === n.id)!
        if (e.shiftKey) a.v = clamp(n.v - dy / 100, 0.01, 1)
        else if (resize) a.d = clamp(n.d + diff, 0.05, p.len - n.t)
        else {
          a.t = clamp(n.t + diff, 0, p.len - n.d)
          a.n = clamp(n.n - Math.round(dy / height), 0, 127)
        }
      }, 'note' + n.id)
    })
  }
  return (
    <div className="piano" style={color(u.tr.color)}>
      <div className="subbar">
        <select aria-label="Piano channel" value={u.tr.id} onChange={(e) => u.focus(e.target.value)}>
          {u.song.tracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <Snap u={u} />
        <button
          className="textbtn"
          onClick={() =>
            u.parts((p, l) => {
              for (const n of l) n.t = clamp(quant(n.t, u.snap), 0, p.len - n.d)
            })
          }
        >
          Quantize
        </button>
        <button
          className="textbtn"
          onClick={() =>
            u.parts((p, l) => {
              for (const n of l) n.v = clamp(n.v + (Math.random() - 0.5) * 0.22, 0.1, 1)
            })
          }
        >
          Humanize
        </button>
        <span className="spacer" />
        {cur ? (
          <>
            <Range
              name="Velocity"
              min={1}
              max={127}
              step={1}
              value={Math.round(cur.v * 127)}
              onChange={(v) =>
                u.parts((p, l) => {
                  l.find((n) => n.id === cur.id)!.v = v / 127
                }, 'velocity')
              }
            />
            <Icon title="Delete note" click={() => remove(cur.id)}>
              <Trash2 size={14} />
            </Icon>
          </>
        ) : (
          <small>Click to draw · Right-click to erase</small>
        )}
        <Icon title="Zoom out" click={() => zoom(Math.max(px / 1.5, 8))}>
          <Minus size={13} />
        </Icon>
        <Icon title="Zoom in" click={() => zoom(Math.min(px * 1.5, 512))}>
          <Plus size={13} />
        </Icon>
      </div>
      <div className="keyscroll" ref={ref} onScroll={(e) => setScroll(e.currentTarget.scrollLeft)}>
        <div
          className="notefield"
          style={
            {
              width: unit * u.pat.len + 64,
              height: height * 128,
              '--tick': sz * unit + 'px',
              '--b': unit * u.bar + 'px',
            } as React.CSSProperties
          }
        >
          {Array.from({ length: 128 }, (_, i) => 127 - i).map((n) => (
            <div
              className={'keyrow ' + (noteName(n).includes('♯') ? 'black' : '')}
              key={n}
              style={{ height }}
              onPointerDown={(e) => {
                if (e.button !== 0 || u.tool === 'Erase') return
                const t = clamp(
                  quant((e.clientX - e.currentTarget.getBoundingClientRect().left - 64) / unit, u.snap),
                  0,
                  u.pat.len - 0.05,
                )
                const a = note(t, n, Math.min(u.pat.len - t, Math.max(u.snap, 0.25)))
                u.parts((p, l) => {
                  l.push(a)
                })
                pick(a.id)
                preview(u.tr, n, 0.22)
                drag(e, (dx) => {
                  if (dx > 6)
                    u.parts((p, l) => {
                      l.find((v) => v.id === a.id)!.d = clamp(quant(dx / unit, u.snap), 0.05, p.len - t)
                    }, 'draw' + a.id)
                })
              }}
            >
              <button
                onPointerDown={(e) => {
                  e.stopPropagation()
                  preview(u.tr, n, 0.43)
                }}
              >
                {noteName(n)}
              </button>
            </div>
          ))}
          {list
            .filter((n) => n.t + n.d > scroll / unit - 1 && n.t < (scroll + w) / unit)
            .map((n) => (
              <div
                className={'note ' + (n.id === picked ? 'picked' : '')}
                key={n.id}
                title={noteName(n.n) + ' · Shift-drag for velocity'}
                onPointerDown={(e) => move(e, n)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  remove(n.id)
                }}
                style={{
                  left: 64 + n.t * unit,
                  top: (127 - n.n) * height + 1,
                  width: Math.max(4, n.d * unit - 1),
                  opacity: 0.55 + n.v * 0.45,
                }}
              >
                {n.d * unit > 32 ? noteName(n.n) : ''}
                <i />
              </div>
            ))}
          <div
            className="playhead"
            style={{ left: 64 }}
            data-head={unit}
            data-kind="piano"
            data-offset={!u.mode && u.selected ? u.selected.start : 0}
          />
        </div>
      </div>
    </div>
  )
}
function Instrument({ u }: { u: Studio }) {
  const t = u.tr
  const p = t.patch || patchFor(t.sound),
    sample = t.sample && media.get(t.sample)
  const modify = (key: string, value: number) => u.editTrack(t.id, { patch: { ...p, [key]: value } }, key)
  return (
    <div className="editor" style={color(t.color)}>
      <div>
        <h3>{t.name}</h3>
        <select
          aria-label="Instrument"
          value={t.patch || sample ? '' : t.sound}
          onChange={(e) => u.setSound(t.id, e.target.value)}
        >
          <option value="" disabled>
            {t.patch?.name || (sample && sample.name) || 'Choose sound'}
          </option>
          {sounds.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button className="btn" onClick={() => u.files({ assign: true, track: t.id })}>
          <Upload />
          Preset or sample
        </button>
        <button className="textbtn" onClick={() => preview(t, 60, 1)}>
          Audition C4
        </button>
      </div>
      {sample || (!t.patch && oneShot(t.sound)) ? (
        <div className="sound-wave">
          <Wave id={sample ? t.sample! : t.sound} />
          <p>Sample instrument · C4 root</p>
        </div>
      ) : (
        <>
          <div>
            <h3>
              {p.source} · {p.name}
            </h3>
            {p.osc.map((o, i) => (
              <div className="osc" key={i}>
                <select
                  value={o.table ? 'custom' : o.wave}
                  onChange={(e) =>
                    u.editTrack(t.id, {
                      patch: {
                        ...p,
                        osc: p.osc.map((a, j) =>
                          i === j ? { ...a, wave: e.target.value as typeof a.wave, table: undefined } : a,
                        ),
                      },
                    })
                  }
                >
                  {o.table && <option value="custom">Wavetable</option>}
                  {['sine', 'sawtooth', 'square', 'triangle'].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
                <Knob
                  size={23}
                  value={o.level}
                  title="Level"
                  min={0}
                  reset={0.75}
                  onChange={(level) =>
                    u.editTrack(
                      t.id,
                      { patch: { ...p, osc: p.osc.map((a, j) => (i === j ? { ...a, level } : a)) } },
                      'level' + i,
                    )
                  }
                />
                <Knob
                  size={23}
                  value={o.semis}
                  min={-48}
                  max={48}
                  step={1}
                  title="Semitones"
                  onChange={(semis) =>
                    u.editTrack(
                      t.id,
                      { patch: { ...p, osc: p.osc.map((a, j) => (i === j ? { ...a, semis } : a)) } },
                      'pitch' + i,
                    )
                  }
                />
                <small>{o.semis.toFixed(1)} st</small>
              </div>
            ))}
            {p.source !== 'Aureyx' && (
              <p>
                Translated preset · Static oscillators and envelope only. Modulation and plug-in effects are
                omitted.
              </p>
            )}
          </div>
          <div>
            {(['a', 'd', 's', 'r', 'cut'] as const).map((key, i) => (
              <Range
                key={key}
                name={['Attack', 'Decay', 'Sustain', 'Release', 'Cutoff'][i]}
                value={p[key]}
                min={[0.001, 0.01, 0, 0.01, 50][i]}
                max={[5, 5, 1, 6, 20000][i]}
                step={i === 4 ? 1 : 0.01}
                onChange={(v) => modify(key, v)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
function ClipEditor({ u }: { u: Studio }) {
  const c = u.selected
  if (!c) return <div className="empty">Select a clip in the arrangement to edit its timing and level.</div>
  const source = c.audio ? media.get(c.audio) : undefined
  const sourceBeats = source ? (source.buffer.duration * u.song.bpm) / 60 / 2 ** ((c.pitch || 0) / 12) : 0
  function trim() {
    if (!source || !c) return
    const { first, last, buffer } = source
    const unit = sourceBeats / buffer.length
    const a = Math.max(c.offset, (c.reverse ? buffer.length - last : first) * unit)
    const b = Math.min(c.offset + c.len, (c.reverse ? buffer.length - first : last) * unit)
    if (b <= a) return u.toast('No audio above −60 dB in this region')
    if (a === c.offset && b === c.offset + c.len) return u.toast('No edge silence to trim')
    u.editClip(c.id, { offset: a, start: c.start + a - c.offset, len: b - a })
  }
  const range = (
    name: string,
    key: 'start' | 'len' | 'pitch' | 'gain' | 'fadeIn' | 'fadeOut',
    min: number,
    max: number,
    step: number,
    init = 0,
  ) => (
    <Range
      name={name}
      value={c[key] ?? init}
      min={min}
      max={max}
      step={step}
      onChange={(v) => u.editClip(c.id, { [key]: v }, key)}
    />
  )
  return (
    <div className="editor" style={color(u.tr.color)}>
      <div>
        <h3>{c.name || u.pat.name}</h3>
        <div className="clipwave">
          {c.audio ? (
            <Wave
              id={c.audio}
              width={330}
              reverse={c.reverse}
              from={sourceBeats ? c.offset / sourceBeats : 0}
              to={sourceBeats ? (c.offset + c.len) / sourceBeats : 1}
            />
          ) : (
            <button className="btn" onClick={() => u.setDock('Piano roll')}>
              Edit notes
            </button>
          )}
        </div>
        {source && (
          <div className="source-info">
            {((c.len * 60) / u.song.bpm).toFixed(2)}s · {source.buffer.sampleRate / 1000} kHz ·{' '}
            {source.buffer.numberOfChannels === 1
              ? 'Mono'
              : source.buffer.numberOfChannels === 2
                ? 'Stereo'
                : source.buffer.numberOfChannels + ' ch'}
          </div>
        )}
        <div className="subbar">
          <button className="textbtn" onClick={() => u.editClip(c.id, { muted: !c.muted })}>
            {c.muted ? 'Unmute' : 'Mute'}
          </button>
          {c.audio ? (
            <button
              className={'textbtn ' + (c.reverse ? 'active' : '')}
              onClick={() => u.editClip(c.id, { reverse: !c.reverse })}
            >
              Reverse
            </button>
          ) : (
            <button className="textbtn" onClick={u.unique}>
              Make unique
            </button>
          )}
          <button className="textbtn" onClick={u.splitHere}>
            Split
          </button>
        </div>
      </div>
      <div>
        {range('Start (beats)', 'start', 0, Math.max(64, c.start + c.len), u.snap)}
        {range('Length', 'len', 0.0625, Math.max(c.len, 32), u.snap)}
        {range('Pitch (st)', 'pitch', -24, 24, 1)}
        {range('Gain', 'gain', 0, Math.max(2, c.gain ?? 1), 0.01, 1)}
      </div>
      {c.audio && (
        <div>
          {range('Fade in', 'fadeIn', 0, c.len / 2, 0.05)}
          {range('Fade out', 'fadeOut', 0, c.len / 2, 0.05)}
          {source && (
            <>
              <div className="source-info">Source peak · {db(source.peak)} dBFS</div>
              <div className="source-tools">
                <button onClick={trim} title="Trim outer silence below −60 dBFS and keep sync">
                  Trim silence
                </button>
                <button
                  disabled={!source.peak}
                  onClick={() => u.editClip(c.id, { gain: Math.min(16, 10 ** (-1 / 20) / source.peak) })}
                  title="Set clip gain for a −1 dB source peak, up to +24 dB"
                >
                  Normalize
                </button>
                <button
                  onClick={() =>
                    u.editClip(c.id, { gain: 1, pitch: 0, reverse: false, fadeIn: 0, fadeOut: 0 })
                  }
                  title="Reset gain, pitch, fades and reverse"
                >
                  Reset
                </button>
              </div>
            </>
          )}
          {c.audio.startsWith('missing:') && (
            <button className="btn" onClick={() => u.files({ assign: true, track: u.tr.id })}>
              Relink sample
            </button>
          )}
        </div>
      )}
    </div>
  )
}
const tabs: Dock[] = ['Mixer', 'Piano roll', 'Channel rack', 'Instrument', 'Clip']
export function BottomDock({ u }: { u: Studio }) {
  const ref = useRef<HTMLDivElement>(null)
  const active = u.dock !== ''
  return (
    <div
      ref={ref}
      className={'dock ' + (!active ? 'closed ' : '') + (u.full && active ? 'full' : '')}
      style={u.dockHeight && active && !u.full ? { height: u.dockHeight } : undefined}
    >
      {active && (
        <div
          className="resize"
          onPointerDown={(e) => {
            const h = ref.current!.clientHeight
            u.setFull(false)
            drag(e, (x, y) => u.resizeDock(clamp(h - y, 186, window.innerHeight - 310)))
          }}
        />
      )}
      <div className="dock-header">
        {tabs.map((name, i) => {
          const I = [SlidersVertical, Piano, Grid2X2, AudioWaveform, Scissors][i]
          return (
            <button
              className={'tab ' + (u.dock === name ? 'selected' : '') + (i > 2 ? ' extra' : '')}
              key={name}
              onClick={() => u.openDock(name)}
            >
              <I size={15} />
              {name}
            </button>
          )
        })}
        <span className="spacer" />
        {['Channel rack', 'Piano roll'].includes(u.dock) && <PatternTools u={u} />}
        {active && (
          <>
            <Icon title={u.full ? 'Restore panel' : 'Maximize panel'} click={() => u.setFull(!u.full)}>
              {u.full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </Icon>
            <Icon
              title="Collapse panel"
              click={() => {
                u.setFull(false)
                u.setDock('')
              }}
            >
              <ChevronDown size={17} />
            </Icon>
          </>
        )}
      </div>
      {u.dock === 'Mixer' ? (
        <Mixer u={u} />
      ) : u.dock === 'Channel rack' ? (
        <Rack u={u} />
      ) : u.dock === 'Piano roll' ? (
        <PianoRoll u={u} />
      ) : u.dock === 'Clip' ? (
        <ClipEditor u={u} />
      ) : u.dock === 'Instrument' ? (
        <Instrument u={u} />
      ) : null}
    </div>
  )
}

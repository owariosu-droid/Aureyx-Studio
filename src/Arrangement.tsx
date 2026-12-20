import { useEffect, useState, useRef, useMemo, type MouseEvent, type PointerEvent as PE } from 'react'
import {
  AudioLines,
  ChevronDown,
  ChevronsLeftRight,
  ChartNoAxesGantt,
  Eraser,
  Flag,
  Magnet,
  MoreHorizontal,
  MousePointer2,
  PanelLeft,
  Pencil,
  Plus,
  Scissors,
  VolumeX,
  ZoomIn,
  ZoomOut,
  Rows3,
} from 'lucide-react'
import { engine, media } from './engine'
import { GainLane } from './GainLane'
import { Waypoints } from 'lucide-react'
import { Wave } from './Browser'
import { color, drag, Icon, Glyph, ToggleMS } from './ui'
import { addMarker } from './Header'
import { endOf, clamp, quant, pad, active, uid, type Clip, type Note, type Track } from './model'
import { type Studio } from './studio'
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null),
    [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current!
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    const obs = new ResizeObserver(update)
    obs.observe(el)
    update()
    return () => obs.disconnect()
  }, [])
  return { ref, ...size }
}
export function Snap({ u }: { u: Studio }) {
  return (
    <label className="snap">
      <Magnet size={15} />
      <select aria-label="Snap grid" value={u.snap} onChange={(e) => u.setSnap(+e.target.value)}>
        {[
          [4, '1 bar'],
          [2, '1/2'],
          [1, '1/4'],
          [0.5, '1/8'],
          [1 / 3, '1/8T'],
          [0.25, '1/16'],
          [0.125, '1/32'],
          [1 / 96, 'Free'],
        ].map(([val, label]) => (
          <option key={val} value={val}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={12} />
    </label>
  )
}
function Toolbar({ u }: { u: Studio }) {
  return (
    <div className="arr-tools">
      <Icon title="Toggle sounds (⌘B)" active={u.browser} click={() => u.showBrowser(!u.browser)}>
        <PanelLeft size={17} />
      </Icon>
      <i className="sep" />
      <div className="arr-title">
        <Rows3 size={16} />
        <b>Arrangement</b>
      </div>
      <div className="tools">
        {[MousePointer2, Pencil, Scissors, Eraser, Waypoints].map((I, i) => {
          const name = ['Select', 'Draw', 'Split', 'Erase', 'Volume'][i]
          return (
            <Icon
              key={name}
              title={name + ' (' + (i + 1) + ')'}
              click={() => u.setTool(name)}
              active={u.tool === name}
            >
              <I size={16} fill={i === 0 ? 'currentColor' : 'none'} />
            </Icon>
          )
        })}
      </div>
      <i className="sep" />
      <Snap u={u} />
      <Icon title="Add marker at playhead" click={() => addMarker(u)}>
        <Flag size={15} />
      </Icon>
      <div className="spacer" />
      <div className="zoom">
        <Icon title="Zoom out (-)" click={() => u.setZoom(Math.max(0.25, u.zoom / 1.25))}>
          <ZoomOut size={16} />
        </Icon>
        <input
          aria-label="Horizontal zoom"
          type="range"
          min="-2"
          max="3.58"
          step=".05"
          value={Math.log2(u.zoom)}
          onChange={(e) => u.setZoom(2 ** +e.target.value)}
        />
        <Icon title="Zoom in (+)" click={() => u.setZoom(Math.min(12, u.zoom * 1.25))}>
          <ZoomIn size={16} />
        </Icon>
        <Icon title="Fit song" click={() => u.setZoom(clamp((u.bar * 16) / endOf(u.song), 0.05, 12))}>
          <ChevronsLeftRight size={17} />
        </Icon>
      </div>
    </div>
  )
}
function NotePreview({ notes, c }: { notes: Note[]; c: Clip }) {
  const strokes = useMemo(() => {
    let min = 127,
      max = 0
    for (const n of notes) {
      min = Math.min(min, n.n)
      max = Math.max(max, n.n)
    }
    const dy = 75 / Math.max(6, max - min)
    return notes
      .slice(0, 10000)
      .map(
        (n) =>
          'M' +
          ((1000 * (n.t - c.offset)) / c.len).toFixed(2) +
          ' ' +
          (50 + ((min + max) / 2 - n.n) * dy).toFixed(2) +
          'h' +
          Math.max(3, (1000 * n.d) / c.len - 3).toFixed(2),
      )
      .join('')
  }, [notes, c.offset, c.len])
  return (
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="midi-preview">
      <path d={strokes} fill="none" stroke="currentColor" strokeWidth="8.5" />
    </svg>
  )
}
const tools = ['Split', 'Erase']
function Block({
  u,
  c,
  t,
  unit,
  startAt,
}: {
  u: Studio
  c: Clip
  t: Track
  unit: number
  startAt: (e: MouseEvent) => number
}) {
  const p = u.song.patterns.find((p) => p.id === c.pattern),
    notes = p?.parts[t.id] || [],
    len = c.len * unit,
    src = c.audio && media.get(c.audio)
  const sourceLen = src
    ? (src.buffer.duration * u.song.bpm) / 60
    : c.audio?.startsWith('factory:')
      ? ((c.audio === 'factory:choir' ? 16 : c.audio === 'factory:kickfill' ? 4 : 8) * u.song.bpm) / 128
      : c.len
  function down(e: PE<HTMLDivElement>) {
    e.stopPropagation()
    if (e.button !== 0) return
    if (u.tool === 'Erase') {
      u.remove(c.id)
      return
    }
    if (u.tool === 'Split') {
      u.split(c, startAt(e))
      return
    }
    u.choose(c)
    const bounds = e.currentTarget.getBoundingClientRect(),
      edge = Math.min(6, len / 5)
    const left = e.clientX - bounds.left < edge,
      right = bounds.right - e.clientX < edge
    let started = false,
      dest = c.track
    const copy = e.altKey && !left && !right
    const id = copy ? uid() : c.id
    drag(
      e,
      (x, y, v) => {
        if (!started && Math.abs(x) < 3 && Math.abs(y) < 4) return
        if (!left && !right)
          dest = document.elementFromPoint(v.clientX, v.clientY)?.closest('.lane')?.id.slice(5) || c.track
        if (!started && copy) {
          u.change((s) => {
            s.clips.push({ ...c, id })
          })
          u.selectClip(id)
        }
        started = true
        const delta = quant(x / unit, u.snap)
        if (left) {
          const shift = clamp(delta, -Math.min(c.offset, c.start), c.len - Math.min(u.snap, c.len))
          u.editClip(id, { start: c.start + shift, len: c.len - shift, offset: c.offset + shift }, 'trim')
        } else if (right) u.editClip(id, { len: Math.max(u.snap, c.len + delta) }, 'resize')
        else u.editClip(id, { start: Math.max(0, c.start + delta) }, 'move')
      },
      () => {
        if (started && dest !== c.track) u.moveTo(id, dest)
      },
    )
  }
  return (
    <div
      className={
        'clip ' +
        (u.selected?.id === c.id ? 'focused ' : '') +
        (c.muted ? 'dim ' : '') +
        (c.audio ? 'audio' : 'midiblock')
      }
      style={{ left: c.start * unit, width: Math.max(len - 2, 4) }}
      title={(c.name || p?.name || t.name) + ' · Double-click to edit · Drag edges to trim'}
      onPointerDown={down}
      onDoubleClick={(e) => {
        e.stopPropagation()
        if (!tools.includes(u.tool)) {
          u.choose(c)
          u.setDock(c.audio ? 'Clip' : 'Piano roll')
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        u.choose(c)
        u.context({ kind: 'clip', x: e.clientX, y: e.clientY })
      }}
    >
      <div className="clip-name">
        {c.muted ? (
          <VolumeX size={11} />
        ) : c.audio ? (
          <AudioLines size={11} />
        ) : (
          <ChartNoAxesGantt size={12} />
        )}
        <span>{c.name || p?.name || t.name}</span>
      </div>
      {c.audio ? (
        c.audio.startsWith('missing:') ? (
          <small>Relink audio</small>
        ) : (
          <Wave
            id={c.audio}
            width={len}
            from={c.offset / sourceLen}
            to={(c.offset + c.len) / sourceLen}
            reverse={c.reverse}
          />
        )
      ) : (
        <NotePreview notes={notes} c={c} />
      )}
      <i className="trim left" />
      <i className="trim right" />
    </div>
  )
}
export function Arrangement({ u }: { u: Studio }) {
  const { ref, w, h } = useSize<HTMLDivElement>()
  const { song, bar, zoom } = u
  const [left, scroll] = useState(0),
    [top, scrollY] = useState(0)
  const header = w > 1060 ? 192 : w > 760 ? 172 : 141
  const barWidth = Math.max(10, ((w - header) / 16) * zoom),
    unit = barWidth / bar
  const width = Math.max(
    w - header,
    barWidth * Math.max(24, Math.ceil(Math.max(endOf(song), song.loop[1]) / bar) + 8),
  )
  const row = Math.min(82, Math.max(40, (h - 42) / Math.max(7, Math.min(8, song.tracks.length))))
  const viewStart = Math.max(0, left / unit - bar * 2),
    viewEnd = (left + w) / unit + bar * 2
  const x = (e: MouseEvent) =>
    Math.max(
      0,
      quant(
        (e.clientX - ref.current!.getBoundingClientRect().left - header + ref.current!.scrollLeft) / unit,
        u.snap,
      ),
    )
  const first = Math.max(0, Math.floor(left / barWidth) - 1)
  const headers = Array.from({ length: Math.ceil(w / barWidth) + 3 }, (_, i) => i + first)
  const clipMap = useMemo(() => {
    const m = new Map<string, Clip[]>()
    for (const c of song.clips) {
      if (!m.has(c.track)) m.set(c.track, [])
      m.get(c.track)!.push(c)
    }
    return m
  }, [song.clips])
  function drop(e: React.DragEvent, t?: Track) {
    e.stopPropagation()
    e.preventDefault()
    const sound = e.dataTransfer.getData('aureyx/sound')
    if (sound) {
      if (t) u.setSound(t.id, sound)
      else u.addTrack(sound)
      return
    }
    u.importFiles(Array.from(e.dataTransfer.files), { track: t?.id, start: x(e) })
  }
  return (
    <main className="arrangement">
      <Toolbar u={u} />
      <div
        className={'sequence ' + u.tool}
        id="sequence"
        ref={ref}
        onScroll={(e) => {
          scroll(e.currentTarget.scrollLeft)
          scrollY(e.currentTarget.scrollTop)
        }}
        onDrop={(e) => drop(e)}
      >
        <div
          className="sheet"
          style={
            {
              width: width + header,
              minHeight: '100%',
              '--head': header + 'px',
              '--bar': barWidth + 'px',
              '--beat': barWidth / song.num + 'px',
            } as React.CSSProperties
          }
        >
          <div className="ruler">
            <div className="addtrack">
              <button onClick={() => u.open('track')}>
                <Plus size={15} />
                Add track
              </button>
              <small>{pad(song.tracks.length)}</small>
            </div>
            <div
              className="ruler-body"
              onPointerDown={(e) => {
                if (e.button !== 0) return
                const start = x(e)
                if (e.shiftKey)
                  drag(e, (dx) => {
                    const end = Math.max(0, start + quant(dx / unit, u.snap))
                    if (Math.abs(end - start) >= 0.25) {
                      u.change((s) => {
                        s.loop = [Math.min(start, end), Math.max(start, end)]
                      }, 'loop')
                      u.toggleLoop(true)
                    }
                  })
                else {
                  u.seek(start)
                  drag(e, (dx) => u.seek(start + quant(dx / unit, u.snap)))
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                u.open('loop')
              }}
              title="Click to seek · Shift-drag for loop range"
            >
              {u.loop && !u.mode && (
                <div
                  className="loop-bar"
                  style={{ left: song.loop[0] * unit, width: (song.loop[1] - song.loop[0]) * unit }}
                />
              )}
              {headers.map((i) => (
                <span className="tick" key={i} style={{ left: barWidth * i }}>
                  {i % (barWidth < 24 ? 4 : barWidth < 38 ? 2 : 1) === 0 ? i + 1 : ''}
                </span>
              ))}
              {song.markers.map((m, i) => (
                <button
                  key={i}
                  className="marker"
                  style={{ left: m.t * unit }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => u.seek(m.t)}
                  onDoubleClick={() =>
                    u.ask({
                      title: 'Rename marker',
                      value: m.name,
                      done: (name) =>
                        u.change((s) => {
                          s.markers[i].name = name
                        }),
                    })
                  }
                  onContextMenu={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    u.change((s) => {
                      s.markers.splice(i, 1)
                    })
                  }}
                  title="Double-click to rename · Right-click to remove"
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>
          <div className="lanes" style={{ minHeight: Math.max(0, h - 42) }}>
            {song.tracks.map((t, i) => {
              if ((i + 1) * row < top - 100 || i * row > top + h + 100)
                return <div key={t.id} style={{ height: row }} />
              return (
                <div
                  key={t.id}
                  style={{ height: row, ...color(t.color) }}
                  id={'lane-' + t.id}
                  className={
                    'lane ' +
                    (u.tr.id === t.id ? 'selected ' : '') +
                    (!active(t, song.tracks) ? 'dimmed' : '')
                  }
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => drop(e, t)}
                >
                  <div
                    className="track-label"
                    onClick={() => u.focus(t.id)}
                    onDoubleClick={() => {
                      u.focus(t.id)
                      u.open('channel')
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      u.focus(t.id)
                      u.context({ kind: 'track', x: e.clientX, y: e.clientY })
                    }}
                  >
                    <span className="number">{pad(i + 1)}</span>
                    <div className="track-symbol">
                      <Glyph sound={t.sound} />
                    </div>
                    <div className="t-main">
                      <b>{t.name}</b>
                      <ToggleMS u={u} t={t} />
                    </div>
                    <button
                      title="Track options"
                      className="dots"
                      onClick={(e) => {
                        e.stopPropagation()
                        u.focus(t.id)
                        u.context({ kind: 'track', x: e.clientX, y: e.clientY })
                      }}
                    >
                      <MoreHorizontal size={15} />
                    </button>
                  </div>
                  <div
                    className="gridlane"
                    onPointerDown={(e) => {
                      if (e.button !== 0) return
                      u.focus(t.id)
                      u.selectClip('')
                      if (u.tool === 'Draw') u.place(x(e), t.id)
                      else if (u.tool === 'Select') u.seek(x(e))
                    }}
                    onDoubleClick={(e) => {
                      if (u.tool === 'Select') {
                        u.place(x(e), t.id)
                        u.setDock('Piano roll')
                      }
                    }}
                  >
                    {clipMap
                      .get(t.id)
                      ?.filter((c) => c.start + c.len >= viewStart && c.start <= viewEnd)
                      .map((c) => (
                        <Block key={c.id} c={c} u={u} t={t} unit={unit} startAt={x} />
                      ))}
                    {u.tool === 'Volume' && <GainLane u={u} t={t} unit={unit} width={width} />}
                  </div>
                </div>
              )
            })}
          </div>
          {!u.mode && (
            <div
              className="playhead"
              data-head={unit}
              data-header={header}
              id="arrhead"
              style={{ left: header, transform: 'translateX(' + engine.now() * unit + 'px)' }}
            />
          )}
        </div>
      </div>
    </main>
  )
}

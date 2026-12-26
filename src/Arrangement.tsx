import { useEffect, useState, useRef, useMemo, type MouseEvent, type PointerEvent as PE } from 'react'
import {
  AudioLines,
  ChevronDown,
  ChevronsLeftRight,
  ChartNoAxesGantt,
  Eraser,
  Flag,
  ListEnd,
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
import { clipRange } from './events'
import { engine, media } from './engine'
import { GainLane } from './GainLane'
import { Waypoints } from 'lucide-react'
import { Wave } from './Browser'
import { clock, color, drag, Icon, Glyph, ToggleMS } from './ui'
import { addMarker } from './Header'
import { endOf, clamp, quant, pad, active, type Clip, type Note, type Track } from './model'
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
      <Icon title="Follow playhead" active={u.follow} click={u.toggleFollow}>
        <ListEnd size={16} />
      </Icon>
      <div className="spacer" />
      <div className="zoom">
        <Icon title="Zoom out (-)" click={() => u.setZoom(Math.max(0.01, u.zoom / 1.25))}>
          <ZoomOut size={16} />
        </Icon>
        <input
          aria-label="Horizontal zoom"
          type="range"
          min="-6.64"
          max="3.58"
          step=".05"
          value={Math.log2(u.zoom)}
          onChange={(e) => u.setZoom(2 ** +e.target.value)}
        />
        <Icon title="Zoom in (+)" click={() => u.setZoom(Math.min(12, u.zoom * 1.25))}>
          <ZoomIn size={16} />
        </Icon>
        <Icon title="Fit song" click={() => u.fit()}>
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
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      u.toggleClip(c)
      return
    }
    const multi = u.selectedIDs.has(c.id) && u.group.length > 1
    if (!multi) u.choose(c)
    const bounds = e.currentTarget.getBoundingClientRect(),
      edge = Math.min(6, len / 5)
    const left = e.clientX - bounds.left < edge,
      right = bounds.right - e.clientX < edge
    if (multi && !left && !right) {
      const blocks = [...document.querySelectorAll<HTMLElement>('.clip.focused')]
      const minimum = u.group.reduce((v, c) => Math.min(v, c.start), Infinity)
      let dx = 0
      drag(
        e,
        (x) => {
          dx = Math.max(-minimum, quant(x / unit, u.snap))
          for (const el of blocks) el.style.transform = 'translateX(' + dx * unit + 'px)'
        },
        () => {
          for (const el of blocks) el.style.removeProperty('transform')
          if (dx) u.shiftGroup(dx, e.altKey)
          else u.choose(c)
        },
      )
      return
    }
    if (multi) u.choose(c)
    // Move the preview in place. Commit one edit on pointer-up, keeping playback intact.
    const block = e.currentTarget
    const copy = e.altKey && !left && !right
    const startWidth = block.style.width
    let dest = c.track,
      delta = 0,
      started = false
    drag(
      e,
      (x, y, v) => {
        if (!started && Math.abs(x) < 3 && Math.abs(y) < 4) return
        started = true
        delta = quant(x / unit, u.snap)
        if (left) delta = clamp(delta, -Math.min(c.offset, c.start), c.len - Math.min(c.len, u.snap))
        else if (right) delta = Math.max(Math.min(c.len, u.snap) - c.len, delta)
        else {
          delta = Math.max(-c.start, delta)
          block.style.pointerEvents = 'none'
          const lane = document.elementFromPoint(v.clientX, v.clientY)?.closest('.lane')
          dest = lane?.id.slice(5) || c.track
          const dy = lane
            ? lane.getBoundingClientRect().top - block.closest('.lane')!.getBoundingClientRect().top
            : 0
          block.style.transform = 'translate(' + delta * unit + 'px,' + dy + 'px)'
          block.style.zIndex = '8'
          return
        }
        if (left) block.style.transform = 'translateX(' + delta * unit + 'px)'
        block.style.width = Math.max(4, (c.len + (left ? -delta : delta)) * unit - 2) + 'px'
      },
      () => {
        if (!started) return
        block.style.width = startWidth
        block.style.removeProperty('transform')
        block.style.removeProperty('pointer-events')
        block.style.removeProperty('z-index')
        if (left) u.editClip(c.id, { start: c.start + delta, len: c.len - delta, offset: c.offset + delta })
        else if (right) u.editClip(c.id, { len: c.len + delta })
        else if (dest !== c.track || delta || copy) u.moveTo(c, dest, delta, copy)
      },
    )
  }
  return (
    <div
      className={
        'clip ' +
        (u.selectedIDs.has(c.id) ? 'focused ' : '') +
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
        if (!u.selectedIDs.has(c.id)) u.choose(c)
        u.context({ kind: 'clip', x: e.clientX, y: e.clientY })
      }}
    >
      <div className="clip-name">
        {len < 65 ? null : c.muted ? (
          <VolumeX size={11} />
        ) : c.audio ? (
          <AudioLines size={11} />
        ) : (
          <ChartNoAxesGantt size={12} />
        )}
        <span>{c.name || p?.name || t.name}</span>
      </div>
      {len < 14 ? null : c.audio ? (
        c.audio.startsWith('missing:') ? (
          <small>Relink audio</small>
        ) : (
          <Wave
            id={c.audio}
            width={len}
            from={(c.offset * 2 ** ((c.pitch || 0) / 12)) / sourceLen}
            to={((c.offset + c.len) * 2 ** ((c.pitch || 0) / 12)) / sourceLen}
            reverse={c.reverse}
          />
        )
      ) : (
        <NotePreview notes={notes} c={c} />
      )}
    </div>
  )
}
export function Arrangement({ u }: { u: Studio }) {
  const { ref, w, h } = useSize<HTMLDivElement>()
  const { song, bar, zoom } = u
  const [left, scroll] = useState(0),
    [top, scrollY] = useState(0)
  const header = w > 1060 ? 192 : w > 760 ? 172 : 141
  const barWidth = Math.max(0.2, ((w - header) / 16) * zoom),
    unit = barWidth / bar
  const songEnd = useMemo(() => endOf(song), [song.clips, song.num, song.den])
  const width = Math.max(
    w - header,
    barWidth * Math.max(24, Math.ceil(Math.max(songEnd, song.loop[1]) / bar) + 8),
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
  const labelEvery = 2 ** Math.max(0, Math.ceil(Math.log2(24 / barWidth)))
  const headers = Array.from(
    { length: Math.ceil(w / barWidth / labelEvery) + 3 },
    (_, i) => (i + Math.floor(first / labelEvery)) * labelEvery,
  )
  const upper = Math.max(0, Math.floor((top - 100) / row))
  const lower = Math.min(song.tracks.length, Math.ceil((top + h + 100) / row) + 1)
  const clipMap = useMemo(() => {
    const m = new Map<string, Clip[]>()
    for (const c of song.clips) {
      if (!m.has(c.track)) m.set(c.track, [])
      m.get(c.track)!.push(c)
    }
    return new Map([...m].map(([id, clips]) => [id, clipRange(clips)]))
  }, [song.clips])
  const hint = useRef<HTMLDivElement>(null)
  function clearDrop() {
    if (hint.current) hint.current.hidden = true
    ref.current?.querySelector('.drop-target')?.classList.remove('drop-target')
  }
  function showDrop(e: React.DragEvent) {
    if (
      !hint.current ||
      (!e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes('aureyx/audio'))
    )
      return
    e.preventDefault()
    const el = e.target as Element
    const lane = el.closest('.lane')
    const prev = ref.current?.querySelector('.drop-target')
    if (prev !== lane) {
      prev?.classList.remove('drop-target')
      lane?.classList.add('drop-target')
    }
    const at = x(e)
    const left = Math.max(header, header + at * unit - (ref.current?.scrollLeft || 0))
    const mark = hint.current
    mark.style.left = left + 'px'
    mark.hidden = false
    mark.classList.toggle('flip', left > w - 180)
    const name = lane?.querySelector('.t-main b')?.textContent || 'New track'
    mark.textContent = name + ' · ' + clock(u, at)
  }
  function drop(e: React.DragEvent, t?: Track) {
    clearDrop()
    e.stopPropagation()
    e.preventDefault()
    const sound = e.dataTransfer.getData('aureyx/sound')
    if (sound) {
      if (t) u.setSound(t.id, sound)
      else u.addTrack(sound)
      return
    }
    const id = e.dataTransfer.getData('aureyx/audio')
    const dest = { track: t?.id, start: x(e) }
    if (id) u.reuseAudio(id, dest)
    else u.dropFiles(e.dataTransfer, dest)
  }
  return (
    <main className="arrangement">
      <Toolbar u={u} />
      <div ref={hint} className="drop-guide" hidden />
      <div
        className={'sequence ' + u.tool}
        id="sequence"
        ref={ref}
        onScroll={(e) => {
          scroll(e.currentTarget.scrollLeft)
          scrollY(e.currentTarget.scrollTop)
        }}
        onDragOver={showDrop}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) clearDrop()
        }}
        onDragEnd={clearDrop}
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
                  {i + 1}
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
            {upper > 0 && <div style={{ height: upper * row }} />}
            {song.tracks.slice(upper, lower).map((t, slot) => {
              const i = upper + slot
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
                      if (u.tool === 'Select' && !e.shiftKey) {
                        const startX = e.clientX,
                          startY = e.clientY,
                          origin = x(e)
                        const outline = document.createElement('div')
                        outline.className = 'marquee'
                        let a = origin,
                          b = origin,
                          firstRow = i,
                          lastRow = i,
                          moved = false
                        drag(
                          e,
                          (dx, dy, v) => {
                            if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return
                            if (!moved) document.querySelector('.studio')?.appendChild(outline)
                            moved = true
                            const target = x(v as unknown as MouseEvent)
                            const end = Math.floor(
                              (v.clientY -
                                ref.current!.getBoundingClientRect().top -
                                42 +
                                ref.current!.scrollTop) /
                                row,
                            )
                            firstRow = Math.min(i, end)
                            lastRow = Math.max(i, end)
                            a = Math.min(origin, target)
                            b = Math.max(origin, target)
                            Object.assign(outline.style, {
                              left: Math.min(startX, v.clientX) + 'px',
                              top: Math.min(startY, v.clientY) + 'px',
                              width: Math.abs(dx) + 'px',
                              height: Math.abs(dy) + 'px',
                            })
                          },
                          () => {
                            outline.remove()
                            if (!moved) return
                            const lanes = new Set(
                              song.tracks.slice(Math.max(0, firstRow), lastRow + 1).map((t) => t.id),
                            )
                            u.selectGroup(
                              song.clips.filter(
                                (c) => lanes.has(c.track) && c.start < b && c.start + c.len > a,
                              ),
                            )
                          },
                        )
                      }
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
                      .get(t.id)?.(viewStart, viewEnd)
                      .map((c) => (
                        <Block key={c.id} c={c} u={u} t={t} unit={unit} startAt={x} />
                      ))}
                    {u.tool === 'Volume' && <GainLane u={u} t={t} unit={unit} width={width} />}
                  </div>
                </div>
              )
            })}
            {lower < song.tracks.length && <div style={{ height: (song.tracks.length - lower) * row }} />}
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

import { useState, useEffect } from 'react'
import {
  AudioLines,
  LayoutList,
  PanelsTopLeft,
  X,
  ArrowDownAZ,
  ArrowUp,
  ArrowDown,
  Search,
  CornerDownLeft,
  ChevronRight,
  TriangleAlert,
} from 'lucide-react'
import { type Studio } from './studio'
import { Dialog, clock } from './ui'
import { lists } from './Header'
import { formatSize } from './media'
import { engine } from './engine'
import type { Placement } from './importAudio'

export function QueueDialog({ u }: { u: Studio }) {
  const q = u.queue!
  const [files, set] = useState(q.files)
  const [layout, pick] = useState<Placement>('stack')
  const [anchor, at] = useState('drop')
  const dest = u.song.tracks.find((t) => t.id === q.target.track)
  const start =
    anchor === 'zero'
      ? 0
      : anchor === 'loop'
        ? u.song.loop[0]
        : anchor === 'cursor'
          ? Math.max(0, engine.now())
          : q.target.start || 0
  function move(index: number, delta: number) {
    const next = [...files]
    next.splice(index + delta, 0, ...next.splice(index, 1))
    set(next)
  }
  return (
    <Dialog title="Import audio" u={u}>
      <div className="queue-types">
        <button className={layout === 'stack' ? 'picked' : ''} onClick={() => pick('stack')}>
          <LayoutList /> Separate tracks
        </button>
        <button className={layout === 'sequence' ? 'picked' : ''} onClick={() => pick('sequence')}>
          <PanelsTopLeft /> Consecutive clips
        </button>
      </div>
      <p>
        {layout === 'stack' ? 'Align stems at the same start time.' : 'Place files end to end on one track.'}{' '}
        {dest
          ? 'Start on ' + dest.name + '.'
          : layout === 'stack'
            ? 'Each file gets a new track.'
            : 'Create one new track.'}
      </p>
      <div className="queue-heading">
        <span>
          {files.length} files · {formatSize(files.reduce((a, f) => a + f.size, 0))}
        </span>
        <button
          onClick={() =>
            set([...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))
          }
        >
          <ArrowDownAZ size={14} /> Sort by name
        </button>
      </div>
      <div className="queue-rows">
        {files.map((f, i) => (
          <div className="queued-file" key={i}>
            <AudioLines size={16} />
            <span title={f.name}>{f.name}</span>
            <small>{formatSize(f.size)}</small>
            <button aria-label={'Move ' + f.name + ' up'} onClick={() => move(i, -1)} disabled={i === 0}>
              <ArrowUp size={13} />
            </button>
            <button
              aria-label={'Move ' + f.name + ' down'}
              onClick={() => move(i, 1)}
              disabled={i === files.length - 1}
            >
              <ArrowDown size={13} />
            </button>
            <button aria-label={'Remove ' + f.name} onClick={() => set(files.filter((_, j) => i !== j))}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
      <label className="line">
        Start at
        <select aria-label="Import start" value={anchor} onChange={(e) => at(e.target.value)}>
          <option value="drop">Captured position · {clock(u, q.target.start || 0)}</option>
          <option value="zero">Bar 1</option>
          <option value="loop">Loop start · {clock(u, u.song.loop[0])}</option>
          <option value="cursor">Current playhead</option>
        </select>
      </label>
      {u.song.tracks.some((t) => t.missing) && (
        <p>Files with matching names will relink missing samples first.</p>
      )}
      {!!q.ignored.length && <p>{q.ignored.length} unsupported files will be skipped.</p>}
      <button
        className="btn primary stretch"
        disabled={!files.length}
        onClick={() =>
          u.processQueue(
            {
              ...q,
              files,
              target: { ...q.target, start: anchor === 'cursor' ? Math.max(0, engine.now()) : start },
            },
            layout,
          )
        }
      >
        Import {files.length} {files.length === 1 ? 'file' : 'files'}
      </button>
    </Dialog>
  )
}

export function Issues({ u }: { u: Studio }) {
  const { info, issues } = u.batch!
  return (
    <Dialog u={u} title="Audio import report">
      <h3>{info}</h3>
      <p>
        {issues.length} {issues.length === 1 ? 'file was' : 'files were'} skipped. You can retry these files
        separately.
      </p>
      <div className="queue-rows">
        {issues.map(({ name, reason }, i) => (
          <div key={i} className="import-error">
            <TriangleAlert size={16} />
            <div>
              <b>{name}</b>
              <p>{reason}</p>
            </div>
          </div>
        ))}
      </div>
      <button className="btn primary stretch" onClick={() => u.open('')}>
        Done
      </button>
    </Dialog>
  )
}

export function Commands({ u }: { u: Studio }) {
  const [query, filter] = useState(''),
    [index, set] = useState(0)
  const commands = Object.entries(lists(u)).flatMap(([category, rows]) =>
    rows.map(([title, run, key]) => ({ title, run, key, category })),
  )
  for (const t of u.song.tracks)
    commands.push({
      title: t.name,
      category: 'Track',
      key: '',
      run: () => {
        u.focus(t.id)
        u.revealTrack(t.id)
      },
    })
  for (const m of u.song.markers)
    commands.push({
      title: m.name,
      category: 'Marker',
      key: clock(u, m.t),
      run: () => {
        u.seek(m.t)
        u.revealBeat(m.t)
      },
    })
  const seen = new Set<string>()
  const terms = query.toLowerCase().trim().split(/\s+/)
  const items = commands
    .filter((c) => {
      if (c.title === 'Find command…' || (c.category === 'project' && seen.has(c.title))) return false
      seen.add(c.title)
      return terms.every((t) => (c.category + ' ' + c.title).toLowerCase().includes(t))
    })
    .slice(0, 100)
  function run(i: number) {
    if (!items[i]) return
    u.open('')
    items[i].run()
  }
  useEffect(() => {
    document.querySelector('.palette .current')?.scrollIntoView({ block: 'nearest' })
  }, [index, query])
  return (
    <Dialog title="Find a command" u={u}>
      <div className="command-search">
        <Search size={17} />
        <input
          value={query}
          autoFocus
          aria-label="Find a command"
          placeholder="Search actions, tracks or markers…"
          onChange={(e) => {
            filter(e.target.value)
            set(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              run(index)
            }
            if (items.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              set((index + items.length + (e.key === 'ArrowDown' ? 1 : -1)) % items.length)
            }
          }}
        />
      </div>
      <div className="palette">
        {items.map((c, i) => (
          <button key={i} className={index === i ? 'current' : ''} onClick={() => run(i)}>
            <small>{c.category}</small>
            <span>{c.title}</span>
            <kbd>{c.key}</kbd>
            {index === i ? <CornerDownLeft size={14} /> : <ChevronRight size={14} />}
          </button>
        ))}
        {!items.length && <p>No matches. Try a track name or “loop”.</p>}
      </div>
      <div className="palette-hint">↑ ↓ Navigate　 ↵ Run　 Esc Close</div>
    </Dialog>
  )
}

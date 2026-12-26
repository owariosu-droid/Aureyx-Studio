import { useState, useMemo, useEffect, useRef } from 'react'
import {
  AudioLines,
  ChevronDown,
  ChevronRight,
  Drum,
  FolderOpen,
  Guitar,
  PanelLeft,
  Pause,
  Piano,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Wind,
  Folder,
  Layers,
  Volume1,
} from 'lucide-react'
import { soundGroups, sounds, track, clamp } from './model'
import { preview, media } from './engine'
import { oneShot } from './voices'
import { Icon } from './ui'
import art from './nocturne.webp'
import bank from './peaks.json'
import type { Studio } from './studio'
import { preferences } from './io'
const factoryPeaks = new Map<string, Float32Array>()
function getPeaks(id: string) {
  const imported = media.get(id)
  if (imported) return imported.peaks
  const key = id.replace(/^factory:/, '')
  const enc = (bank as Record<string, string>)[key]
  if (!enc) return
  if (!factoryPeaks.has(key))
    factoryPeaks.set(
      key,
      Float32Array.from(atob(enc), (c) => c.charCodeAt(0) / 255),
    )
  return factoryPeaks.get(key)
}
export function Wave({
  id,
  width = 230,
  from = 0,
  to = 1,
  reverse = false,
  thin = false,
}: {
  id: string
  width?: number
  from?: number
  to?: number
  reverse?: boolean
  thin?: boolean
}) {
  const path = useMemo(() => {
    const src = getPeaks(id) ?? new Float32Array(1)
    const n = clamp(Math.ceil(width * (thin ? 0.55 : 1.65)), 12, 2000),
      a = from * src.length,
      step = ((to - from) * src.length) / n
    let path = ''
    for (let i = 0; i < n; i++) {
      let h = 0.018
      for (let j = Math.max(0, Math.floor(a + i * step)); j < Math.min(src.length, a + (i + 1) * step); j++)
        h = Math.max(h, src[reverse ? src.length - 1 - j : j] || 0)
      path += 'M' + i + ' ' + (50 - 48 * h).toFixed(1) + 'V' + (50 + 48 * h).toFixed(1)
    }
    return { path, n }
  }, [id, from, to, width, reverse, thin])
  return (
    <svg className="wave" viewBox={'0 0 ' + path.n + ' 100'} preserveAspectRatio="none">
      <path d={path.path} stroke="currentColor" strokeWidth={thin ? 0.72 : 1.1} />
    </svg>
  )
}
export function Browser({ u }: { u: Studio }) {
  const [search, filter] = useState(''),
    [tab, change] = useState(0),
    [groups, expand] = useState(['Drums']),
    [pick, choose] = useState('Crypt Kick'),
    [stars, favorite] = useState<string[]>(['Crypt Kick', 'Ghost Choir', 'Sub Bass']),
    [live, listen] = useState(false),
    [auto, autoPlay] = useState(true)
  const t = useRef(0),
    cancel = useRef(() => {})
  useEffect(() => {
    void preferences('stars').then((v) => {
      if (v) favorite(JSON.parse(v))
    })
  }, [])
  function play(name: string) {
    choose(name)
    listen(true)
    clearTimeout(t.current)
    const source = media.get(name)
    if (source) {
      const len = Math.min(source.buffer.duration, 8)
      cancel.current = preview({ ...u.tr, sample: name, patch: undefined }, 60, len)
      t.current = window.setTimeout(() => listen(false), len * 1000)
      return
    }
    cancel.current = preview(track(0, name, name), /Bass/.test(name) ? 38 : 62, 1.2)
    t.current = window.setTimeout(() => listen(false), oneShot(name) ? 750 : 1600)
  }
  function audition(name: string) {
    if (auto) play(name)
    else choose(name)
  }
  function star(name: string) {
    const next = stars.includes(name) ? stars.filter((v) => v !== name) : [...stars, name]
    favorite(next)
    void preferences('stars', JSON.stringify(next))
  }
  const match = (v: string) => v.toLowerCase().includes(search.toLowerCase())
  const items = (list: string[]) =>
    list.filter(match).map((name) => (
      <div
        key={name}
        className={'sound ' + (pick === name ? 'chosen' : '')}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('aureyx/sound', name)
          e.dataTransfer.effectAllowed = 'copy'
        }}
        onClick={() => audition(name)}
        onDoubleClick={() => {
          u.addTrack(name)
          u.toast(name + ' added')
        }}
        title="Click to preview · Double-click to add · Drag onto a track"
      >
        <AudioLines size={15} />
        <span>{name}</span>
        <button
          title="Favorite"
          className={stars.includes(name) ? 'starred' : ''}
          onClick={(e) => {
            e.stopPropagation()
            star(name)
          }}
        >
          <Star size={13} fill={stars.includes(name) ? 'currentColor' : 'none'} />
        </button>
      </div>
    ))
  return (
    <aside className="browser">
      <header>
        <PanelLeft size={16} />
        <b>Sounds</b>
        <Icon title="Import files" click={() => u.open('import')}>
          <FolderOpen size={16} />
        </Icon>
      </header>
      <div className="search">
        <Search size={15} />
        <input
          type="search"
          placeholder="Search sounds…"
          value={search}
          onChange={(e) => filter(e.target.value)}
          aria-label="Search sounds"
        />
      </div>
      <div className="btabs">
        {['Library', 'Project', 'Favorites'].map((name, i) => (
          <button
            key={name}
            className={tab === i ? 'here' : ''}
            onClick={() => {
              change(i)
              filter('')
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="sound-scroll">
        {tab === 0 && !search && (
          <div
            className="cover"
            style={{ backgroundImage: 'linear-gradient(10deg,#090811e6,transparent 72%),url(' + art + ')' }}
          >
            <small>FACTORY BANK</small>
            <strong>Cathedral</strong>
          </div>
        )}
        {tab === 2 &&
          (!stars.filter(match).length ? (
            <p>No favorites found. Star a sound in the library.</p>
          ) : (
            items(stars)
          ))}
        {tab === 0 &&
          (search ? (
            sounds.some(match) ? (
              items(sounds)
            ) : (
              <p>No sounds found</p>
            )
          ) : (
            Object.entries(soundGroups).map(([name, list], i) => {
              const I = [Drum, Guitar, Piano, SlidersHorizontal, Wind][i],
                on = groups.includes(name)
              return (
                <div key={name}>
                  <button
                    className={'group ' + (on ? 'expanded' : '')}
                    onClick={() => expand(on ? groups.filter((g) => g !== name) : [...groups, name])}
                  >
                    {on ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <I size={16} />
                    {name}
                    <small>{list.length}</small>
                  </button>
                  {on && <div className="sound-list">{items(list)}</div>}
                </div>
              )
            })
          ))}
        {tab === 1 && (
          <>
            <button className="group" onClick={u.createPattern}>
              <Layers size={15} />
              Patterns <Plus size={14} />
            </button>
            {u.song.patterns
              .filter((p) => match(p.name))
              .map((p) => (
                <button
                  className={'sound ' + (u.pat.id === p.id ? 'chosen' : '')}
                  key={p.id}
                  onClick={() => {
                    u.pickPattern(p.id)
                    u.setDock('Channel rack')
                  }}
                >
                  {p.name}
                </button>
              ))}
            <div className="group">
              <Folder size={15} />
              Audio files
            </div>
            {[...media.entries()]
              .filter(([, m]) => match(m.name))
              .map(([id, m]) => (
                <button
                  key={id}
                  className={'sound audio-source ' + (pick === id ? 'chosen' : '')}
                  draggable
                  title={m.name + ' · Drag to playlist · Double-click to assign to ' + u.tr.name}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('aureyx/audio', id)
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  onClick={() => audition(id)}
                  onDoubleClick={() => u.editTrack(u.tr.id, { sample: id, patch: undefined })}
                >
                  <AudioLines size={14} />
                  <span>{m.name}</span>
                  <small>{m.buffer.duration.toFixed(1)}s</small>
                </button>
              ))}
            {media.size === 0 && <p>Drop audio files onto the playlist to add them here.</p>}
            <button className="group" onClick={() => u.open('report')}>
              <FolderOpen size={16} />
              Project info
            </button>
          </>
        )}
      </div>
      <div className="audition">
        <div>
          <button
            className="mini-play"
            aria-label="Preview sound"
            onClick={() => {
              if (live) {
                cancel.current()
                listen(false)
              } else play(pick)
            }}
          >
            {live ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
          </button>
          <b>{media.get(pick)?.name || pick}</b>
          <Icon title="Auto preview" active={auto} click={() => autoPlay(!auto)}>
            <Volume1 size={15} />
          </Icon>
        </div>
        <button
          className={'preview-wave ' + (live ? 'audible' : '')}
          onClick={() => play(pick)}
          title="Preview"
        >
          <Wave id={pick} thin />
        </button>
      </div>
    </aside>
  )
}

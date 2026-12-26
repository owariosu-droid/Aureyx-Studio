import { useState, useEffect } from 'react'
import {
  ChevronDown,
  Search,
  Download,
  Upload,
  Undo2,
  Redo2,
  FileMusic,
  Plus,
  SkipBack,
  Square,
  Play,
  Pause,
  Repeat2,
  Metronome,
  Volume2,
  Save,
  ChartNoAxesGantt,
} from 'lucide-react'
import { type Studio } from './studio'
import { Icon, Knob, Meter, clock } from './ui'
import { blank, demo, clamp } from './model'
export function Mark() {
  return (
    <svg viewBox="0 0 42 42" className="mark" aria-hidden="true">
      <path
        fill="currentColor"
        d="M21 0 36 37 28 32 21 12 14 32 6 37ZM2 12 11 21 9 26ZM40 12 31 21 33 26ZM21 20 25 31 21 41 17 31Z"
      />
    </svg>
  )
}
type Row = [string, () => void, string?]
export function lists(u: Studio): Record<string, Row[]> {
  return {
    File: [
      ['New project', () => u.guard(() => u.load(blank())), '⌘N'],
      ['Open or import…', () => u.open('import'), '⌘O'],
      ['Save project', u.saveProject, '⌘S'],
      ['Save project as…', u.saveAs, '⇧⌘S'],
      ['Export…', () => u.open('export'), '⌘E'],
      ['Load demo', () => u.guard(() => u.load(demo()))],
    ],
    Edit: [
      ['Undo', () => u.history(), '⌘Z'],
      ['Redo', () => u.history(true), '⇧⌘Z'],
      ['Select all clips', () => u.selectGroup(u.song.clips), '⌘A'],
      ['Loop selection', u.loopSelection, '⌘L'],
      ['Mute or unmute clips', u.muteClips, '⌘U'],
      ['Duplicate clips', () => u.copyClip(), '⌘D'],
      ['Split at playhead', u.splitHere, '⌘K'],
      ['Make pattern unique', u.unique],
      ['Delete clip', () => u.remove(), '⌫'],
      ['Add track', () => u.open('track'), '⌘T'],
      ['New pattern', u.createPattern, '⌘P'],
    ],
    View: [
      [u.browser ? 'Hide sounds' : 'Show sounds', () => u.showBrowser(!u.browser), '⌘B'],
      ['Arrangement', () => u.setDock(''), 'F5'],
      ['Channel rack', () => u.openDock('Channel rack'), 'F6'],
      ['Piano roll', () => u.openDock('Piano roll'), 'F7'],
      ['Mixer', () => u.openDock('Mixer'), 'F9'],
      ['Instrument', () => u.openDock('Instrument')],
      ['Clip editor', () => u.openDock('Clip')],
      ['Fit song', () => u.fit(), '⌘0'],
      ['Fit selection', () => u.fit(true), '⌘G'],
      [u.follow ? 'Stop following playhead' : 'Follow playhead', u.toggleFollow],
      ['Fit 16 bars', () => u.setZoom(1)],
    ],
    Options: [
      ['Settings & themes', () => u.open('settings'), 'F10'],
      ['Set loop region…', () => u.open('loop')],
      ['Add marker…', () => addMarker(u)],
      ['Project info', () => u.open('report')],
    ],
    Help: [
      ['Find command…', () => u.open('commands'), '⌘F'],
      ['Keyboard shortcuts', () => u.open('keys'), 'F1'],
      ['Getting started', () => u.open('help')],
      ['About Aureyx', () => u.open('about')],
    ],
    project: [
      [
        'Rename project',
        () =>
          u.ask({
            title: 'Rename project',
            value: u.song.name,
            done: (name) =>
              u.change((s) => {
                s.name = name
              }),
          }),
      ],
      ['Save project', u.saveProject, '⌘S'],
      ['Save project as…', u.saveAs, '⇧⌘S'],
      ['Project info', () => u.open('report')],
    ],
  }
}
import { engine } from './engine'
export function addMarker(u: Studio) {
  const t = Math.max(0, Math.round(engine.now() / u.snap) * u.snap)
  u.ask({
    title: 'Add timeline marker',
    value: 'Marker ' + (u.song.markers.length + 1),
    done: (name) =>
      u.change((s) => {
        s.markers.push({ t, name })
      }),
  })
}
export function Header({ u }: { u: Studio }) {
  const { song } = u
  const menus = lists(u)
  const menu = (name: string) => (
    <div className={'menu-anchor ' + (name === 'project' ? 'titlemenu' : '')} key={name}>
      <button
        className={u.menu === name ? 'open' : ''}
        onClick={(e) => {
          e.stopPropagation()
          u.setMenu(u.menu === name ? '' : name)
        }}
      >
        {name === 'project' ? (
          <>
            <FileMusic size={15} />
            <b>
              {song.name}
              {u.dirty ? ' *' : ''}
            </b>
            <ChevronDown size={13} />
          </>
        ) : (
          name
        )}
      </button>
      {u.menu === name && (
        <div className="menu">
          {menus[name].map(([label, click, key]) => (
            <button key={label} onClick={() => click()}>
              {label}
              <kbd>{key}</kbd>
            </button>
          ))}
        </div>
      )}
    </div>
  )
  return (
    <header className="header">
      <button className="brand" onClick={() => u.open('about')}>
        <Mark />
        <span>
          Aureyx <em>Studio</em>
        </span>
      </button>
      <nav>{['File', 'Edit', 'View', 'Options', 'Help'].map(menu)}</nav>
      {menu('project')}
      <div className="actions">
        <Icon title="Find command (⌘F)" click={() => u.open('commands')}>
          <Search />
        </Icon>
        <Icon title="Undo (⌘Z)" click={() => u.history()} disabled={!u.canUndo}>
          <Undo2 />
        </Icon>
        <Icon title="Redo (⇧⌘Z)" click={() => u.history(true)} disabled={!u.canRedo}>
          <Redo2 />
        </Icon>
        <i className="sep" />
        <Icon title="Save project (⌘S)" click={u.saveProject}>
          <Save />
        </Icon>
        <button className="btn import" onClick={() => u.open('import')}>
          <Upload />
          Import
        </button>
        <button className="btn primary" onClick={() => u.open('export')}>
          <Download />
          Export
        </button>
      </div>
    </header>
  )
}
export function Transport({ u }: { u: Studio }) {
  const { song } = u
  const [bpm, set] = useState(String(song.bpm))
  useEffect(() => set(String(song.bpm)), [song.bpm])
  return (
    <div className="transport">
      <div className="choosemode">
        <div className="switch">
          {['Song', 'Pattern'].map((name, i) => (
            <button
              key={name}
              className={u.mode === !!i ? 'on' : ''}
              onClick={() => {
                u.stop()
                u.setMode(!!i)
                u.seek(0)
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="patpick">
          <ChartNoAxesGantt size={16} />
          <select aria-label="Pattern" value={u.pat.id} onChange={(e) => u.pickPattern(e.target.value)}>
            {song.patterns.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown size={13} />
          <Icon title="Create pattern (⌘P)" click={u.createPattern}>
            <Plus />
          </Icon>
        </div>
      </div>
      <div className="transport-mid">
        <div className="playback">
          <Icon title="Back to start (Home)" click={() => u.seek(0)}>
            <SkipBack size={16} fill="currentColor" />
          </Icon>
          <Icon title={u.playing ? 'Pause (Space)' : 'Play (Space)'} cls="play" click={u.play}>
            {u.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </Icon>
          <Icon cls="stop" title="Stop (Enter)" click={u.stop}>
            <Square size={14} fill="currentColor" />
          </Icon>
          <Icon
            title="Record · Keyboard or microphone"
            cls={'record ' + (u.rec ? 'armed' : '')}
            click={() => {
              if (u.rec) u.record()
              else {
                u.pause()
                u.setMode(false)
                u.open('record')
              }
            }}
          >
            <i />
          </Icon>
          <Icon
            title="Loop (L) · Right-click to set range"
            cls="looper"
            active={u.loop}
            click={() => u.toggleLoop(!u.loop)}
          >
            <Repeat2
              onContextMenu={(e) => {
                e.preventDefault()
                u.open('loop')
              }}
            />
          </Icon>
        </div>
        <div className="readouts">
          <button className="clock" title="Set loop region" onClick={() => u.open('loop')}>
            <b id="clock">{clock(u, u.position)}</b>
            <small>
              BAR <i /> BEAT <i /> TICK
            </small>
          </button>
          <label className="tempo">
            <input
              value={bpm}
              aria-label="Tempo"
              onChange={(e) => set(e.target.value)}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
              onBlur={() => {
                const v = clamp(+bpm || song.bpm, 10, 999)
                u.change((s) => {
                  s.bpm = v
                })
                set(String(v))
              }}
            />
            <small>BPM</small>
          </label>
          <button title="Time signature" onClick={() => u.open('settings')} className="signature">
            {song.num}/{song.den}
          </button>
        </div>
        <Icon title="Metronome (M)" click={() => u.toggleMetro(!u.metro)} active={u.metro}>
          <Metronome />
        </Icon>
      </div>
      <div className="master-control">
        <Volume2 size={17} />
        <Knob
          title="Master volume"
          size={31}
          value={song.master.vol}
          onChange={(vol) => u.editTrack('master', { vol }, 'vol')}
          max={1.35}
          min={0}
          reset={1}
        />
        <div className="master-meter">
          <Meter id="master" horizontal reference={!u.dirty ? song.master.reference : undefined} />
          <div>
            <span>−48</span>
            <span>−24</span>
            <span>−12</span>
            <span>−6</span>
            <span>0</span>
          </div>
        </div>
      </div>
    </div>
  )
}

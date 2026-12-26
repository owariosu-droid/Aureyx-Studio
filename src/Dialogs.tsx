import { useState } from 'react'
import {
  Upload,
  Download,
  FolderInput,
  AudioLines,
  Music2,
  Check,
  FolderOpen,
  SlidersVertical,
} from 'lucide-react'
import { type Studio, themes } from './studio'
import { type RenderOptions } from './io'
import { Dialog } from './ui'
import { palette, endOf, sounds } from './model'
import { preview, media } from './engine'
import { formatSize } from './media'
import { mediaUsage } from './importAudio'
import { Recorder } from './Recorder'
import { QueueDialog, Issues, Commands } from './Workflow'
import { Mark } from './Header'
const keys = [
  ['Find command or track', '⌘F'],
  ['Select multiple clips', 'Shift + click / drag empty lane'],
  ['Select all clips', '⌘A'],
  ['Loop selected clips', '⌘L'],
  ['Mute selected clips', '⌘U'],
  ['Fit project / selection', '⌘0 / ⌘G'],
  ['Nudge clips by grid / bar', '← → / Shift + ← →'],
  ['Play / pause', 'Space'],
  ['Stop and rewind', 'Enter'],
  ['Seek to start / end', 'Home / End'],
  ['Loop / click', 'L / M'],
  ['Record pattern', 'R'],
  ['Play notes', 'A W S E D F T …'],
  ['Octave down / up', 'Z / X'],
  ['Select · Draw · Split · Erase', '1 · 2 · 3 · 4'],
  ['New project', '⌘N'],
  ['Save project as', '⇧⌘S'],
  ['Open / save', '⌘O / ⌘S'],
  ['Export', '⌘E'],
  ['Undo / redo', '⌘Z / ⇧⌘Z'],
  ['Show sounds', '⌘B'],
  ['Add track / pattern', '⌘T / ⌘P'],
  ['Copy · Cut · Paste', '⌘C · ⌘X · ⌘V'],
  ['Duplicate clip', '⌘D'],
  ['Split at playhead', '⌘K'],
  ['Remove clip', 'Delete'],
  ['Arrangement', 'F5'],
  ['Channel rack', 'F6'],
  ['Piano roll', 'F7'],
  ['Mixer', 'F9'],
  ['Settings', 'F10'],
  ['Zoom', '− / +'],
  ['Set loop', 'Shift + drag ruler'],
  ['Volume automation', '5'],
  ['Erase a gain point', 'Right-click'],
  ['Nudge note', 'Arrow keys'],
  ['Transpose octave', 'Shift + ↑ / ↓'],
  ['Duplicate and move', 'Option + drag clip'],
  ['Erase a note', 'Right-click'],
  ['Adjust velocity', 'Shift + drag note'],
]
export function Context({ u }: { u: Studio }) {
  if (!u.popup) return null
  const { kind, x, y } = u.popup
  const options: [string, () => void][] =
    kind === 'clip'
      ? [
          ['Edit clip', () => u.setDock(u.selected?.audio ? 'Clip' : 'Piano roll')],
          [
            'Rename',
            () =>
              u.ask({
                title: 'Rename clip',
                value: u.selected?.name || u.pat.name,
                done: (name) => u.editClip(u.selected!.id, { name }),
              }),
          ],
          ['Loop selection', u.loopSelection],
          ['Duplicate', () => u.copyClip()],
          ['Split at playhead', u.splitHere],
          [u.selected?.muted ? 'Unmute' : 'Mute', u.muteClips],
          u.selected?.audio
            ? ['Reverse audio', () => u.editClip(u.selected!.id, { reverse: !u.selected!.reverse })]
            : ['Make pattern unique', u.unique],
          ['Delete clip', () => u.remove()],
        ]
      : [
          ['Track settings', () => u.open('channel')],
          ['Edit instrument', () => u.setDock('Instrument')],
          ['Load preset or sample', () => u.files({ track: u.tr.id, assign: true })],
          ['Open mixer', () => u.setDock('Mixer')],
          ['Move track up', () => u.reorder(-1)],
          ['Move track down', () => u.reorder(1)],
          ['Clear volume automation', () => u.editTrack(u.tr.id, { envelope: undefined })],
          ['Delete track', u.removeTrack],
        ]
  return (
    <div
      className="menu pop"
      style={{
        left: Math.min(x, innerWidth - 235),
        top: Math.min(y, innerHeight - options.length * 34 - 26),
      }}
    >
      {options.map(([label, action]) => (
        <button key={label} onClick={() => action()}>
          {label}
        </button>
      ))}
    </div>
  )
}
function Export({ u }: { u: Studio }) {
  const [o, change] = useState<RenderOptions>({
    format: 'wav',
    bits: 24,
    rate: 44100,
    normalize: false,
    tail: true,
    loop: false,
  })
  const set = (p: Partial<RenderOptions>) => change({ ...o, ...p })
  const seconds =
    ((o.loop ? u.song.loop[1] - u.song.loop[0] : endOf(u.song)) * 60) / u.song.bpm + (o.tail ? 2 : 0)
  return (
    <Dialog title="Export" u={u}>
      <div className="format">
        {['Stereo WAV', 'WAV stems', 'MIDI'].map((name, i) => {
          const format = ['wav', 'stems', 'midi'][i],
            I = [AudioLines, SlidersVertical, Music2][i]
          return (
            <button
              key={name}
              onClick={() => set({ format })}
              className={o.format === format ? 'selected' : ''}
            >
              <I />
              {name}
            </button>
          )
        })}
      </div>
      {o.format === 'midi' ? (
        <p>
          Exports the arrangement’s audible pattern notes, tempo and time signature. Use WAV for samples,
          audio clips and effects.
        </p>
      ) : (
        <>
          <label className="line">
            Range
            <select value={+o.loop} onChange={(e) => set({ loop: !!+e.target.value })}>
              <option value={0}>Entire song</option>
              <option value={1}>Loop region</option>
            </select>
          </label>
          <label className="line">
            Sample rate
            <select value={o.rate} onChange={(e) => set({ rate: +e.target.value })}>
              {[44100, 48000, 96000].map((r) => (
                <option key={r} value={r}>
                  {r / 1000} kHz
                </option>
              ))}
            </select>
          </label>
          <label className="line">
            Bit depth
            <select value={o.bits} onChange={(e) => set({ bits: +e.target.value })}>
              {[16, 24].map((r) => (
                <option key={r} value={r}>
                  {r}-bit PCM
                </option>
              ))}
            </select>
          </label>
          <label className="line">
            Normalize peaks
            <input
              type="checkbox"
              checked={o.normalize}
              onChange={(e) => set({ normalize: e.target.checked })}
            />
          </label>
          <label className="line">
            Include two-second effects tail
            <input type="checkbox" checked={o.tail} onChange={(e) => set({ tail: e.target.checked })} />
          </label>
          <p>
            {seconds.toFixed(1)} seconds ·{' '}
            {o.format === 'stems'
              ? 'One WAV per audible track in a ZIP. Master effects apply separately.'
              : 'Stereo mix with master processing.'}
          </p>
        </>
      )}
      <button className="btn primary stretch" onClick={() => u.bounce(o)}>
        <Download />
        Export {o.format === 'midi' ? 'MIDI' : o.format === 'wav' ? 'WAV' : 'stems'}
      </button>
    </Dialog>
  )
}
function Settings({ u }: { u: Studio }) {
  return (
    <Dialog title="Studio settings" u={u}>
      <h4>Appearance</h4>
      <div className="theme-picks">
        {themes.map((t, i) => (
          <button key={t} className={t === u.theme ? 'selected' : ''} onClick={() => u.switchTheme(t)}>
            <i style={{ background: ['#bd9cff', '#ec8792', '#79d9c0', '#b5c8ed'][i] }} />
            {t}
            {t === u.theme && <Check size={15} />}
          </button>
        ))}
      </div>
      <label className="line">
        Low-power metering
        <input type="checkbox" checked={u.eco} onChange={(e) => u.ecoMode(e.target.checked)} />
      </label>
      <p>Reduces cursor and meter updates to about 15 frames per second. Audio quality stays the same.</p>
      <label className="line">
        Follow playhead
        <input type="checkbox" checked={u.follow} onChange={u.toggleFollow} />
      </label>
      <h4>Session</h4>
      <label className="line">
        Time signature
        <select
          value={u.song.num + '/' + u.song.den}
          onChange={(e) => {
            const [num, den] = e.target.value.split('/').map(Number)
            u.change((s) => {
              s.num = num
              s.den = den
            })
          }}
        >
          {[
            ...new Set([
              '2/4',
              '3/4',
              '4/4',
              '5/4',
              '6/8',
              '7/8',
              '9/8',
              '12/8',
              u.song.num + '/' + u.song.den,
            ]),
          ].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="line">
        Keyboard root octave
        <select value={u.octave} onChange={(e) => u.setOctave(+e.target.value)}>
          {Array.from({ length: 9 }, (_, i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
      </label>
      <button className="btn primary stretch" onClick={() => u.open('')}>
        Done
      </button>
    </Dialog>
  )
}
function Channel({ u, create }: { u: Studio; create: boolean }) {
  const [name, set] = useState(create ? '' : u.tr.name),
    [sound, choose] = useState(create ? 'Felt Piano' : u.tr.sound),
    [c, hue] = useState(create ? palette[u.song.tracks.length % palette.length] : u.tr.color)
  return (
    <Dialog title={create ? 'Add track' : 'Track settings'} u={u}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const id = create ? u.addTrack(sound, name.trim() || sound).id : u.tr.id
          const reset = !create && sound !== u.tr.sound
          u.editTrack(id, {
            name: name.trim() || sound,
            color: c,
            sound,
            ...(reset ? { sample: undefined, patch: undefined, missing: undefined } : {}),
          })
          u.open('')
        }}
      >
        <label className="line">
          Name
          <input autoFocus placeholder={sound} value={name} onChange={(e) => set(e.target.value)} />
        </label>
        <label className="line">
          Instrument
          <select
            value={sound}
            onChange={(e) => {
              choose(e.target.value)
              preview({ ...u.tr, sample: undefined, patch: undefined, sound: e.target.value })
            }}
          >
            {sounds.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <div className="colors">
          {palette.map((p) => (
            <button
              type="button"
              key={p}
              aria-label={'Color ' + p}
              onClick={() => hue(p)}
              style={{ background: p }}
            >
              {p === c && <Check size={15} />}
            </button>
          ))}
        </div>
        {!create && (
          <button
            type="button"
            className="btn stretch"
            onClick={() => u.files({ track: u.tr.id, assign: true })}
          >
            Load Vital, Serum or audio sample…
          </button>
        )}
        <button className="btn primary stretch" type="submit">
          {create ? 'Add track' : 'Apply'}
        </button>
      </form>
    </Dialog>
  )
}
function Loop({ u }: { u: Studio }) {
  const [a, start] = useState(String(+(1 + u.song.loop[0] / u.bar).toFixed(4))),
    [b, end] = useState(String(+(1 + u.song.loop[1] / u.bar).toFixed(4)))
  return (
    <Dialog title="Loop region" u={u}>
      <p>Set the start and end bar, or Shift-drag across the ruler.</p>
      <label className="line">
        From bar
        <input type="number" min={1} value={a} onChange={(e) => start(e.target.value)} />
      </label>
      <label className="line">
        Until bar
        <input type="number" min={1} value={b} onChange={(e) => end(e.target.value)} />
      </label>
      <button
        className="btn primary stretch"
        disabled={+a < 1 || +b - +a < 0.0625 || +b > 100000}
        onClick={() => {
          u.change((s) => {
            s.loop = [(+a - 1) * u.bar, (+b - 1) * u.bar]
          })
          u.toggleLoop(true)
          u.open('')
        }}
      >
        Enable loop
      </button>
    </Dialog>
  )
}
function ProjectAudio({ u }: { u: Studio }) {
  const used = mediaUsage(u.song)
  let count = 0,
    bytes = 0,
    decoded = 0
  for (const [id, m] of media) {
    if (used.has(id)) {
      count++
      bytes += m.bytes.size
    }
    decoded += m.buffer.length * m.buffer.numberOfChannels * 4
  }
  if (!media.size) return null
  return (
    <div className="audio-stats">
      <div>
        Sources<b>{count}</b>
      </div>
      <div>
        Embedded<b>{formatSize(bytes)}</b>
      </div>
      <div title="Estimated float samples in the media pool including undo history. Excludes effects, reverse cache and application memory.">
        Decoded audio<b>{formatSize(decoded)}</b>
      </div>
    </div>
  )
}
export function Dialogs({ u }: { u: Studio }) {
  const close = () => u.open('')
  if (u.busy)
    return (
      <div className="veil">
        <div className="dialog loading" role="status">
          <div>
            <i />
            <span>{u.busy}</span>
          </div>
          {u.cancellable && (
            <>
              <progress max={1} value={u.progress || undefined} />
              <button className="btn" onClick={u.cancelImport}>
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    )
  if (u.prompt)
    return (
      <Dialog title={u.prompt.title} u={u}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const s = String(new FormData(e.currentTarget).get('name')).trim()
            if (s) u.prompt!.done(s)
            u.ask(null)
          }}
        >
          <input
            name="name"
            autoFocus
            defaultValue={u.prompt.value}
            onFocus={(e) => e.target.select()}
            required
          />
          <button className="btn primary stretch">Apply</button>
        </form>
      </Dialog>
    )
  switch (u.modal) {
    case 'queue':
      return u.queue ? <QueueDialog u={u} /> : null
    case 'commands':
      return <Commands u={u} />
    case 'issues':
      return u.batch ? <Issues u={u} /> : null
    case 'record':
      return <Recorder u={u} />
    case 'settings':
      return <Settings u={u} />
    case 'track':
    case 'channel':
      return <Channel u={u} create={u.modal === 'track'} />
    case 'loop':
      return <Loop u={u} />
    case 'export':
      return <Export u={u} />
    case 'discard':
      return (
        <Dialog title="Replace this project?" u={u}>
          <p>Unsaved changes to {u.song.name} will be lost. Save a copy first if you want to keep them.</p>
          <button
            className="btn stretch"
            onClick={() => {
              close()
              u.saveAndContinue()
            }}
          >
            Save a copy
          </button>
          <button
            className="btn primary stretch"
            onClick={() => {
              close()
              u.confirm.current()
            }}
          >
            Discard changes and continue
          </button>
        </Dialog>
      )
    case 'import':
      return (
        <Dialog title="Import into Aureyx" u={u}>
          <button className="drop" onClick={() => u.files()}>
            <Upload size={29} />
            <b>Drop files or folders here</b>
            <span>Files stay on your device</span>
          </button>
          <h4>Projects</h4>
          <p>
            Open an FL Studio .flp or zipped project, MIDI, or .aureyx file. Include matching audio files to
            relink samples. FL instruments use substitute sounds.
          </p>
          <h4>Audio & presets</h4>
          <p>
            Drop WAV, AIFF, MP3, FLAC, M4A, other audio or a stems ZIP. Stack tracks or arrange clips end to
            end. Vital .vital and Serum .fxp or .SerumPreset files load as approximations on the selected
            track.
          </p>
          <div className="choose-files">
            <button className="btn" onClick={() => u.files({}, true)}>
              <FolderInput /> Audio folder
            </button>
            <button className="btn primary" onClick={() => u.files()}>
              <FolderOpen />
              Choose files
            </button>
          </div>
        </Dialog>
      )
    case 'report':
      return (
        <Dialog title={u.song.report ? 'Import report' : 'Project info'} u={u}>
          <h3>{u.song.name}</h3>
          <p>
            {u.song.tracks.length} tracks · {u.song.patterns.length} patterns · {u.song.clips.length} clips ·{' '}
            {((endOf(u.song) * 60) / u.song.bpm).toFixed(1)} seconds
          </p>
          <ProjectAudio u={u} />
          {u.song.report?.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          {u.song.tracks.some((t) => t.missing) && (
            <>
              <h4>Missing samples</h4>
              <p>Matching file names relink automatically. Missing audio clips are silent.</p>
              <div className="missing">
                {u.song.tracks
                  .filter((t) => t.missing)
                  .map((t) => (
                    <button key={t.id} onClick={() => u.files({ track: t.id, assign: true })}>
                      {t.missing}
                      <FolderInput size={15} />
                    </button>
                  ))}
              </div>
              <button className="btn stretch" onClick={() => u.files({ relink: true })}>
                Relink files by name
              </button>
            </>
          )}
          <button className="btn primary stretch" onClick={close}>
            Continue editing
          </button>
        </Dialog>
      )
    case 'keys':
      return (
        <Dialog title="Keyboard shortcuts" u={u} wide>
          <div className="shortcuts">
            {keys.map(([name, key]) => (
              <div key={key}>
                {name}
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
          <p>Some Mac keyboards require Fn for function keys. Press ⌘F to search every menu.</p>
        </Dialog>
      )
    case 'help':
      return (
        <Dialog title="Getting started" u={u}>
          <h4>Arrange</h4>
          <p>
            Press Space to play. Drag a clip to move it, pull its edges to trim, or double-click to edit.
            Right-click for more actions. Option-drag to duplicate.
          </p>
          <h4>Create</h4>
          <p>
            Add a pattern using the + beside its name. Toggle steps in Channel rack or draw notes in Piano
            roll. Use “To playlist” to place all channels at the playhead. Edits affect all linked clips.
          </p>
          <h4>Mix</h4>
          <p>
            Select a mixer strip to edit effects. Click a slot’s light to bypass it. Drag knobs vertically and
            double-click to reset. Press 5 to draw volume envelopes directly over the arrangement. Right-click
            a point to remove it. The master has a fixed safety compressor.
          </p>
          <h4>Save</h4>
          <p>Save an editable .aureyx project with ⌘S. Use Export to render your song.</p>
          <button className="btn stretch" onClick={() => u.open('keys')}>
            Keyboard shortcuts
          </button>
        </Dialog>
      )
    case 'about':
      return (
        <Dialog title="About" u={u}>
          <div className="about">
            <Mark />
            Aureyx Studio
          </div>
          <p>
            Version 0.2.0 · Noncommercial preview. An independent music workstation. FL Studio, Vital and
            Serum belong to their respective owners. Plug-in binaries are not included or hosted.
          </p>
          <button className="btn stretch" onClick={() => u.open('help')}>
            Getting started
          </button>
        </Dialog>
      )
    case 'error':
      return (
        <Dialog title="Couldn’t finish that action" u={u}>
          <p>{u.error}</p>
          <button className="btn stretch" onClick={close}>
            Close
          </button>
        </Dialog>
      )
    default:
      return null
  }
}

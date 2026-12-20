import { useEffect, useRef, useState } from 'react'
import { produce, setAutoFreeze } from 'immer'
import {
  uid,
  track,
  clip,
  pattern,
  barSize,
  endOf,
  demo,
  blank,
  quant,
  patternSong,
  clamp,
  note,
  bare,
  base,
  guessSound,
  type Note,
  type Track,
  type Song,
  type Pattern,
  type Clip,
} from './model.ts'
import { engine, preview, media, loadSample, type Media } from './engine.ts'
import {
  native,
  safe,
  archive,
  save,
  preferences,
  exportSong,
  readFLP,
  readMidi,
  restore,
  unpack,
  type RenderOptions,
} from './io.ts'
import { readPatch } from './presets.ts'
setAutoFreeze(false)
export type Dock = 'Mixer' | 'Piano roll' | 'Channel rack' | 'Clip' | 'Instrument' | ''
export const audioExt = /\.(wav|mp3|m4a|flac|ogg|aac|aiff?|webm)$/i
export const supported =
  '.flp,.zip,.aureyx,.mid,.midi,.vital,.fxp,.SerumPreset,.wav,.mp3,.m4a,.flac,.ogg,.aac,.aif,.aiff,.webm'
export const themes = ['Obsidian', 'Blood Moon', 'Phantom', 'Silvermist']
type Operation = (s: Song) => void
type Target = { track?: string; start?: number; assign?: boolean }
export function useStudio() {
  const [song, setSong] = useState(demo),
    current = useRef(song)
  const [tid, selectTrack] = useState(song.tracks[0].id),
    [pid, selectPattern] = useState(song.patterns[0].id),
    [cid, selectClip] = useState('')
  const [dock, setDock] = useState<Dock>('Mixer'),
    [dockHeight, resizeDock] = useState(0),
    [browser, showBrowser] = useState(true)
  const [playing, setPlaying] = useState(false),
    [loop, toggleLoop] = useState(true),
    [metro, toggleMetro] = useState(false),
    [mode, setMode] = useState(false),
    [rec, setRec] = useState(false)
  const [tool, setTool] = useState('Select'),
    [snap, setSnap] = useState(0.25),
    [zoom, setZoom] = useState(1),
    [modal, open] = useState(''),
    [theme, setTheme] = useState(themes[0])
  const [menu, setMenu] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(''),
    [dirty, setDirty] = useState(false)
  const [position, setPosition] = useState(0),
    [focusMaster, master] = useState(false),
    [octave, setOctave] = useState(4)
  const [eco, ecoMode] = useState(false),
    [full, setFull] = useState(false)
  const [popup, context] = useState<null | { x: number; y: number; kind: string }>(null)
  const past = useRef<Song[]>([]),
    future = useRef<Song[]>([]),
    last = useRef({ key: '', time: 0 }),
    fileInput = useRef<HTMLInputElement>(null),
    uploadTarget = useRef<Target>({})
  const clipboard = useRef<Clip | null>(null),
    toastTime = useRef(0),
    confirm = useRef<() => void>(() => {}),
    refresh = useRef(true)
  const [prompt, ask] = useState<{ title: string; value: string; done: (v: string) => void } | null>(null)
  const pat = song.patterns.find((p) => p.id === pid) || song.patterns[0],
    tr = song.tracks.find((t) => t.id === tid) || song.tracks[0]
  const selected = song.clips.find((c) => c.id === cid),
    mix = focusMaster ? song.master : tr,
    bar = barSize(song)
  function toast(msg: string) {
    setNotice(msg)
    clearTimeout(toastTime.current)
    toastTime.current = window.setTimeout(() => setNotice(''), 3300)
  }
  function change(op: Operation, key = '', light = false) {
    const old = current.current
    const next = produce(old, (s) => {
      op(s)
    })
    if (old === next) return
    if (!key || last.current.key !== key || Date.now() - last.current.time > 480) {
      past.current.push(old)
      if (past.current.length > 60) past.current.shift()
    }
    last.current = { key, time: Date.now() }
    future.current = []
    refresh.current = !light
    current.current = next
    setSong(next)
    setDirty(true)
  }
  function history(redo = false) {
    const old = (redo ? future : past).current.pop()
    if (!old) return
    ;(redo ? past : future).current.push(current.current)
    current.current = old
    refresh.current = true
    last.current.key = ''
    setSong(old)
    setDirty(true)
  }
  function editTrack(id: string, data: Partial<Track>, key = '') {
    const light = Object.keys(data).every((k) =>
      [
        'vol',
        'pan',
        'mute',
        'solo',
        'low',
        'mid',
        'high',
        'eq',
        'cut',
        'threshold',
        'ratio',
        'color',
        'name',
        'midQ',
        'midHz',
      ].includes(k),
    )
    change(
      (s) => {
        Object.assign(id === 'master' ? s.master : s.tracks.find((t) => t.id === id)!, data)
      },
      key && id + key,
      light,
    )
  }
  function editClip(id: string, data: Partial<Clip>, key = '') {
    change(
      (s) => {
        Object.assign(
          s.clips.find((c) => c.id === id)!,
          data,
        )
      },
      key && id + key,
    )
  }
  function parts(fn: (p: Pattern, list: Note[]) => void, key = '') {
    change((s) => {
      const p = s.patterns.find((p) => p.id === pat.id)!
      fn(p, (p.parts[tr.id] ??= []))
    }, key)
  }
  const playback = () => (mode ? patternSong(current.current, pat) : current.current)
  function seek(p: number) {
    engine.position = Math.max(0, p)
    setPosition(engine.position)
    if (engine.running) engine.start(playback(), engine.position)
  }
  function pause() {
    engine.stop()
    setPlaying(false)
    setRec(false)
    setPosition(engine.position)
  }
  function stop() {
    pause()
    seek(!mode && loop ? song.loop[0] : 0)
  }
  function play() {
    if (engine.running) pause()
    else {
      engine.loop = loop
      engine.start(playback(), engine.position)
      setPlaying(true)
    }
  }
  function record() {
    if (rec) {
      pause()
      return
    }
    engine.stop()
    setMode(true)
    setRec(true)
    engine.position = 0
    setPosition(0)
    engine.loop = true
    toggleLoop(true)
    engine.start(patternSong(song, pat), 0)
    setPlaying(true)
    setDock('Piano roll')
    toast('Recording ' + tr.name + ' · Play A W S E D F T G Y H U J K')
  }
  function focus(id: string) {
    master(id === 'master')
    if (id !== 'master') {
      selectTrack(id)
      if (selected?.track !== id) selectClip('')
    }
  }
  function choose(c: Clip) {
    focus(c.track)
    selectClip(c.id)
    if (c.pattern) selectPattern(c.pattern)
  }
  function openDock(v: Dock) {
    setFull(false)
    setDock(v === dock ? '' : v)
  }
  function pickPattern(id: string) {
    selectPattern(id)
    selectClip('')
    const p = song.patterns.find((p) => p.id === id)
    if (p && !p.parts[tr.id] && Object.keys(p.parts).length) focus(Object.keys(p.parts)[0])
  }
  function createPattern() {
    const p = pattern('Pattern ' + (song.patterns.length + 1), bar)
    change((s) => {
      s.patterns.push(p)
    })
    selectPattern(p.id)
    selectClip('')
    setDock('Channel rack')
    setMode(true)
    seek(0)
  }
  function place(t: number, id = tr.id, all = false) {
    const ids = all && Object.keys(pat.parts).length ? Object.keys(pat.parts) : [id]
    const list = ids.map((id) => clip(id, t, pat.len, pat.id))
    change((s) => {
      s.clips.push(...list)
      s.loop[1] = Math.max(s.loop[1], t + pat.len)
    })
    choose(list[0])
    setMode(false)
  }
  function addTrack(sound = 'Felt Piano', name = sound) {
    const a = track(song.tracks.length, name, sound)
    change((s) => {
      s.tracks.push(a)
    })
    focus(a.id)
    setTimeout(() => document.getElementById('lane-' + a.id)?.scrollIntoView({ block: 'nearest' }), 50)
    return a
  }
  function reorder(delta: number) {
    change((s) => {
      const i = s.tracks.findIndex((t) => t.id === tr.id)
      const to = clamp(i + delta, 0, s.tracks.length - 1)
      s.tracks.splice(to, 0, ...s.tracks.splice(i, 1))
    })
  }
  function moveTo(id: string, target: string) {
    let next = ''
    change((s) => {
      const c = s.clips.find((v) => v.id === id)
      if (!c || c.track === target) return
      if (c.pattern) {
        const p = s.patterns.find((p) => p.id === c.pattern)!
        const dest = pattern(p.name + ' copy', p.len)
        dest.parts[target] = (p.parts[c.track] || []).map((n) => ({ ...n, id: uid() }))
        s.patterns.push(dest)
        c.pattern = dest.id
        next = dest.id
      }
      c.track = target
    }, id + 'move')
    focus(target)
    selectClip(id)
    if (next) selectPattern(next)
  }
  function removeTrack() {
    if (song.tracks.length === 1) {
      toast('Keep at least one track in the project.')
      return
    }
    change((s) => {
      s.tracks = s.tracks.filter((t) => t.id !== tr.id)
      s.clips = s.clips.filter((c) => c.track !== tr.id)
      for (const p of s.patterns) delete p.parts[tr.id]
    })
    focus(song.tracks.find((t) => t.id !== tr.id)!.id)
  }
  function remove(id = cid) {
    if (!id) return
    change((s) => {
      s.clips = s.clips.filter((c) => c.id !== id)
    })
    selectClip('')
  }
  function copyClip(c = selected, start?: number) {
    if (!c) return
    const add = { ...c, id: uid(), start: start ?? c.start + c.len }
    change((s) => {
      s.clips.push(add)
      s.loop[1] = Math.max(s.loop[1], add.start + add.len)
    })
    choose(add)
  }
  function unique() {
    if (!selected?.pattern) return
    const p = { ...pat, id: uid(), name: pat.name + ' copy' }
    change((s) => {
      s.patterns.push(p)
      s.clips.find((c) => c.id === cid)!.pattern = p.id
    })
    selectPattern(p.id)
  }
  function split(c: Clip, t: number) {
    if (t <= c.start || t >= c.start + c.len) {
      toast('Place the playhead inside the clip.')
      return
    }
    const right = { ...c, id: uid(), start: t, len: c.start + c.len - t, offset: c.offset + t - c.start }
    change((s) => {
      s.clips.find((i) => i.id === c.id)!.len = t - c.start
      s.clips.push(right)
    })
    choose(right)
  }
  function setSound(id: string, sound: string) {
    editTrack(id, { sound, patch: undefined, sample: undefined, missing: undefined })
    toast('Loaded ' + sound)
  }
  function guard(done: () => void) {
    if (dirty) {
      confirm.current = done
      open('discard')
    } else done()
  }
  function load(s: Song, loaded = new Map<string, Media>()) {
    pause()
    setMode(false)
    seek(0)
    master(false)
    past.current = []
    future.current = []
    clipboard.current = null
    media.clear()
    loaded.forEach((v, k) => media.set(k, v))
    current.current = s
    setSong(s)
    setDirty(false)
    selectPattern(s.patterns[0].id)
    selectTrack(s.tracks.find((t) => s.patterns[0].parts[t.id])?.id || s.tracks[0].id)
    selectClip('')
    setZoom(1)
    setFull(false)
    setDock(s.clips.length ? 'Mixer' : 'Channel rack')
    open(s.report ? 'report' : '')
    document.getElementById('sequence')?.scrollTo(0, 0)
  }
  function files(target: Target = {}) {
    uploadTarget.current = target
    fileInput.current?.click()
  }
  async function work(message: string, fn: () => Promise<unknown>) {
    setBusy(message)
    try {
      await fn()
    } catch (e) {
      const msg = (e as Error).message || String(e)
      ask(null)
      setError(msg)
      open('error')
    } finally {
      setBusy('')
    }
  }
  const [error, setError] = useState('')
  function importFiles(list: File[], target: Target = {}) {
    if (!list.length) return
    if (list.filter((f) => /\.(vital|fxp|serumpreset)$/i.test(f.name)).length > 1) {
      setError('Load one synth preset at a time on the chosen instrument.')
      open('error')
      return
    }
    const project = list.find((f) => /\.(flp|zip|aureyx|mid|midi)$/i.test(f.name))
    const action = () =>
      work('Reading files…', async () => {
        const audio = list.filter((f) => audioExt.test(f.name))
        if (project) {
          const buffer = await project.arrayBuffer()
          if (/\.aureyx$/i.test(project.name)) {
            const { s, loaded } = await restore(new Uint8Array(buffer))
            load(s, loaded)
            open('')
            return
          }
          let s: Song
          if (/\.zip$/i.test(project.name)) {
            const entries = unpack(new Uint8Array(buffer))
            const pair = Object.entries(entries).find(([name]) => /\.flp$/i.test(name))
            if (!pair) throw Error('No FL Studio project in the ZIP.')
            s = await readFLP(pair[1].slice().buffer, base(pair[0]))
            for (const [n, b] of Object.entries(entries))
              if (audioExt.test(n)) audio.push(new File([b as BlobPart], base(n)))
          } else
            s = /\.flp$/i.test(project.name)
              ? await readFLP(buffer, project.name)
              : readMidi(new Uint8Array(buffer), project.name)
          const loaded = new Map<string, Media>()
          for (const f of audio) {
            const matches = s.tracks.filter((t) => t.missing?.toLowerCase() === f.name.toLowerCase())
            if (!matches.length) continue
            try {
              const id = uid()
              loaded.set(id, await loadSample(f.name, f))
              for (const t of matches) {
                t.sample = id
                t.missing = undefined
                for (const c of s.clips) if (c.track === t.id && c.audio?.startsWith('missing:')) c.audio = id
              }
            } catch {
              s.report?.push('Could not decode ' + f.name)
            }
          }
          load(s, loaded)
          return
        }
        let count = 0
        for (const f of list.filter((f) => /\.(vital|fxp|serumpreset)$/i.test(f.name))) {
          const patch = readPatch(f.name, new Uint8Array(await f.arrayBuffer()))
          const id = target.track || tr.id
          editTrack(id, { patch, sample: undefined, missing: undefined })
          focus(id)
          setDock('Instrument')
          open('')
          toast(patch.source + ' · Translated oscillator and envelope settings')
          count++
        }
        for (const [i, f] of audio.entries()) {
          const m = await loadSample(f.name, f),
            id = uid()
          media.set(id, m)
          const match = current.current.tracks.filter(
            (t) => t.missing?.toLowerCase() === f.name.toLowerCase(),
          )
          const dest = target.track && i === 0 ? target.track : undefined
          if (match.length || target.assign) {
            const ids = target.assign ? [dest || tr.id] : match.map((t) => t.id)
            change((s) => {
              for (const t of s.tracks)
                if (ids.includes(t.id)) {
                  Object.assign(t, { sample: id, patch: undefined, missing: undefined })
                  for (const c of s.clips)
                    if (c.track === t.id && c.audio?.startsWith('missing:')) c.audio = id
                }
            })
            toast('Linked ' + f.name)
          } else {
            const t = dest
              ? undefined
              : track(current.current.tracks.length, bare(f.name), guessSound(f.name))
            const c = {
              ...clip(dest || t!.id, target.start ?? engine.now(), (m.buffer.duration * song.bpm) / 60),
              name: bare(f.name),
              audio: id,
            }
            change((s) => {
              if (t) s.tracks.push(t)
              s.clips.push(c)
              s.loop[1] = Math.max(s.loop[1], c.start + c.len)
            })
            choose(c)
            setMode(false)
            setDock('Clip')
            setTimeout(
              () => document.getElementById('lane-' + c.track)?.scrollIntoView({ block: 'nearest' }),
              50,
            )
          }
          count++
        }
        if (!count)
          throw Error(
            'Choose an FLP, FL Studio ZIP, MIDI, Aureyx project, synth preset or supported audio file.',
          )
        open('')
      })
    if (project) guard(action)
    else void action()
  }
  function saveProject() {
    void work('Saving project…', async () => {
      if (await save(await archive(song), safe(song.name) + '.aureyx')) {
        setDirty(false)
        toast('Project saved')
      }
    })
  }
  function bounce(o: RenderOptions) {
    pause()
    void work('Preparing export…', async () => {
      if (await exportSong(song, o, setBusy)) {
        open('')
        toast('Export finished')
      }
    })
  }
  function switchTheme(t: string) {
    setTheme(t)
    void preferences('theme', t)
  }
  useEffect(() => {
    void preferences('eco').then((v) => {
      if (v === 'on') ecoMode(true)
    })
    void preferences('theme').then((v) => {
      if (v && themes.includes(v)) setTheme(v)
    })
    engine.finish = () => {
      setRec(false)
      setPlaying(false)
      setPosition(0)
    }
    return () => engine.stop()
  }, [])
  useEffect(() => {
    engine.loop = loop
    engine.click = metro
    if (engine.running) {
      if (!refresh.current) {
        engine.mix(song)
        refresh.current = true
      } else engine.start(playback(), engine.now())
    }
  }, [song, loop, mode, mode ? pid : ''])
  useEffect(() => {
    engine.click = metro
  }, [metro])
  useEffect(() => {
    if (native) void native.postMessage('dirty:' + (dirty ? 'yes' : 'no'))
  }, [dirty])
  useEffect(() => {
    window.macAction = (tag) => {
      if (busy) return
      if (tag >= 6 && tag <= 10 && document.activeElement?.matches('input,textarea')) {
        document.execCommand(['undo', 'redo', 'cut', 'copy', 'paste'][tag - 6])
        return
      }
      if (modal || prompt) return
      const actions = [
        () => open('about'),
        () => open('settings'),
        () => guard(() => load(blank())),
        () => open('import'),
        saveProject,
        () => open('export'),
        () => history(),
        () => history(true),
        ...['x', 'c', 'v'].map(
          (key) => () => window.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey: true })),
        ),
        () => setDock(''),
        () => setDock('Channel rack'),
        () => setDock('Piano roll'),
        () => setDock('Mixer'),
        () => open('keys'),
      ]
      actions[tag]?.()
    }
    const close = () => {
      setMenu('')
      context(null)
    }
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase(),
        mod = e.metaKey || e.ctrlKey
      if (k === 'escape') {
        close()
        open('')
        ask(null)
        setFull(false)
        return
      }
      if (busy || modal || prompt) return
      const target = e.target as HTMLElement
      const field = target.tagName?.toLowerCase()
      if (
        field === 'textarea' ||
        (field === 'input' && !(target as HTMLInputElement).matches('[type=range],[type=checkbox]'))
      )
        return
      if (field === 'select' && ['arrowup', 'arrowdown', 'enter'].includes(k)) return
      const map: Record<string, () => void> = {
        ' ': play,
        home: () => seek(0),
        end: () => seek(endOf(song)),
        enter: stop,
        '?': () => open('keys'),
        f1: () => open('keys'),
        f5: () => setDock(''),
        f6: () => openDock('Channel rack'),
        f7: () => openDock('Piano roll'),
        f9: () => openDock('Mixer'),
        f10: () => open('settings'),
        'cmd+s': saveProject,
        'cmd+o': () => files(),
        'cmd+n': () => guard(() => load(blank())),
        'cmd+r': () => open('export'),
        'cmd+e': () => open('export'),
        'cmd+z': () => history(e.shiftKey),
        'cmd+y': () => history(true),
        'cmd+d': () => copyClip(),
        'cmd+c': () => {
          if (selected) {
            clipboard.current = selected
            toast('Clip copied')
          }
        },
        'cmd+x': () => {
          if (selected) {
            clipboard.current = selected
            remove()
          }
        },
        'cmd+v': () => {
          if (clipboard.current) copyClip(clipboard.current, quant(engine.now(), snap))
        },
        'cmd+b': () => showBrowser(!browser),
        'cmd+t': () => addTrack(),
        'cmd+k': () => splitHere(),
        'cmd+p': createPattern,
        delete: () => remove(),
        backspace: () => remove(),
        l: () => toggleLoop(!loop),
        m: () => toggleMetro(!metro),
        r: record,
        '1': () => setTool('Select'),
        '2': () => setTool('Draw'),
        '3': () => setTool('Split'),
        '4': () => setTool('Erase'),
        '5': () => setTool('Volume'),
        z: () => setOctave(clamp(octave - 1, 0, 8)),
        x: () => setOctave(clamp(octave + 1, 0, 8)),
        '-': () => setZoom(clamp(zoom / 1.25, 0.25, 12)),
        '=': () => setZoom(clamp(zoom * 1.25, 0.25, 12)),
        '+': () => setZoom(clamp(zoom * 1.25, 0.25, 12)),
      }
      const action = map[(mod ? 'cmd+' : '') + k]
      if (action) {
        e.preventDefault()
        if (!e.repeat) action()
        return
      }
      const idx = 'awsedftgyhujko;'.indexOf(k)
      if (!mod && !e.repeat && idx >= 0 && k.length === 1) {
        const n = clamp((octave + 1) * 12 + idx, 0, 127)
        preview(tr, n, 0.38)
        if (rec) {
          const t = Math.max(0, quant(engine.now(), snap) % pat.len)
          parts((p, list) => {
            list.push(note(t, n, Math.min(0.5, p.len - t)))
          })
        }
      }
    }
    window.addEventListener('keydown', key)
    window.addEventListener('click', close)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('click', close)
    }
  })
  const splitHere = () => {
    if (selected) split(selected, quant(engine.now(), snap))
  }
  return {
    song,
    tr,
    pat,
    bar,
    mix,
    selected,
    mode,
    setMode,
    loop,
    toggleLoop,
    metro,
    toggleMetro,
    playing,
    position,
    seek,
    play,
    stop,
    pause,
    rec,
    record,
    octave,
    setOctave,
    tool,
    setTool,
    snap,
    setSnap,
    zoom,
    setZoom,
    dock,
    setDock,
    openDock,
    dockHeight,
    resizeDock,
    browser,
    showBrowser,
    modal,
    open,
    menu,
    setMenu,
    notice,
    toast,
    busy,
    dirty,
    theme,
    switchTheme,
    full,
    setFull,
    eco,
    ecoMode: (on: boolean) => {
      ecoMode(on)
      void preferences('eco', on ? 'on' : 'off')
    },
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    history,
    change,
    editTrack,
    editClip,
    parts,
    place,
    createPattern,
    pickPattern,
    focus,
    choose,
    selectClip,
    addTrack,
    removeTrack,
    reorder,
    moveTo,
    remove,
    copyClip,
    unique,
    split,
    splitHere,
    setSound,
    load,
    guard,
    confirm,
    ask,
    prompt,
    popup,
    context,
    files,
    fileInput,
    importFiles,
    uploadTarget,
    saveProject,
    bounce,
    error,
  }
}
export type Studio = ReturnType<typeof useStudio>

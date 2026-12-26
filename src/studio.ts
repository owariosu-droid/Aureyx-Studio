import { useEffect, useRef, useState, useMemo } from 'react'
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
  base,
  type Note,
  type Track,
  type Song,
  type Pattern,
  type Clip,
} from './model.ts'
import { engine, preview, media, type Media } from './engine.ts'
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
import { audioExt, isAudio, checkAbort, droppedFiles } from './media'
import {
  type Queue,
  type BatchResult,
  type Placement,
  type Target,
  prepareAudio,
  placeAudio,
  mediaUsage,
} from './importAudio'
export const supported =
  '.flp,.zip,.aureyx,.mid,.midi,.vital,.fxp,.SerumPreset,.wav,.wave,.bwf,.mp3,.m4a,.flac,.ogg,.oga,.opus,.aac,.aif,.aiff,.aifc,.caf,.webm,.mp4,audio/*'
export const themes = ['Obsidian', 'Blood Moon', 'Phantom', 'Silvermist']
type Operation = (s: Song) => void

export function useStudio() {
  const [song, setSong] = useState(demo),
    current = useRef(song),
    saved = useRef(song)
  const [tid, selectTrack] = useState(song.tracks[0].id),
    [pid, selectPattern] = useState(song.patterns[0].id),
    [ids, setIDs] = useState<string[]>([]),
    [follow, setFollow] = useState(true)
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
  const [eco, ecoMode] = useState(
      () => navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4,
    ),
    [full, setFull] = useState(false)
  const [popup, context] = useState<null | { x: number; y: number; kind: string }>(null)
  const past = useRef<Song[]>([]),
    future = useRef<Song[]>([]),
    last = useRef({ key: '', time: 0 }),
    fileInput = useRef<HTMLInputElement>(null),
    uploadTarget = useRef<Target>({})
  const clipboard = useRef<Clip[]>([]),
    toastTime = useRef(0),
    confirm = useRef<() => void>(() => {}),
    refresh = useRef(true)
  const [prompt, ask] = useState<{ title: string; value: string; done: (v: string) => void } | null>(null)
  const pat = song.patterns.find((p) => p.id === pid) || song.patterns[0],
    tr = song.tracks.find((t) => t.id === tid) || song.tracks[0]
  const index = useMemo(() => new Map(song.clips.map((c) => [c.id, c])), [song.clips])
  const group = useMemo(() => ids.map((id) => index.get(id)).filter((c): c is Clip => !!c), [index, ids])
  const selectedIDs = useMemo(() => new Set(group.map((c) => c.id)), [group])
  const selected = group[0],
    cid = selected?.id,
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
    if (old === saved.current || !key || last.current.key !== key || Date.now() - last.current.time > 480) {
      past.current.push(old)
      if (past.current.length > 60) past.current.shift()
    }
    last.current = { key, time: Date.now() }
    future.current = []
    refresh.current = !light
    current.current = next
    setSong(next)
    setDirty(next !== saved.current)
  }
  function history(redo = false) {
    const old = (redo ? future : past).current.pop()
    if (!old) return
    ;(redo ? past : future).current.push(current.current)
    current.current = old
    refresh.current = true
    last.current.key = ''
    setSong(old)
    setDirty(old !== saved.current)
  }
  function editTrack(id: string, data: Partial<Track>, key = '') {
    const mix = id === 'master' ? song.master : song.tracks.find((t) => t.id === id)!
    const light = Object.keys(data).every(
      (k) =>
        ((k === 'drive' || k === 'verb' || k === 'delay') && !!mix[k] === !!data[k]) ||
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
        const v = s.clips.find((c) => c.id === id)
        if (!v) return
        Object.assign(v, data)
        if (data.len != null || data.start != null) s.loop[1] = Math.max(s.loop[1], v.start + v.len)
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
    revealTrack(a.id)
    return a
  }
  function reorder(delta: number) {
    change((s) => {
      const i = s.tracks.findIndex((t) => t.id === tr.id)
      const to = clamp(i + delta, 0, s.tracks.length - 1)
      s.tracks.splice(to, 0, ...s.tracks.splice(i, 1))
    })
  }
  function moveTo(original: Clip, target: string, delta: number, copy = false) {
    const destClip = {
      ...original,
      start: Math.max(0, original.start + delta),
      id: copy ? uid() : original.id,
      track: target,
    }
    change((s) => {
      if (original.pattern && original.track !== target) {
        const p = s.patterns.find((p) => p.id === original.pattern)!
        const dest = pattern(p.name + ' copy', p.len)
        dest.parts[target] = (p.parts[original.track] || []).map((n) => ({ ...n, id: uid() }))
        s.patterns.push(dest)
        destClip.pattern = dest.id
      }
      if (copy) s.clips.push(destClip)
      else s.clips[s.clips.findIndex((c) => c.id === original.id)] = destClip
      s.loop[1] = Math.max(s.loop[1], destClip.start + destClip.len)
    })
    choose(destClip)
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
  function selectClip(id: string) {
    setIDs(id ? [id] : [])
  }
  function selectGroup(list: Clip[]) {
    if (list.length) {
      focus(list[0].track)
      if (list[0].pattern) selectPattern(list[0].pattern)
    }
    setIDs(list.map((c) => c.id))
  }
  function toggleClip(c: Clip) {
    selectGroup(selectedIDs.has(c.id) ? group.filter((v) => v.id !== c.id) : [c, ...group])
  }
  function remove(id?: string) {
    if (!group.length && !id) return
    change((s) => {
      s.clips = s.clips.filter((c) => (id ? c.id !== id : !selectedIDs.has(c.id)))
    })
    selectClip('')
  }
  function bounds(list = group) {
    let a = Infinity,
      b = 0
    for (const c of list) {
      a = Math.min(a, c.start)
      b = Math.max(b, c.start + c.len)
    }
    return [a, b]
  }
  function revealBeat(beat: number, force = false) {
    const el = document.getElementById('sequence')
    const head = document.getElementById('arrhead')
    if (!el || !head) return
    const x = beat * Number(head.dataset.head)
    const w = el.clientWidth - Number(head.dataset.header)
    if (force || x < el.scrollLeft || x > el.scrollLeft + w - 10) el.scrollLeft = Math.max(0, x - 12)
  }
  function fit(selection = false) {
    const [a, b] = selection && group.length ? bounds() : [0, endOf(song)]
    setZoom(clamp((bar * 16) / (b - a), 0.01, 12))
    requestAnimationFrame(() => revealBeat(a, true))
  }
  function insertCopies(list: Clip[], shift: number) {
    const tracks = new Set(song.tracks.map((t) => t.id))
    if (list.some((c) => !tracks.has(c.track))) {
      toast('The source track was removed. Undo to restore it.')
      return
    }
    const copies = list.map((c) => ({ ...c, id: uid(), start: Math.max(0, c.start + shift) }))
    change((s) => {
      for (const c of copies) {
        s.clips.push(c)
        s.loop[1] = Math.max(s.loop[1], c.start + c.len)
      }
    })
    selectGroup(copies)
    revealBeat(copies[0].start)
  }
  function copyClip() {
    if (group.length) {
      const [a, b] = bounds()
      insertCopies(group, b - a)
    } else toast('Select one or more clips first')
  }
  function shiftGroup(delta: number, duplicate = false) {
    if (!group.length) return
    const shift = Math.max(-bounds()[0], delta)
    if (duplicate) {
      insertCopies(group, shift)
      return
    }
    if (!shift) return
    change((s) => {
      for (const c of s.clips)
        if (selectedIDs.has(c.id)) {
          c.start = Math.max(0, c.start + shift)
          s.loop[1] = Math.max(s.loop[1], c.start + c.len)
        }
    })
  }
  function muteClips() {
    if (!selected) return
    change((s) => {
      for (const c of s.clips) if (selectedIDs.has(c.id)) c.muted = !selected.muted
    })
  }
  function loopSelection() {
    if (!group.length) return toast('Select clips to loop')
    const [a, b] = bounds()
    change((s) => {
      s.loop = [a, b]
    })
    setMode(false)
    toggleLoop(true)
    seek(a)
  }
  function splitHere() {
    const time = quant(engine.now(), snap)
    const cuts = group.filter((c) => time > c.start && time < c.start + c.len)
    if (!cuts.length) return toast('Place the playhead inside a selected clip')
    const byId = new Set(cuts.map((c) => c.id))
    const right = cuts.map((c) => ({
      ...c,
      id: uid(),
      offset: c.offset + time - c.start,
      len: c.start + c.len - time,
      start: time,
    }))
    change((s) => {
      for (const c of s.clips) if (byId.has(c.id)) c.len = time - c.start
      for (const c of right) s.clips.push(c)
    })
    selectGroup(right)
  }
  function toggleFollow() {
    setFollow(!follow)
    void preferences('follow', follow ? 'off' : 'on')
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
    clipboard.current = []
    media.clear()
    loaded.forEach((v, k) => media.set(k, v))
    current.current = s
    saved.current = s
    hasSaved.current = false
    void native?.postMessage('forget-project')
    last.current.key = ''
    setSong(s)
    setDirty(false)
    selectPattern(s.patterns[0].id)
    selectTrack(s.tracks.find((t) => s.patterns[0].parts[t.id])?.id || s.tracks[0].id)
    selectClip('')
    setZoom(1)
    setFull(false)
    setDock(s.clips.length ? 'Mixer' : 'Channel rack')
    setBatch(null)
    setQueue(null)
    open(s.report ? 'report' : '')
    document.getElementById('sequence')?.scrollTo(0, 0)
  }
  useEffect(() => {
    if (!media.size) return
    // Dispose a decoded source only after the last edit or clipboard reference has gone.
    const live = mediaUsage(song)
    for (const c of clipboard.current) if (c.audio) live.add(c.audio)
    if ([...media.keys()].every((id) => live.has(id))) return
    const handle = setTimeout(() => {
      const seen = new Set<unknown>()
      for (const state of [current.current, ...past.current, ...future.current]) {
        if (!seen.has(state.clips)) {
          seen.add(state.clips)
          for (const c of state.clips) if (c.audio) live.add(c.audio)
        }
        if (!seen.has(state.tracks)) {
          seen.add(state.tracks)
          for (const t of state.tracks) if (t.sample) live.add(t.sample)
        }
      }
      for (const id of media.keys()) if (!live.has(id)) media.delete(id)
    }, 1800)
    return () => clearTimeout(handle)
  }, [song.clips, song.tracks])
  const [queue, setQueue] = useState<Queue | null>(null)
  useEffect(() => {
    if (modal !== 'queue') setQueue(null)
  }, [modal])
  function files(target: Target = {}, folder = false) {
    if (fileInput.current) {
      fileInput.current.webkitdirectory = folder
      fileInput.current.accept = folder ? '' : supported
    }
    uploadTarget.current = target
    fileInput.current?.click()
  }
  const hasSaved = useRef(false)
  const [batch, setBatch] = useState<BatchResult | null>(null)
  const [progress, setProgress] = useState(0)
  const operation = useRef<AbortController | null>(null)
  const [cancellable, allowCancel] = useState(false)
  const [error, setError] = useState('')
  function problem(msg: string) {
    ask(null)
    setError(msg)
    open('error')
  }
  async function work(message: string, fn: (signal: AbortSignal) => Promise<unknown>, canCancel = false) {
    if (operation.current) return
    const control = (operation.current = new AbortController())
    setProgress(0)
    allowCancel(canCancel)
    setBusy(message)
    try {
      await fn(control.signal)
    } catch (e) {
      if (control.signal.aborted) {
        open('')
        toast('Import cancelled · No changes made')
      } else problem((e as Error).message || String(e))
    } finally {
      operation.current = null
      setBusy('')
      allowCancel(false)
    }
  }
  function cancelImport() {
    operation.current?.abort()
    setBusy('Cancelling import…')
  }
  function revealTrack(id: string) {
    requestAnimationFrame(() => {
      const el = document.getElementById('sequence')
      const index = current.current.tracks.findIndex((t) => t.id === id)
      if (!el || index < 0) return
      const h = el.querySelector('.lane')?.clientHeight || 40
      const top = index * h
      if (top < el.scrollTop || top + h > el.scrollTop + el.clientHeight - 42)
        el.scrollTop = Math.max(0, top - (el.clientHeight - 42 - h) / 2)
      requestAnimationFrame(() =>
        document.getElementById('lane-' + id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
      )
    })
  }
  function showClips(clips: Clip[]) {
    if (!clips.length) return
    choose(clips[0])
    if (clips.length > 1) selectGroup(clips)
    setMode(false)
    setFull(false)
    setDock(clips.length > 1 ? 'Mixer' : 'Clip')
    revealTrack(clips[0].track)
    requestAnimationFrame(() => revealBeat(clips[0].start))
  }
  function reuseAudio(id: string, target: Target = {}) {
    const m = media.get(id)
    if (!m) return
    let placed: Clip[] = []
    change((s) => {
      placed = placeAudio(
        s,
        [{ m, id, name: m.name, matches: [] }],
        { start: Math.max(0, engine.now()), ...target },
        'stack',
      ).clips
    })
    showClips(placed)
  }
  function processQueue(q: Queue, placement: Placement = 'stack') {
    setQueue(null)
    void work(
      'Reading audio…',
      async (signal) => {
        const { items, issues, reused } = await prepareAudio(current.current, q, signal, (i, name) => {
          setBusy(i + 1 + ' / ' + q.files.length + ' · ' + name)
          setProgress((i + 0.5) / q.files.length)
        })
        checkAbort(signal)
        let clips: Clip[] = [],
          linked = 0
        if (items.length) {
          change((s) => {
            ;({ clips, linked } = placeAudio(s, items, q.target, placement))
          })
          for (const item of items) media.set(item.id, item.m)
          showClips(clips)
        }
        const info =
          [
            clips.length ? clips.length + ' audio clip' + (clips.length === 1 ? '' : 's') + ' added' : '',
            linked ? linked + ' linked' : '',
            reused ? reused + ' reused' : '',
          ]
            .filter(Boolean)
            .join(' · ') || 'No files imported'
        if (issues.length) {
          setBatch({ info, issues })
          open('issues')
        } else {
          open('')
          toast(info)
        }
      },
      true,
    )
  }
  function dropFiles(transfer: DataTransfer, target: Target = {}) {
    if (busy || operation.current || (modal && !['report', 'import', 'issues'].includes(modal))) return
    const at = { ...target, start: target.start ?? Math.max(0, engine.now()) }
    if (!Array.from(transfer.items || []).some((t) => t.webkitGetAsEntry?.()?.isDirectory)) {
      importFiles(Array.from(transfer.files), at)
      return
    }
    let found: File[] = []
    void work(
      'Scanning folders…',
      async (signal) => {
        const result = await droppedFiles(transfer, signal)
        checkAbort(signal)
        found = result.filter(isAudio)
        if (!found.length) throw Error('No supported audio files in this folder.')
      },
      true,
    ).then(() => {
      if (found.length && !operation.current) importFiles(found, at)
    })
  }
  function importFiles(list: File[], options: Target = {}) {
    const folder = list.some((f) => !!f.webkitRelativePath)
    if (folder)
      list = list
        .filter((f) => isAudio(f) && !f.webkitRelativePath.split('/').some((part) => part.startsWith('.')))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    if (folder && !list.length) return problem('No supported audio files in this folder.')
    if (!list.length || operation.current) return
    const target = { ...options, start: options.start ?? Math.max(0, engine.now()) }
    if (target.assign && !target.track) target.track = tr.id
    const projects = list.filter((f) => /\.(flp|zip|aureyx|mid|midi)$/i.test(f.name))
    const patches = list.filter((f) => /\.(vital|fxp|serumpreset)$/i.test(f.name))
    const audio = list.filter((f) => isAudio(f) && !projects.includes(f) && !patches.includes(f))
    const project = projects[0]
    if (projects.length > 1)
      return problem('Open one project or ZIP at a time. You can include matching audio files.')
    if (patches.length && (patches.length !== 1 || list.length !== 1))
      return problem('Choose one instrument preset at a time, separately from audio files.')
    if (target.assign && (audio.length > 1 || project))
      return problem(
        'Choose one sample for this instrument. Drop multiple files onto the playlist to import stems.',
      )
    if (project && project.size > 540 * 1024 * 1024)
      return problem('This archive is too large. Drop the unpacked files or open a smaller project.')
    if (project && /\.zip$/i.test(project.name)) {
      let extracted: File[] = []
      void work(
        'Reading ZIP…',
        async (signal) => {
          const entries = await unpack(await project.arrayBuffer(), signal)
          checkAbort(signal)
          const selected = Object.keys(entries).filter((n) => audioExt.test(n) || /\.flp$/i.test(n))
          if (!selected.length) throw Error('Choose a ZIP containing audio files or an FL Studio project.')
          extracted = selected.map((n) => new File([entries[n] as BlobPart], base(n)))
        },
        true,
      ).then(() => {
        if (extracted.length) importFiles([...extracted, ...audio], target)
      })
      return
    }
    if (project) {
      if (audio.length && /\.aureyx$/i.test(project.name))
        return problem('Open your Aureyx project first, then import additional audio.')
      guard(
        () =>
          void work(
            'Opening ' + project.name,
            async (signal) => {
              const buffer = await project.arrayBuffer()
              checkAbort(signal)
              if (/\.aureyx$/i.test(project.name)) {
                const { s, loaded } = await restore(buffer, signal, setBusy)
                checkAbort(signal)
                load(s, loaded)
                open('')
                return
              }
              const s = /\.flp$/i.test(project.name)
                ? await readFLP(buffer, project.name)
                : readMidi(new Uint8Array(buffer), project.name)
              checkAbort(signal)
              const loaded = new Map<string, Media>()
              if (audio.length) {
                const { items, issues } = await prepareAudio(
                  s,
                  { files: audio, ignored: [], target: { relink: true } },
                  signal,
                  (i, name) => {
                    setBusy('Linking ' + name)
                    setProgress((i + 0.5) / audio.length)
                  },
                  true,
                )
                for (const item of items) loaded.set(item.id, item.m)
                placeAudio(s, items, { relink: true }, 'stack')
                for (const issue of issues) s.report?.push(issue.name + ' · ' + issue.reason)
              }
              checkAbort(signal)
              load(s, loaded)
            },
            true,
          ),
      )
      return
    }
    if (patches.length) {
      void work('Translating preset…', async () => {
        const f = patches[0]
        const patch = readPatch(f.name, new Uint8Array(await f.arrayBuffer()))
        const id = target.track || tr.id
        editTrack(id, { patch, sample: undefined, missing: undefined })
        focus(id)
        setDock('Instrument')
        open('')
        toast(patch.source + ' · Translated oscillator and envelope settings')
      })
      return
    }
    if (!audio.length)
      return problem(
        'Choose WAV, AIFF, FLAC, MP3, M4A or other supported audio, a project, MIDI file or synth preset.',
      )
    const q = { files: audio, target, ignored: list.filter((f) => !isAudio(f)).map((f) => f.name) }
    if (audio.length > 1 && !target.relink) {
      setQueue(q)
      open('queue')
    } else processQueue(q)
  }
  function saveProject(then?: () => void, as = false) {
    let ok = false
    void work('Saving project…', async () => {
      if (await save(await archive(song, setBusy), safe(song.name) + '.aureyx', !as && hasSaved.current)) {
        saved.current = song
        hasSaved.current = true
        setDirty(current.current !== song)
        ok = true
        toast('Project saved')
      }
    }).then(() => {
      if (ok && typeof then === 'function') then()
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
    void preferences('follow').then((v) => setFollow(v !== 'off'))
    void preferences('snap').then((v) => {
      if (v && Number(v) >= 1 / 96 && Number(v) <= 4) setSnap(Number(v))
    })
    void preferences('eco').then((v) => {
      if (v) ecoMode(v === 'on')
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
      if (tag === 16 && document.activeElement?.matches('input,textarea')) {
        ;(document.activeElement as HTMLInputElement).select()
        return
      }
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
        () => selectGroup(song.clips),
        () => open('commands'),
        () => saveProject(undefined, true),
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
        if (busy) {
          if (cancellable) cancelImport()
          return
        }
        if (!modal && !prompt && !menu && !popup && !full) selectClip('')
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
      if (
        (field === 'select' || field === 'input' || target.getAttribute?.('role') === 'slider') &&
        k.startsWith('arrow')
      )
        return
      if (field === 'select' && k === 'enter') return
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
        'cmd+s': () => saveProject(undefined, e.shiftKey),
        'cmd+o': () => open('import'),
        'cmd+n': () => guard(() => load(blank())),
        'cmd+r': () => open('export'),
        'cmd+e': () => open('export'),
        'cmd+z': () => history(e.shiftKey),
        'cmd+y': () => history(true),
        'cmd+d': () => copyClip(),
        'cmd+c': () => {
          if (selected) {
            clipboard.current = group
            toast(group.length === 1 ? 'Clip copied' : group.length + ' clips copied')
          }
        },
        'cmd+x': () => {
          if (selected) {
            clipboard.current = group
            remove()
          }
        },
        'cmd+v': () => {
          if (clipboard.current.length)
            insertCopies(
              clipboard.current,
              Math.max(0, quant(engine.now(), snap)) - bounds(clipboard.current)[0],
            )
        },
        'cmd+b': () => showBrowser(!browser),
        'cmd+t': () => open('track'),
        'cmd+k': () => splitHere(),
        'cmd+p': e.shiftKey ? () => open('commands') : createPattern,
        'cmd+a': () => selectGroup(song.clips),
        'cmd+l': loopSelection,
        'cmd+u': muteClips,
        'cmd+0': () => fit(),
        'cmd+g': () => fit(true),
        arrowleft: () => shiftGroup(e.shiftKey ? -bar : -snap),
        arrowright: () => shiftGroup(e.shiftKey ? bar : snap),
        'cmd+f': () => open('commands'),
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
        '-': () => setZoom(clamp(zoom / 1.25, 0.01, 12)),
        '=': () => setZoom(clamp(zoom * 1.25, 0.01, 12)),
        '+': () => setZoom(clamp(zoom * 1.25, 0.01, 12)),
      }
      const action = map[(mod ? 'cmd+' : '') + k]
      if (action) {
        e.preventDefault()
        if (!e.repeat || k === 'arrowleft' || k === 'arrowright') action()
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
  return {
    song,
    tr,
    pat,
    bar,
    mix,
    revealTrack,
    revealBeat,
    selected,
    group,
    selectedIDs,
    selectGroup,
    toggleClip,
    shiftGroup,
    loopSelection,
    muteClips,
    fit,
    follow,
    toggleFollow,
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
    setSnap: (v: number) => {
      setSnap(v)
      void preferences('snap', String(v))
    },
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
    queue,
    processQueue,
    batch,
    cancelImport,
    cancellable,
    progress,
    dropFiles,
    reuseAudio,
    saveProject: () => saveProject(),
    saveAs: () => saveProject(undefined, true),
    saveAndContinue: () => saveProject(confirm.current, true),
    bounce,
    error,
  }
}
export type Studio = ReturnType<typeof useStudio>

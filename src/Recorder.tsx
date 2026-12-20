import { useState, useRef, useEffect } from 'react'
import { Mic, Square, Keyboard } from 'lucide-react'
import { type Studio } from './studio'
import { Dialog } from './ui'
import { engine } from './engine'
import { pad } from './model'

export function Recorder({ u }: { u: Studio }) {
  const [phase, set] = useState<'choose' | 'waiting' | 'recording'>('choose')
  const [error, warn] = useState(''),
    [elapsed, time] = useState(0),
    [backing, playAlong] = useState(true)
  const input = useRef<MediaStream | null>(null),
    writer = useRef<MediaRecorder | null>(null),
    cancelled = useRef(false),
    timer = useRef(0)
  const position = useRef(Math.max(0, engine.now()))
  useEffect(
    () => () => {
      cancelled.current = true
      release()
      if (writer.current) u.pause()
    },
    [],
  )
  function release() {
    clearInterval(timer.current)
    input.current?.getTracks().forEach((t) => t.stop())
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      warn('This system does not expose microphone recording. Import an audio file instead.')
      return
    }
    try {
      u.pause()
      position.current = Math.max(0, engine.now())
      set('waiting')
      warn('')
      input.current = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      })
      if (cancelled.current) {
        release()
        return
      }
      const recorder = (writer.current = new MediaRecorder(input.current))
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onstop = () => {
        const mime = chunks[0]?.type || recorder.mimeType
        release()
        if (cancelled.current) return
        u.pause()
        if (!chunks.length) {
          warn('No audio was received. Try another take.')
          set('choose')
          return
        }
        const name =
          'Take ' +
          (u.song.tracks.length + 1) +
          (/webm/.test(mime) ? '.webm' : /ogg/.test(mime) ? '.ogg' : '.m4a')
        u.open('')
        u.importFiles([new File(chunks, name, { type: mime })], { start: position.current })
      }
      recorder.start(1000)
      set('recording')
      if (backing) u.play()
      const began = performance.now()
      timer.current = window.setInterval(() => time(Math.floor((performance.now() - began) / 1000)), 250)
    } catch (e) {
      release()
      set('choose')
      warn(
        (e as Error).name === 'NotAllowedError'
          ? 'Microphone access was denied. Check your microphone privacy settings.'
          : (e as Error).message,
      )
    }
  }
  return (
    <Dialog title="Record" u={u}>
      {phase === 'choose' && (
        <>
          <button
            className="btn stretch"
            onClick={() => {
              u.open('')
              u.record()
            }}
          >
            <Keyboard />
            Keyboard to pattern · R
          </button>
          <p>
            Record played notes into {u.pat.name} using {u.tr.name}. Press R to finish.
          </p>
          <h4>Microphone</h4>
          <p>
            Start a new audio track at the playhead. Use headphones to keep the backing track out of the take.
            Microphone audio stays on this device.
          </p>
          <label className="line">
            Play along with the song
            <input type="checkbox" checked={backing} onChange={(e) => playAlong(e.target.checked)} />
          </label>
          <button className="btn primary stretch" onClick={start}>
            <Mic />
            Record microphone
          </button>
          {error && <p>{error}</p>}
        </>
      )}
      {phase === 'waiting' && <p>Waiting for microphone access…</p>}
      {phase === 'recording' && (
        <>
          <p>
            Recording · {pad(Math.floor(elapsed / 60))}:{pad(elapsed % 60)}
          </p>
          <button
            className="btn primary stretch"
            onClick={() => {
              if (writer.current?.state === 'recording') writer.current.stop()
            }}
          >
            <Square fill="currentColor" />
            Stop and add take
          </button>
          <button className="btn stretch" onClick={() => u.open('')}>
            Discard take
          </button>
        </>
      )}
    </Dialog>
  )
}

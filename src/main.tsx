import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Keyboard, Moon, Settings2, ChevronDown, Clock3, Upload, Check } from 'lucide-react'
import { useStudio, supported } from './studio'
import { native } from './io'
import { Browser } from './Browser'
import { Header, Transport } from './Header'
import { Arrangement } from './Arrangement'
import { BottomDock } from './Dock'
import { Context, Dialogs } from './Dialogs'
import { useAnimation } from './ui'
import './style.css'
function App() {
  const u = useStudio(),
    [dragging, over] = useState(false)
  useAnimation(u)
  return (
    <div
      className={'studio ' + (u.full && u.dock ? 'expanded-dock' : '')}
      data-theme={u.theme}
      onContextMenu={(e) => {
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) over(true)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) over(false)
      }}
      onDropCapture={() => over(false)}
      onDrop={(e) => {
        e.preventDefault()
        u.importFiles(Array.from(e.dataTransfer.files))
      }}
    >
      <Header u={u} />
      <Transport u={u} />
      <div className="work">
        {u.browser && <Browser u={u} />}
        <div className="main">
          <Arrangement u={u} />
          <BottomDock u={u} />
        </div>
      </div>
      <footer>
        <button onClick={() => u.open('keys')}>
          <Keyboard size={15} />
          Shortcuts
        </button>
        <i className="sep" />
        <div className="footertext">
          {u.rec ? 'Recording · ' + u.tr.name : u.playing ? 'Playing' : u.dirty ? 'Unsaved changes' : 'Ready'}
        </div>
        <span className="spacer" />
        <span className="elapsed">
          <Clock3 size={13} />
          <span id="elapsed">00:00.00</span>
        </span>
        <i className="sep" />
        <button onClick={() => u.open('settings')}>
          <Moon size={13} />
          {u.theme}
          <ChevronDown size={12} />
        </button>
        <button onClick={() => u.open('settings')} title="Settings">
          <Settings2 size={15} />
        </button>
      </footer>
      <input
        hidden
        type="file"
        multiple
        accept={supported}
        ref={u.fileInput}
        onChange={(e) => {
          u.importFiles(Array.from(e.currentTarget.files || []), u.uploadTarget.current)
          e.currentTarget.value = ''
        }}
      />
      <Context u={u} />
      <Dialogs u={u} />
      {u.notice && (
        <div className="toast">
          <Check size={14} />
          {u.notice}
        </div>
      )}
      {dragging && (
        <div className="dragging">
          <b>
            <Upload />
            Drop to import
          </b>
        </div>
      )}
    </div>
  )
}
const root = document.getElementById('root')!
if (native) createRoot(root).render(<App />)
else {
  root.style.cssText = 'color: white; padding: 2rem; font: 16px system-ui'
  root.textContent = 'Open Aureyx Studio.app in Finder to use this editor.'
}

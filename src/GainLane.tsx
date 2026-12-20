import { useState, type PointerEvent } from 'react'
import { type Studio } from './studio'
import { drag } from './ui'
import { clamp, quant, type Track, type GainPoint } from './model'

// Keep the pointer preview local. Commit on release so dragging a long automation
// segment does not rebuild the playing graph on every mouse event.
export function GainLane({ t, u, unit, width }: { t: Track; u: Studio; unit: number; width: number }) {
  const [draft, set] = useState<GainPoint[] | null>(null)
  const env = draft || t.envelope || []
  const pos = (v: number) => 95 - 90 * v
  function edit(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation()
    if (e.button !== 0) return
    u.focus(t.id)
    const rect = e.currentTarget.getBoundingClientRect()
    let points = env
    const pressed = (e.target as HTMLElement).dataset.index
    const index = pressed !== undefined ? Number(pressed) : -1
    const update = (x: number, y: number) => {
      const time = Math.max(0, quant((e.clientX + x - rect.left) / unit, u.snap))
      const point = { t: time, v: clamp((0.95 - (e.clientY + y - rect.top) / rect.height) / 0.9, 0, 1) }
      points = [...env.filter((p, i) => i !== index && Math.abs(p.t - time) > 0.00001), point].sort(
        (a, b) => a.t - b.t,
      )
      set(points)
    }
    update(0, 0)
    drag(e, update, () => {
      u.editTrack(t.id, { envelope: points })
      set(null)
    })
  }
  return (
    <div
      className="gain-lane"
      onPointerDown={edit}
      onDoubleClick={(e) => e.stopPropagation()}
      title="Click to add volume automation · Drag to adjust · Right-click a point to delete"
    >
      <svg viewBox={'0 0 ' + width + ' 100'} preserveAspectRatio="none">
        <polyline
          points={
            '0,' +
            pos(env[0]?.v ?? 1) +
            ' ' +
            env.map((p) => p.t * unit + ',' + pos(p.v)).join(' ') +
            ' ' +
            width +
            ',' +
            pos(env[env.length - 1]?.v ?? 1)
          }
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {env.map((p, i) => (
        <button
          key={i}
          data-index={i}
          style={{ top: pos(p.v) + '%', left: p.t * unit }}
          title={'Gain ' + Math.round(p.v * 100) + '%'}
          onContextMenu={(e) => {
            e.preventDefault()
            u.editTrack(t.id, { envelope: env.filter((_, j) => i !== j) })
          }}
        />
      ))}
    </div>
  )
}

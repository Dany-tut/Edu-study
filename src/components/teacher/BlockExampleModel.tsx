import { useEffect, useRef, useState } from 'react'
import type { ModelSpec } from '../../lib/models3d/spec'
import type { ModelViewer } from '../../lib/models3d/viewer'

/** Preview-only geometry; uses the student viewer without adding insertion/registry IDs. */
export default function BlockExampleModel({ shape, height = 210, still = false }: { shape: 'cube' | 'tetrahedron'; height?: number; still?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let pauseFrame = 0
    let alive = true, viewer: ModelViewer | undefined
    const spec: ModelSpec = { id: `preview-${shape}`, title: shape, radius: 2, canExplode: false,
      parts: [{ id: shape, name: shape, info: '', color: '#8971e8', build: T => {
        const geometry = shape === 'cube' ? new T.BoxGeometry(2, 2, 2) : new T.TetrahedronGeometry(1.7)
        const solid = new T.Mesh(geometry, new T.MeshStandardMaterial({ color: '#8971e8', transparent: true, opacity: .72, roughness: .4 }))
        solid.add(new T.LineSegments(new T.EdgesGeometry(geometry), new T.LineBasicMaterial({ color: '#493384' })))
        return solid
      } }] }
    import('../../lib/models3d/viewer').then(({ createModelViewer }) => {
      if (!alive || !canvas.current) return
      viewer = createModelViewer(canvas.current, spec, {})
      viewer.setAutoRotate(!still && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      if (still) {
        viewer.setAnimation(false)
        // Draw one frame, then leave a stable canvas; the viewer repaints on resize.
        pauseFrame = requestAnimationFrame(() => viewer?.setPaused(true))
      }
      canvas.current.dataset.sceneReady = 'true'
    }).catch(() => { if (alive) setFailed(true) })
    return () => { alive = false; cancelAnimationFrame(pauseFrame); viewer?.dispose() }
  }, [shape, still])
  return <div style={{ height, borderRadius: 12, background: 'var(--m3d-scene, #EEEDF6)', position: 'relative' }}>
    <canvas ref={canvas} style={{ display: 'block', width: '100%', height: '100%' }} />
    {failed && <span style={{ position: 'absolute', inset: 16 }}>3D-превью недоступно</span>}
  </div>
}

import type { CSSProperties } from 'react'
import { Z } from '../../../lib/layers'
import type { Platform } from '../../../lib/platform'

/** Keeps the existing lesson/editor DOM mounted while covering desktop chrome. */
export function writingFocusLayout(enabled: boolean, platform: Platform): CSSProperties {
  return enabled && platform === 'pc' ? {
    position: 'fixed', inset: 0, zIndex: Z.chrome + 1, marginTop: 0,
    paddingTop: 'max(12px, env(safe-area-inset-top, 0px))', background: 'var(--color-bg)',
  } : {}
}

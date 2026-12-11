import { AlertStack, type AlertItem } from '../Alert'
import ScrollFade from '../ScrollFade'
import './courseEditorAlerts.css'

type Items = Array<AlertItem | false | null | undefined | '' | 0>

/** The same editor notices and recovery actions, placed inside the PC centre.
 * Other platforms retain their existing full-width notice placement. */
export default function CourseEditorAlerts({ items, inline }: { items: Items; inline: boolean }) {
  if (!items.some(Boolean)) return null
  if (!inline) return <AlertStack items={items} style={{ flexShrink: 0, margin: '0 24px 8px' }} />
  return <div className="ce-editor-alerts">
    <ScrollFade maxHeight="min(180px, 28dvh)" fadeHeight={16}>
      <AlertStack items={items} />
    </ScrollFade>
  </div>
}

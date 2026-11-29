import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/** Prepare the compact toolbar before shrinking; restore it only at full width. */
export function useRosterPanelLayout(
  studentId: string | null,
  table: RefObject<HTMLDivElement | null>,
  collapseSearch: (expanded: boolean) => void,
  panelMargin: number,
) {
  const [reserved, setReserved] = useState(false)
  const open = useRef(false)
  open.current = !!studentId

  useLayoutEffect(() => {
    if (studentId) {
      const toolbar = table.current?.querySelector<HTMLElement>('.teacher-table-toolbar')
      if (toolbar && table.current) {
        const style = getComputedStyle(toolbar)
        // Current margin + width gives the unoccluded width even during a reversal.
        const targetWidth = toolbar.clientWidth + parseFloat(getComputedStyle(table.current).marginRight)
          - panelMargin - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        setReserved(targetWidth <= 1260)
      }
      collapseSearch(false)
    }
  }, [studentId, collapseSearch, table, panelMargin])

  const finish = useCallback(() => {
    // A cancelled/older transition must not expand the toolbar during a reopen.
    if (open.current || !table.current) return
    if (Math.abs(parseFloat(getComputedStyle(table.current).marginRight)) > 0.5) return
    setReserved(false)
  }, [table])

  return { compact: reserved, finish }
}

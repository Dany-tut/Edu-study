// Знак Claude для экрана подключения ИИ-помощника. Показывается ТОЛЬКО когда
// доступ уходит на claude.ai / claude.com (адрес возврата OAuth): имя клиента
// приложение сообщает о себе само, ему одному логотип не доверяем.
const RAYS = [1, 0.78, 0.94, 0.72, 1, 0.82, 0.9, 0.7, 0.98, 0.8, 0.92, 0.75]

export default function ClaudeMark({ size = 24, color = '#D97757' }: { size?: number; color?: string }) {
  const c = 12
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {RAYS.map((k, i) => {
        const a = (i / RAYS.length) * Math.PI * 2 - Math.PI / 2
        const r1 = 2.2, r2 = 2.2 + 8.6 * k
        return <line key={i} x1={c + Math.cos(a) * r1} y1={c + Math.sin(a) * r1} x2={c + Math.cos(a) * r2} y2={c + Math.sin(a) * r2}
          stroke={color} strokeWidth={2.4} strokeLinecap="round" />
      })}
    </svg>
  )
}

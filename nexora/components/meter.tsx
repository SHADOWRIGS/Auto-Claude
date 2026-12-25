import type { Usage } from '@/lib/usage'

export const PLAN_NAMES = { free: 'Бесплатный', pro: 'Pro', owner: 'Владелец' }

export function Meter({ usage }: { usage: Usage }) {
  return (
    <div>
      <div className="row">
        <span>AI в этом месяце</span>
        <span className="muted">использовано {usage.used_percent}%</span>
      </div>
      <progress value={usage.used_percent} max={100} aria-label="Использовано AI в этом месяце" />
    </div>
  )
}

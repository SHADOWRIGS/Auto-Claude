import type { Usage } from '@/lib/usage'
import { getT } from '@/lib/i18n/server'

export const PLAN_NAMES = { free: 'Бесплатный', pro: 'Pro', owner: 'Владелец' }

export async function Meter({ usage }: { usage: Usage }) {
  const t = await getT()
  return (
    <div>
      <div className="row">
        <span>{t('AI в этом месяце')}</span>
        <span className="muted">{t('использовано {n}%', { n: usage.used_percent })}</span>
      </div>
      <progress value={usage.used_percent} max={100} aria-label={t('Использовано AI в этом месяце')} />
    </div>
  )
}

'use client'

import { useRouter } from 'next/navigation'
import { Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'
import { useT } from '@/components/i18n'

type Props = { enabled: boolean; daily: number; free: number; pro: number; owner: number }

export function LimitsForm({ enabled, ...limits }: Props) {
  const t = useT()
  const router = useRouter()
  const fields = [
    ['daily', 'Все вместе за день'],
    ['free', 'Бесплатный, на человека в месяц'],
    ['pro', 'Pro, на человека в месяц'],
    ['owner', 'Владелец, в месяц'],
  ] as const
  return (
    <Form
      submit={t('Сохранить')}
      stay
      onSubmit={async (values) => {
        const { error } = await browserClient().rpc('set_ai_limits', {
          p_enabled: values.enabled === 'on',
          p_daily: Number(values.daily),
          p_free: Number(values.free),
          p_pro: Number(values.pro),
          p_owner: Number(values.owner),
        })
        if (error) throw error
        router.refresh()
        return t('Сохранено')
      }}
    >
      <label className="check">
        <input type="checkbox" name="enabled" defaultChecked={enabled} />
        {t('Агенты включены')}
      </label>
      <fieldset>
        <legend>{t('Лимиты расходов, $')}</legend>
        <div className="fields">
          {fields.map(([name, label]) => (
            <label key={name}>
              {t(label)}
              <input name={name} type="number" min={0} max={10000} step={0.01} defaultValue={limits[name]} required />
            </label>
          ))}
        </div>
      </fieldset>
    </Form>
  )
}

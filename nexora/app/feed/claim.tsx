'use client'

import Link from 'next/link'
import { Form } from '@/components/form'
import { useT } from '@/components/i18n'
import { browserClient } from '@/lib/supabase-browser'

export function ClaimCard({ ready }: { ready: boolean }) {
  const t = useT()
  return (
    <section className="callout">
      <h2>{t('Вы почти владелец Nexora')}</h2>
      {ready ? (
        <>
          <p>{t('Почта и второй фактор подтверждены. Осталось получить права владельца.')}</p>
          <Form
            submit={t('Стать владельцем')}
            onSubmit={async () => {
              const { error } = await browserClient().rpc('claim_ownership')
              if (error) throw error
              window.location.assign('/owner')
            }}
          />
        </>
      ) : (
        <>
          <p>{t('Чтобы получить права владельца, подключите второй фактор: приложение с кодами на телефоне.')}</p>
          <Link className="button" href="/security">{t('Подключить')}</Link>
        </>
      )}
    </section>
  )
}

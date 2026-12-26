'use client'

import { useT } from '@/components/i18n'
export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useT()
  return (
    <div className="auth"><main>
      <h1>{t('Страница не загрузилась')}</h1>
      <p>{t('Сервер не ответил. Данные не потеряны.')}</p>
      <button onClick={reset}>{t('Повторить')}</button>
    </main></div>
  )
}

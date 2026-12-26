'use client'

import { useT } from '@/components/i18n'
import { PhoneForm } from '@/components/other-ways'

export function LinkPhone() {
  const t = useT()
  return (
    <section>
      <h2>{t('Привязать телефон')}</h2>
      <p className="muted">{t('По желанию: сможете входить по коду из SMS.')}</p>
      <PhoneForm link onDone={() => window.location.reload()} />
    </section>
  )
}

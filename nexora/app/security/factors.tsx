'use client'

import { useState } from 'react'
import { CodeField, Form } from '@/components/form'
import { errorText } from '@/lib/errors'
import { browserClient } from '@/lib/supabase-browser'
import { useT } from '@/components/i18n'

type Factor = { id: string; name: string }
type Pending = { id: string; qr: string; secret: string }

export function Factors({ factors }: { factors: Factor[] }) {
  const t = useT()
  const [pending, setPending] = useState<Pending | null>(null)
  const [removing, setRemoving] = useState('')
  const [error, setError] = useState('')

  async function enroll({ name = '' }: Record<string, string>) {
    const { mfa } = browserClient().auth
    // Брошенные попытки занимают имя и место в лимите устройств.
    const { data: existing, error: listError } = await mfa.listFactors()
    if (listError) throw listError
    for (const factor of existing.all.filter((item) => item.status === 'unverified')) {
      await mfa.unenroll({ factorId: factor.id })
    }
    const { data, error } = await mfa.enroll({ factorType: 'totp', friendlyName: name.trim(), issuer: 'Nexora' })
    if (error) throw error
    setPending({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
  }

  async function verify({ code = '' }: Record<string, string>) {
    const { error } = await browserClient().auth.mfa.challengeAndVerify({ factorId: pending!.id, code })
    if (error) throw error
    window.location.reload()
  }

  async function remove(factorId: string) {
    const { auth } = browserClient()
    const { error } = await auth.mfa.unenroll({ factorId })
    if (error) return setError(errorText(error))
    await auth.refreshSession() // старый токен ещё помнит удалённый фактор
    window.location.reload()
  }

  return (
    <>
      <section>
        <h2>{t('Устройства для второго шага')}</h2>
        {factors.length === 0 && <p>{t('Пока ни одного. Без второго фактора вход защищён только паролем.')}</p>}
        {factors.length === 1 && (
          <p>{t('Добавьте запасное устройство: резервных кодов нет, и потеря телефона закроет вход.')}</p>
        )}
        <ul className="list">
          {factors.map((factor) => (
            <li key={factor.id} className="row">
              <span>{factor.name}</span>
              {removing === factor.id ? (
                <span className="row">
                  <button onClick={() => remove(factor.id)}>{t('Да, отключить')}</button>
                  <button className="quiet" onClick={() => setRemoving('')}>{t('Оставить')}</button>
                </span>
              ) : (
                <button className="quiet" onClick={() => setRemoving(factor.id)}>{t('Отключить')}</button>
              )}
            </li>
          ))}
        </ul>
        {error && <p className="error" role="alert">{t(error)}</p>}
      </section>

      <section>
        <h2>{factors.length === 0 ? t('Подключить устройство') : t('Добавить запасное устройство')}</h2>
        {pending ? (
          <>
            <p>{t('Отсканируйте QR-код в приложении для кодов, например Google Authenticator, и введите 6 цифр.')}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="qr" src={pending.qr} alt={t('QR-код для приложения-аутентификатора')} />
            <p>
              {t('Или введите ключ вручную:')} <code data-testid="totp-secret">{pending.secret}</code>
            </p>
            <Form key="verify" submit={t('Подключить')} onSubmit={verify}>
              <CodeField />
            </Form>
          </>
        ) : (
          <Form key="enroll" submit={t('Показать QR-код')} onSubmit={enroll}>
            <label>
              {t('Название устройства')}
              <input name="name" maxLength={40} defaultValue={factors.length === 0 ? t('Телефон') : t('Запасное')} required />
            </label>
          </Form>
        )}
      </section>
    </>
  )
}

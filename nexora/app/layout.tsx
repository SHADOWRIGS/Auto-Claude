import type { Metadata, Viewport } from 'next'
import { cookies } from 'next/headers'
import type { ReactNode } from 'react'
import { I18n } from '@/components/i18n'
import { DICTS, getLang, getT } from '@/lib/i18n/server'
import '@fontsource-variable/rubik'
import './globals.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT()
  return { title: 'Nexora', description: t('Придумал – сделал – показал') }
}
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#120e1f' }, { color: '#f1eff7' }] }

export default async function Layout({ children }: { children: ReactNode }) {
  const lang = await getLang()
  const theme = (await cookies()).get('theme')?.value
  return (
    <html lang={lang} dir={lang === 'he' ? 'rtl' : 'ltr'} data-theme={theme === 'light' || theme === 'dark' ? theme : 'auto'}>
      <body><I18n lang={lang} dict={DICTS[lang]}>{children}</I18n></body>
    </html>
  )
}

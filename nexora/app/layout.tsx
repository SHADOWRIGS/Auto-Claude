import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import '@fontsource-variable/onest'
import './globals.css'

export const metadata: Metadata = { title: 'NEXORA' }

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  )
}

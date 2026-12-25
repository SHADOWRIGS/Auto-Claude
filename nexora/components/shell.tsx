import Link from 'next/link'
import type { ReactNode } from 'react'
import { SignOut } from './sign-out'

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="narrow">
      <p className="brand">NEXORA</p>
      <h1>{title}</h1>
      {children}
    </main>
  )
}

export function Shell({ title, owner, children }: { title: string; owner: boolean; children: ReactNode }) {
  return (
    <>
      <header>
        <span className="brand">NEXORA</span>
        <nav>
          <Link href="/app">Главная</Link>
          <Link href="/security">Безопасность</Link>
          {owner && <Link href="/owner">Панель владельца</Link>}
        </nav>
        <SignOut />
      </header>
      <main>
        <h1>{title}</h1>
        {children}
      </main>
    </>
  )
}

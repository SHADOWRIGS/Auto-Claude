'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState, type ReactNode } from 'react'

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const current = usePathname() === href
  return <Link href={href} aria-current={current ? 'page' : undefined}>{children}</Link>
}

// На телефоне меню открывается кнопкой, на широком экране видно всегда.
export function Sidebar({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [openAt, setOpenAt] = useState('')
  const open = openAt === pathname // переход на другую страницу закрывает меню
  return (
    <header className="side" data-open={open}>
      <div className="side-top">
        <Link className="brand" href="/app">NEXORA</Link>
        <button className="menu" aria-expanded={open} aria-controls="menu" onClick={() => setOpenAt(open ? '' : pathname)}>
          {open ? 'Закрыть' : 'Меню'}
        </button>
      </div>
      <div className="side-body" id="menu">{children}</div>
    </header>
  )
}

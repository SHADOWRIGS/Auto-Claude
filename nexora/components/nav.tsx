'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

export function NavLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const current = usePathname() === href
  return <Link href={href} className={className} aria-current={current ? 'page' : undefined}>{children}</Link>
}

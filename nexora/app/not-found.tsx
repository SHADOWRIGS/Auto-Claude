import Link from 'next/link'
import { AuthCard } from '@/components/shell'

export default function NotFound() {
  return (
    <AuthCard title="Такой страницы нет">
      <p>Возможно, чат или агент уже удалён.</p>
      <p><Link href="/app">На главную</Link></p>
    </AuthCard>
  )
}

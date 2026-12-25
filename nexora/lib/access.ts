import 'server-only'
import { redirect } from 'next/navigation'
import { serverClient } from './supabase-server'

export type Access = { is_owner: boolean; can_claim: boolean; factor_count: number }
export type Session = Awaited<ReturnType<typeof requireAccess>>

// Это навигация, а не защита: данные закрывает RLS в базе.
export async function requireAccess(path: string) {
  const supabase = await serverClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect('/login')

  const { data: access, error } = await supabase.rpc('my_access')
  if (error) throw new Error(`my_access: ${error.message}`)
  // База отвечает null, когда у аккаунта есть 2FA, а второй шаг не пройден.
  if (!access) redirect(`/mfa?next=${encodeURIComponent(path)}`)
  return { supabase, user: data.user, access: access as Access }
}

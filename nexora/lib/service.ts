import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { supabaseEnv } from './env'

// Серверный ключ. В базе ему открыты ровно две функции: finish_ai_run и
// apply_subscription. Для всего остального берите serverClient с правами пользователя.
export function serviceClient() {
  const secret = process.env.SUPABASE_SECRET_KEY
  if (!secret) throw new Error('SUPABASE_SECRET_KEY не задан')
  return createClient(supabaseEnv().url, secret, { auth: { persistSession: false, autoRefreshToken: false } })
}

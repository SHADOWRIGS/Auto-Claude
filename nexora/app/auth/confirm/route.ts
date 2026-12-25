import type { EmailOtpType } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'
import type { NextRequest } from 'next/server'
import { nextPath } from '@/lib/next-path'
import { serverClient } from '@/lib/supabase-server'

// Два вида ссылок: ?code= из стандартных писем Supabase (открывать в том же
// браузере) и ?token_hash= из шаблонов supabase/templates (в любом).
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const code = params.get('code')
  const tokenHash = params.get('token_hash')
  const type = params.get('type') as EmailOtpType | null

  const supabase = await serverClient()
  let ok = false
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error
  else if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error

  // redirect() отдаёт относительный адрес: за обратным прокси домен не подменится.
  // Google возвращает сюда и отказ базы, например когда регистрация закрыта.
  if (!ok) redirect(params.has('error') ? '/login?notice=closed' : '/login?notice=link')
  redirect(type === 'recovery' ? '/reset-password' : nextPath(params.get('next')))
}

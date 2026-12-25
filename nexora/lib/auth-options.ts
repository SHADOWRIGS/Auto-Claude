import 'server-only'
import { supabaseEnv } from './env'

// Способы входа, включённые в Supabase. Кнопки появляются сами, когда владелец их включит.
export async function authOptions() {
  const { url, key } = supabaseEnv()
  try {
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, next: { revalidate: 60 } })
    const { external } = (await response.json()) as { external?: { google?: boolean; phone?: boolean } }
    return { google: external?.google === true, phone: external?.phone === true }
  } catch {
    return { google: false, phone: false }
  }
}

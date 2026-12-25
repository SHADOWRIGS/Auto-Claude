'use client'

import { Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'

export function ClaimForm() {
  return (
    <Form
      submit="Стать владельцем"
      onSubmit={async () => {
        const { error } = await browserClient().rpc('claim_ownership')
        if (error) throw error
        window.location.assign('/owner')
      }}
    >
      {null}
    </Form>
  )
}

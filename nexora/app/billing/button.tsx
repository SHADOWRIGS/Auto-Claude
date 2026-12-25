'use client'

import { Form } from '@/components/form'

export function BillingButton({ action, children }: { action: 'checkout' | 'portal'; children: string }) {
  return (
    <Form
      submit={children}
      quiet={action === 'portal'}
      onSubmit={async () => {
        const response = await fetch(`/api/billing/${action}`, { method: 'POST' })
        const body = (await response.json()) as { url?: string; code?: string }
        if (!body.url) throw new Error(body.code ?? 'billing_failed')
        window.location.assign(body.url)
      }}
    />
  )
}

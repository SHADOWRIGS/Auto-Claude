// Ответ /api/chat: по одному JSON на строку.
export type ChatEvent =
  | { type: 'start'; conversation: string }
  | { type: 'text'; text: string }
  | { type: 'done'; note?: 'refused' | 'cut' }
  | { type: 'error'; code: string }

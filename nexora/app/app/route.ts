import { redirect } from 'next/navigation'

// Прежний адрес главной страницы: на него ведут старые письма и закладки.
export function GET() {
  redirect('/feed')
}

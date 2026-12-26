import 'server-only'
import { cookies, headers } from 'next/headers'
import { cache } from 'react'
import { isLang, langFromHeader, translator, type Dict, type Lang } from '.'
import { en } from './en'
import { he } from './he'

export const DICTS: Record<Lang, Dict> = { ru: {}, he, en }

export const getLang = cache(async () => {
  const chosen = (await cookies()).get('lang')?.value
  return isLang(chosen) ? chosen : langFromHeader((await headers()).get('accept-language'))
})

export const getT = cache(async () => translator(DICTS[await getLang()]))

import type { Color } from '@/lib/agents'

export function Orb({ name, color, large }: { name: string; color: Color; large?: boolean }) {
  return (
    <span className={`orb ${color}${large ? ' large' : ''}`} aria-hidden="true">
      {[...name.trim()][0]?.toUpperCase()}
    </span>
  )
}

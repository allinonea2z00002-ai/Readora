import type { ReactNode } from 'react'
import { useApp } from '../contexts/AppContext'

interface Props {
  title: string
  action?: ReactNode
}

export default function SectionHeader({ title, action }: Props) {
  const { theme } = useApp()
  // Editorial gets the gold-ruled section head (CSS); minimal/library use
  // sans type (CSS) and a tighter action style.
  return (
    <div className="mb-3 mt-8 flex items-end justify-between gap-4 first:mt-0">
      <h2 className="section-title">{title}</h2>
      {action ? (
        <div
          className={`flex-none text-sm font-semibold ${
            theme === 'editorial' ? 'text-gold' : theme === 'minimal' || theme === 'library' ? '' : 'text-acc'
          }`}
        >
          {action}
        </div>
      ) : null}
    </div>
  )
}

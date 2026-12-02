interface Props {
  title: string
  sub?: string
}

export default function EmptyState({ title, sub }: Props) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <div className="text-acc" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z" />
          <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
        </svg>
      </div>
      <h3 className="mt-3 font-serif text-lg font-bold text-ink">{title}</h3>
      {sub ? <p className="mt-1 max-w-sm text-sm text-mut">{sub}</p> : null}
    </div>
  )
}

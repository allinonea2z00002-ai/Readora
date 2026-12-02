import { useApp } from '../contexts/AppContext'

interface Props {
  label: string
  value: string
  sub?: string
}

export default function StatCard({ label, value, sub }: Props) {
  const { theme } = useApp()
  // Per-theme stat card: editorial = warm panel with gold top rule;
  // minimal = flat white, sans value; library = compact white card;
  // ivory = default glass card.
  const cardCls =
    theme === 'editorial'
      ? 'rounded-2xl border border-[#e6d9ba] border-t-2 border-t-gold bg-[#fffaf0] p-4 shadow-[0_6px_18px_rgba(90,70,25,0.10)]'
      : theme === 'minimal'
        ? 'rounded-2xl border border-line bg-white p-4'
        : theme === 'library'
          ? 'rounded-xl border border-line bg-white p-3'
          : 'card p-4'
  const valueCls =
    theme === 'minimal' || theme === 'library'
      ? 'text-2xl font-bold text-ink'
      : 'font-serif text-2xl font-bold text-ink'
  return (
    <div className={cardCls}>
      <div className={valueCls}>{value}</div>
      <div className="mt-0.5 text-sm font-medium text-ink2">{label}</div>
      {sub ? <div className="mt-0.5 text-xs text-mut">{sub}</div> : null}
    </div>
  )
}

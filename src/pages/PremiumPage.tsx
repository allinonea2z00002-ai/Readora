import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BOOKS, PLANS } from '../data/books'
import type { Book, Plan } from '../data/books'
import { fetchBooks, fetchPlans } from '../lib/catalog'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'
import { initiatePayment } from '../lib/sslcommerz'
import { bnDigits } from '../lib/format'
import BookCard from '../components/BookCard'
import SectionHeader from '../components/SectionHeader'
import { CrownIcon } from '../components/ThemeArt'

const BENEFIT_PATHS = [
  'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z|M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  'M12 3v12m0 0 4-4m-4 4-4-4|M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0|m5.5 5.5 13 13',
  'M12 3l1.9 4.6L19 9l-4.1 1.4L12 15l-2.9-4.6L5 9l5.1-1.4L12 3Z|M19 15l.8 2L22 18l-2.2 1L19 21l-.8-2L16 18l2.2-1L19 15Z',
]

function BenefitIcon({ index }: { index: number }) {
  const parts = (BENEFIT_PATHS[index] ?? '').split('|')
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {parts.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}

const BENEFITS = [
  { titleKey: 'b1', subKey: 'b1s' },
  { titleKey: 'b2', subKey: 'b2s' },
  { titleKey: 'b3', subKey: 'b3s' },
  { titleKey: 'b4', subKey: 'b4s' },
]

// Audit C10 + user decision 2026-12-02: NO payment, not selling yet —
// never enable payment. While this is false every buy/choose button
// on this page stays disabled with a Bengali note; no payment flow is
// wired. Flip this to true only when the user explicitly says selling
// starts (and A4 — one-book purchase unlocking all premium — is fixed).
const PAYMENT_ENABLED = false

export default function PremiumPage() {
  const { t, lang, toast, theme } = useApp()
  const { isPremium } = useAuth()
  const navigate = useNavigate()
  const [busyPlan, setBusyPlan] = useState<string | null>(null)

  // Catalog (books + plans) comes from Supabase when configured
  // (src/lib/catalog.ts); the hardcoded lists are only the offline
  // fallback while unconfigured.
  const [books, setBooks] = useState<Book[]>(() =>
    isSupabaseConfigured() ? [] : [...BOOKS],
  )
  const [plans, setPlans] = useState<Plan[]>(() =>
    isSupabaseConfigured() ? [] : [...PLANS],
  )
  const [loading, setLoading] = useState(isSupabaseConfigured())

  useEffect(() => {
    if (!isSupabaseConfigured()) return
    let alive = true
    void Promise.all([fetchBooks(), fetchPlans()]).then(([b, p]) => {
      if (!alive) return
      setBooks(b)
      setPlans(p)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [])

  const premiumBooks = books.filter((b) => b.tier === 'premium')

  const onChoosePlan = async (planId: string) => {
    if (!isSupabaseConfigured()) {
      toast(t('demoPay'))
      return
    }
    setBusyPlan(planId)
    try {
      const res = await initiatePayment(planId)
      if (res.url) {
        toast(t('redirecting'))
        window.location.href = res.url
      } else {
        toast(res.error ?? t('paymentFailed'))
      }
    } catch {
      toast(t('paymentFailed'))
    } finally {
      setBusyPlan(null)
    }
  }

  // Per-theme premium layout: editorial = dark gold hero with serif title
  // and warm plan cards; minimal = flat white hero with green crown and
  // flat plan cards; library = light-green hero, compact plans;
  // ivory = default dark hero.
  const heroCls =
    theme === 'minimal'
      ? 'rounded-3xl border border-line bg-white px-6 py-10 text-center text-ink md:px-10'
      : theme === 'library'
        ? 'rounded-3xl border border-line bg-[#e9f3ea] px-6 py-10 text-center text-ink md:px-10'
        : 'rounded-3xl px-6 py-10 text-center text-white md:px-10'
  const heroStyle =
    theme === 'minimal' || theme === 'library' ? undefined : { background: 'var(--prem-bg)' }
  const heroSubCls =
    theme === 'minimal' || theme === 'library'
      ? 'mx-auto mt-2 max-w-xl text-[15px] text-ink2'
      : 'mx-auto mt-2 max-w-xl text-[15px] text-white/80'
  const heroTitleCls =
    theme === 'minimal' || theme === 'library'
      ? 'mt-3 text-3xl font-bold md:text-4xl'
      : 'mt-3 font-serif text-3xl font-bold md:text-4xl'
  const benefitCls =
    theme === 'editorial'
      ? 'flex gap-4 rounded-2xl border border-[#e6d9ba] bg-[#fffaf0] p-4'
      : theme === 'minimal'
        ? 'flex gap-4 rounded-2xl border border-line bg-white p-4'
        : theme === 'library'
          ? 'flex gap-3 rounded-xl border border-line bg-white p-3'
          : 'card flex gap-4 p-4'
  const benefitTitleCls =
    theme === 'minimal' || theme === 'library' ? 'text-base font-bold' : 'font-serif text-base font-bold'
  const planCls = (best: boolean) =>
    theme === 'editorial'
      ? `relative rounded-2xl border bg-[#fffaf0] p-5 ${best ? 'border-2 !border-gold' : 'border-[#e6d9ba]'}`
      : theme === 'minimal'
        ? `relative rounded-2xl border bg-white p-5 ${best ? 'border-2 !border-gold' : 'border-line'}`
        : theme === 'library'
          ? `relative rounded-xl border bg-white p-4 ${best ? 'border-2 !border-gold' : 'border-line'}`
          : `card relative p-5 ${best ? 'border-2 !border-gold' : ''}`
  const planPriceCls =
    theme === 'minimal' || theme === 'library'
      ? 'mt-2 text-3xl font-bold text-ink'
      : 'mt-2 font-serif text-3xl font-bold text-ink'
  const collGridCls =
    theme === 'library'
      ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4'
      : 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'

  // Catalog still loading from Supabase — the page previously rendered
  // synchronously from the hardcoded lists, so this state is new.
  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  return (
    <div>
      <div className={heroCls} style={heroStyle}>
        <div className="flex justify-center text-gold" aria-hidden="true">
          <CrownIcon />
        </div>
        <h1 className={heroTitleCls}>{t('premTitle')}</h1>
        <p className={heroSubCls}>{t('premSub')}</p>
        {isPremium && (
          <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full bg-gold px-4 py-1.5 text-sm font-semibold text-white">
            ✦ {t('premiumMember')}
          </div>
        )}
      </div>

      <SectionHeader title={t('benefits')} />
      <div className="grid gap-3 sm:grid-cols-2">
        {BENEFITS.map((b, i) => (
          <div key={b.titleKey} className={benefitCls}>
            <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-chip text-acc" aria-hidden="true">
              <BenefitIcon index={i} />
            </span>
            <div>
              <h3 className={benefitTitleCls}>{t(b.titleKey)}</h3>
              <p className="mt-0.5 text-sm text-mut">{t(b.subKey)}</p>
            </div>
          </div>
        ))}
      </div>

      <SectionHeader title={t('plans')} />
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const feats = lang === 'bn' ? plan.featsBn : plan.featsEn
          const price = lang === 'bn' ? bnDigits(plan.priceLabel) : plan.priceLabel
          return (
            <div key={plan.id} className={planCls(plan.best)}>
              <span className="text-sm font-bold text-ink">
                {lang === 'bn' ? plan.nameBn : plan.nameEn}
                {plan.best ? ` · ${t('bestValue')}` : ''}
              </span>
              <div className={planPriceCls}>{price}</div>
              <div className="text-sm text-mut">{lang === 'bn' ? plan.perBn : plan.perEn}</div>
              <ul className="mt-4 space-y-2">
                {feats.map((f) => (
                  <li key={f} className="flex gap-2 text-sm text-ink2">
                    <span className="text-acc" aria-hidden="true">
                      ✓
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => void onChoosePlan(plan.id)}
                disabled={!PAYMENT_ENABLED || busyPlan !== null}
                className={`${plan.best ? 'btn-gold' : 'btn-ghost'} mt-5 w-full`}
              >
                {busyPlan === plan.id ? t('loading') : t('choosePlan')}
              </button>
              <div className="mt-2 text-center text-xs text-mut">{t('demoPay')}</div>
            </div>
          )
        })}
      </div>

      {isPremium ? (
        <div className="card mt-6 p-5 text-center">
          <h3 className="font-serif text-lg font-bold">{t('premiumMember')}</h3>
          <p className="mt-1 text-sm text-mut">{t('premiumMemberSub')}</p>
        </div>
      ) : null}

      <SectionHeader title={t('premCollection')} />
      <div className={collGridCls}>
        {premiumBooks.map((b) => (
          <BookCard key={b.id} book={b} />
        ))}
      </div>

      <div className="mt-8 text-center">
        <button type="button" className="btn-gold" onClick={() => navigate('/library')}>
          {t('browseLib')}
        </button>
      </div>
    </div>
  )
}

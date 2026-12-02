import type { ParallelSegment } from '../lib/parallel'
import { useApp } from '../contexts/AppContext'

export type ParallelReaderProps = {
  /** Ordered {bn, en} line pairs for the chapter. */
  segments: ParallelSegment[]
  /** Reader font size (px) and line spacing, inherited from TextReader. */
  fontSize: number
  lineSpacing: number
  /**
   * Back to the normal (Bengali-only) reader. The "দুই ভাষা" toggle that
   * opens this view lives in TextReader; this button is the way back —
   * it is rendered here so the toggle stays visible while the parallel
   * view is on screen.
   */
  onShowBengaliOnly: () => void
}

/**
 * Dual-language parallel view (batch 4). Each segment is one Bengali
 * line with its English translation: side-by-side two columns on
 * desktop (md+), stacked Bengali-then-English on mobile.
 *
 * Only ever mounted when parallel text exists for the current
 * book/chapter (TextReader loads it with fetchParallel and mounts this
 * component only when segments come back non-null), so the toggle can
 * never appear for a book without parallel text.
 */
export default function ParallelReader({
  segments,
  fontSize,
  lineSpacing,
  onShowBengaliOnly,
}: ParallelReaderProps) {
  const { t } = useApp()

  const textStyle: React.CSSProperties = {
    fontSize: `${fontSize}px`,
    lineHeight: lineSpacing,
  }

  return (
    <div>
      <div className="mb-5 flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={onShowBengaliOnly}
          aria-pressed="true"
          className="btn-ghost !py-2 !text-xs"
        >
          {t('parallelHide')}
        </button>
        <p className="text-xs text-mut">{t('parallelNote')}</p>
      </div>

      {/* Column labels — desktop only; on mobile each pair is stacked. */}
      <div
        aria-hidden="true"
        className="mb-2 hidden grid-cols-2 gap-6 border-b border-line pb-2 text-xs font-semibold uppercase tracking-wider text-mut md:grid"
      >
        <span>{t('parallelBn')}</span>
        <span>{t('parallelEn')}</span>
      </div>

      <div style={textStyle}>
        {segments.map((seg, i) => (
          <div
            key={i}
            className="grid grid-cols-1 gap-1 border-b border-line/60 py-4 first:pt-1 md:grid-cols-2 md:gap-6"
          >
            <p className="font-serif text-justify text-readerink">{seg.bn}</p>
            <p className="text-justify text-ink2 md:pl-0">
              <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wider text-mut md:hidden">
                {t('parallelEn')}
              </span>
              {seg.en}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

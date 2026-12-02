// Quiz after finishing a book (batch 4).
//
// One question at a time, 4 option buttons, correct/wrong feedback with
// the explanation after answering, then a final score screen with the
// points earned (1 point per correct answer) and a retake button.
// The parent loads the quiz with fetchQuiz (src/lib/quizzes.ts) and
// passes it in; this card only renders it and records the attempt.
//
// Strings come from t() (src/lib/i18n.ts: quiz* keys). No emoji; styled
// with the theme tokens in
// src/index.css (bg-*, text-*, border-line, card, btn-*).

import { useState } from 'react'
import type { Quiz } from '../data/quizzes'
import { submitAttempt } from '../lib/quizzes'
import { useApp } from '../contexts/AppContext'

interface QuizCardProps {
  quiz: Quiz
  bookTitle: string
  /** Called when the quiz is finished with (score, total). */
  onFinish?: (score: number, total: number) => void
  /** Called when the user closes the card. */
  onClose?: () => void
}

export default function QuizCard({ quiz, bookTitle, onFinish, onClose }: QuizCardProps) {
  const { lang, t } = useApp()
  const tq = (key: string): string => t(key)

  const total = quiz.questions.length
  const [started, setStarted] = useState(false)
  const [idx, setIdx] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [done, setDone] = useState(false)
  const [saved, setSaved] = useState(false)

  const question = quiz.questions[idx]
  const answered = selected !== null
  const isLast = idx === total - 1

  function choose(optionIdx: number) {
    if (answered) return
    setSelected(optionIdx)
    if (optionIdx === question.answer) setScore((s) => s + 1)
  }

  function finish(finalScore: number) {
    setDone(true)
    onFinish?.(finalScore, total)
    void submitAttempt(quiz.id, quiz.bookId, finalScore, total).then((r) => {
      if (r.saved) setSaved(true)
    })
  }

  function next() {
    if (isLast) {
      finish(score)
      return
    }
    setIdx((i) => i + 1)
    setSelected(null)
  }

  function retake() {
    setIdx(0)
    setSelected(null)
    setScore(0)
    setDone(false)
    setSaved(false)
    setStarted(true)
  }

  // ---- intro ----
  if (!started) {
    return (
      <div className="card p-5 text-center">
        <h2 className="text-lg font-bold">{tq('quizTitle')}</h2>
        <p className="mt-1 text-sm text-mut">{bookTitle}</p>
        <p className="mt-3 text-sm text-ink2">{tq('quizIntro')}</p>
        <p className="mt-1 text-xs text-mut">
          {total} {tq('quizQuestion')} · {total} {tq('quizPoints')}
        </p>
        <button type="button" onClick={() => setStarted(true)} className="btn-primary mt-4 w-full">
          {tq('quizStart')}
        </button>
        {onClose && (
          <button type="button" onClick={onClose} className="btn-ghost mt-2 w-full">
            {tq('quizClose')}
          </button>
        )}
      </div>
    )
  }

  // ---- result ----
  if (done) {
    const verdict =
      score === total ? tq('quizPerfect') : score >= Math.ceil(total / 2) ? tq('quizGood') : tq('quizTryAgain')
    return (
      <div className="card p-5 text-center">
        <h2 className="text-lg font-bold">{tq('quizResult')}</h2>
        <p className="mt-1 text-sm text-mut">{bookTitle}</p>
        <div className="mt-4 text-4xl font-bold text-acc">
          {score}/{total}
        </div>
        <p className="mt-1 text-sm font-semibold">
          {score} {tq('quizPointsEarned')}
        </p>
        <p className="mt-3 text-sm text-ink2">{verdict}</p>
        {saved && <p className="mt-2 text-xs text-mut">{tq('quizSaved')}</p>}
        <button type="button" onClick={retake} className="btn-primary mt-4 w-full">
          {tq('quizRetake')}
        </button>
        {onClose && (
          <button type="button" onClick={onClose} className="btn-ghost mt-2 w-full">
            {tq('quizClose')}
          </button>
        )}
      </div>
    )
  }

  // ---- question ----
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">{tq('quizTitle')}</h2>
        <span className="shrink-0 text-sm font-semibold text-acc">
          {tq('quizQuestion')} {idx + 1}/{total}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
        <div
          className="h-full rounded-full bg-acc"
          style={{ width: `${Math.round(((idx + (answered ? 1 : 0)) / total) * 100)}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-mut">{bookTitle}</p>

      <p className="mt-4 text-[15px] font-semibold leading-relaxed">{question.q[lang]}</p>

      <div className="mt-4 space-y-2" role="group" aria-label={tq('quizQuestion')}>
        {question.options.map((opt, i) => {
          const isCorrect = i === question.answer
          const isPicked = i === selected
          let cls = 'border-line bg-input text-ink hover:border-line2'
          if (answered && isCorrect) cls = 'border-green-600 bg-green-50 text-green-800'
          else if (answered && isPicked) cls = 'border-red-400 bg-red-50 text-red-800'
          else if (answered) cls = 'border-line bg-input text-ink opacity-50'
          return (
            <button
              key={i}
              type="button"
              onClick={() => choose(i)}
              disabled={answered}
              aria-pressed={isPicked}
              className={`w-full rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors disabled:cursor-default ${cls}`}
            >
              <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-chip text-xs font-bold">
                {String.fromCharCode(65 + i)}
              </span>
              {opt[lang]}
            </button>
          )
        })}
      </div>

      {answered && (
        <div className="mt-4 rounded-xl bg-chip px-4 py-3">
          <p className="text-sm font-bold">
            {selected === question.answer ? tq('quizCorrect') : tq('quizWrong')}
          </p>
          <p className="mt-1 text-sm text-ink2">
            <span className="font-semibold">{tq('quizExplanation')}: </span>
            {question.explanation[lang]}
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={next}
        disabled={!answered}
        className="btn-primary mt-4 w-full disabled:opacity-40"
      >
        {isLast ? tq('quizSeeResult') : tq('quizNext')}
      </button>
      {onClose && (
        <button type="button" onClick={onClose} className="btn-ghost mt-2 w-full">
          {tq('quizClose')}
        </button>
      )}
    </div>
  )
}

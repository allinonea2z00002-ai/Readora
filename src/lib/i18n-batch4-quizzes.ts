// Quiz-after-finishing-a-book strings (batch 4).
//
// Partial i18n record in the same shape as src/lib/i18n.ts
// (Record<Lang, Record<string, string>>). The coordinator merges it
// into I18N in src/lib/i18n.ts — see the merge snippet in the batch-4
// integration report. Until then, QuizCard reads this file directly,
// so the card works even before the merge; DashboardPage / ReaderPage
// use t('quiz…') and need the merge.
//
// Points: 1 per correct answer; a 3-question quiz is worth 3 points.

import type { Lang } from './i18n'

export const QUIZ_I18N: Record<Lang, Record<string, string>> = {
  bn: {
    quizTitle: 'বইয়ের কুইজ',
    quizIntro: 'বইটা শেষ করেছো — এখন দেখো কতটা মনে আছে।',
    quizStart: 'কুইজ শুরু করো',
    quizQuestion: 'প্রশ্ন',
    quizCorrect: 'সঠিক!',
    quizWrong: 'ভুল উত্তর',
    quizExplanation: 'ব্যাখ্যা',
    quizNext: 'পরের প্রশ্ন',
    quizSeeResult: 'ফলাফল দেখো',
    quizResult: 'তোমার ফলাফল',
    quizScore: 'স্কোর',
    quizPoints: 'পয়েন্ট',
    quizPointsEarned: 'পয়েন্ট পেলে',
    quizRetake: 'আবার দাও',
    quizClose: 'বন্ধ করো',
    quizNoQuiz: 'এই বইয়ের কুইজ এখনো তৈরি হয়নি।',
    quizFinished: 'বই শেষ করেছো!',
    quizTryPrompt: 'কুইজ দিয়ে দেখো কতটা মনে আছে।',
    quizTotalPoints: 'কুইজ পয়েন্ট',
    quizSaved: 'ফলাফল সংরক্ষণ হয়েছে',
    quizLoginNote: 'লগইন করলে তোমার পয়েন্ট সব ডিভাইসে জমা হবে।',
    quizPerfect: 'অসাধারণ! সব উত্তর সঠিক।',
    quizGood: 'ভালো করেছো! আবার চেষ্টা করলে আরও ভালো হবে।',
    quizTryAgain: 'আবার বইটা পড়ে কুইজটা দাও।',
  },
  en: {
    quizTitle: 'Book quiz',
    quizIntro: 'You finished the book — now see how much you remember.',
    quizStart: 'Start quiz',
    quizQuestion: 'Question',
    quizCorrect: 'Correct!',
    quizWrong: 'Wrong answer',
    quizExplanation: 'Why',
    quizNext: 'Next question',
    quizSeeResult: 'See result',
    quizResult: 'Your result',
    quizScore: 'Score',
    quizPoints: 'points',
    quizPointsEarned: 'points earned',
    quizRetake: 'Retake quiz',
    quizClose: 'Close',
    quizNoQuiz: 'No quiz has been made for this book yet.',
    quizFinished: 'You finished the book!',
    quizTryPrompt: 'Take the quiz to see how much you remember.',
    quizTotalPoints: 'Quiz points',
    quizSaved: 'Result saved',
    quizLoginNote: 'Sign in to save your points across devices.',
    quizPerfect: 'Amazing! Every answer correct.',
    quizGood: 'Well done! Try again to do even better.',
    quizTryAgain: 'Read the book again and retake the quiz.',
  },
}

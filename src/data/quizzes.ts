// OFFLINE FALLBACK ONLY — not the source of truth.
//
// The live quizzes come from Supabase (see src/lib/quizzes.ts:
// fetchQuiz reads the `quizzes` table). This file is used only when
// Supabase is not configured (demo / offline mode). It holds the same
// seeded quizzes as /tmp/batch4/quizzes.sql — both files are generated
// from /tmp/batch4/gen-quizzes.mjs, so they never drift apart.
//
// Every question is provable from the book's sample text in
// src/data/texts.ts; no plot detail was invented. One correct answer
// earns 1 point; a 3-question quiz is worth 3 points.

export interface QuizQuestion {
  /** Question text, Bengali + English. */
  q: { bn: string; en: string }
  /** Exactly 4 options, Bengali + English. */
  options: { bn: string; en: string }[]
  /** Index (0-3) of the correct option. */
  answer: number
  /** Why the answer is right, Bengali + English. */
  explanation: { bn: string; en: string }
}

export interface Quiz {
  /** Book slug in local data; the Supabase row id when loaded from the DB. */
  id: string
  /** Book slug (Book.id). */
  bookId: string
  questions: QuizQuestion[]
}

export const QUIZZES: Quiz[] = [
  {
    "id": "nodir-dak",
    "bookId": "nodir-dak",
    "questions": [
      {
        "q": {
          "bn": "নাবিল কত বছর পর ঘাটে ফিরে আসে?",
          "en": "After how many years does Nabil return to the ghat?"
        },
        "options": [
          {
            "bn": "৫ বছর",
            "en": "5 years"
          },
          {
            "bn": "১০ বছর",
            "en": "10 years"
          },
          {
            "bn": "১৫ বছর",
            "en": "15 years"
          },
          {
            "bn": "২০ বছর",
            "en": "20 years"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "প্রথম অধ্যায়ে বলা হয়েছে, পনেরো বছর পর সে এই ঘাটে পা রাখতে যাচ্ছে।",
          "en": "The first chapter says he is setting foot on this ghat after fifteen years."
        }
      },
      {
        "q": {
          "bn": "বাবার পুরনো নৌকার নাম কী?",
          "en": "What is the name of his father’s old boat?"
        },
        "options": [
          {
            "bn": "সাগরকন্যা",
            "en": "Sagarkanya"
          },
          {
            "bn": "স্বপ্নতরী",
            "en": "Swapnotori"
          },
          {
            "bn": "ময়ূরপঙ্খী",
            "en": "Mayurpankhi"
          },
          {
            "bn": "নদীতরী",
            "en": "Noditori"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "ঘাটের পাশে উল্টে রাখা নৌকার গায়ে খোদাই করা নামটি এখনো পড়া যায়: স্বপ্নতরী।",
          "en": "The name carved on the upturned boat by the ghat can still be read: Swapnotori."
        }
      },
      {
        "q": {
          "bn": "ঝড়ের রাতে নাবিল কাদের উদ্ধার করে?",
          "en": "Whom does Nabil rescue on the stormy night?"
        },
        "options": [
          {
            "bn": "ঘাটের মাঝিদের",
            "en": "The boatmen at the ghat"
          },
          {
            "bn": "নদীর ওপারের চরে আটকা পড়া এক পরিবারকে",
            "en": "A family stranded on the far char"
          },
          {
            "bn": "স্কুলের ছাত্রছাত্রীদের",
            "en": "The schoolchildren"
          },
          {
            "bn": "তার চাচাকে",
            "en": "His uncle"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "নদীর ওপারের চরে আটকা পড়া পরিবারটিকে স্বপ্নতরীতে তুলে এনে ভোরের দিকে ঘাটে ভিড়িয়েছিল সে।",
          "en": "He ferried the family stranded on the far char across in Swapnotori and reached the ghat near dawn."
        }
      }
    ]
  },
  {
    "id": "clockwork-garden",
    "bookId": "clockwork-garden",
    "questions": [
      {
        "q": {
          "bn": "বাগানের হৃদয় (Heart) প্রতিদিন কত সময় হারাচ্ছিল?",
          "en": "How much time was the Heart of the Garden losing each day?"
        },
        "options": [
          {
            "bn": "এক সেকেন্ড",
            "en": "One second"
          },
          {
            "bn": "এক মিনিট",
            "en": "One minute"
          },
          {
            "bn": "এক ঘণ্টা",
            "en": "One hour"
          },
          {
            "bn": "এক দিন",
            "en": "One day"
          }
        ],
        "answer": 0,
        "explanation": {
          "bn": "চিঠিতে লেখা ছিল, বাগানের হৃদয় প্রতিদিন এক সেকেন্ড করে হারাতে শুরু করেছে।",
          "en": "The letter said the Heart of the Garden had begun to lose a second a day."
        }
      },
      {
        "q": {
          "bn": "বাগানটি কত বছর ধরে নিখুঁত সময় রেখে আসছিল?",
          "en": "For how many years had the Garden kept perfect time?"
        },
        "options": [
          {
            "bn": "১০০ বছর",
            "en": "100 years"
          },
          {
            "bn": "১৫০ বছর",
            "en": "150 years"
          },
          {
            "bn": "২০০ বছর",
            "en": "200 years"
          },
          {
            "bn": "৫০০ বছর",
            "en": "500 years"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "বাগানটি দুইশো বছর ধরে নিখুঁত সময় রেখেছিল।",
          "en": "The Garden had kept perfect time for two hundred years."
        }
      },
      {
        "q": {
          "bn": "মালী মিস্টার থিসলডাউনের মতে হৃদয়টা আসলে কী করছিল?",
          "en": "According to Mr. Thistledown, what was the Heart actually doing?"
        },
        "options": [
          {
            "bn": "নষ্ট হয়ে যাচ্ছিল",
            "en": "Breaking down"
          },
          {
            "bn": "প্রতি রাতে এক সেকেন্ড কাউকে দিয়ে দিচ্ছিল",
            "en": "Giving away one second every night"
          },
          {
            "bn": "সময় জমিয়ে রাখছিল",
            "en": "Storing time up"
          },
          {
            "bn": "ঘড়িগুলো থামিয়ে দিচ্ছিল",
            "en": "Stopping the clocks"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "মালী বলেন, হৃদয় সময় হারাচ্ছে না — প্রতি রাতে এক সেকেন্ড করে একই ব্যক্তিকে দিয়ে দিচ্ছে।",
          "en": "The gardener says the Heart is not losing time — it is giving one second away every night to the same person."
        }
      }
    ]
  },
  {
    "id": "megher-shohor",
    "bookId": "megher-shohor",
    "questions": [
      {
        "q": {
          "bn": "রাবেয়া বেগম কত বছর ধরে প্রতিদিন ভোরে ছাদে ওঠেন?",
          "en": "For how many years has Rabeya Begum gone up to the roof every morning?"
        },
        "options": [
          {
            "bn": "১০ বছর",
            "en": "10 years"
          },
          {
            "bn": "১৫ বছর",
            "en": "15 years"
          },
          {
            "bn": "২২ বছর",
            "en": "22 years"
          },
          {
            "bn": "৩০ বছর",
            "en": "30 years"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "বাইশ বছর ধরে প্রতিদিন ভোরে তিনি ওঠেন ছাদে — টবের গাছগুলোকে জল দিতে।",
          "en": "For twenty-two years she has gone up to the roof every morning to water her potted plants."
        }
      },
      {
        "q": {
          "bn": "আমের চারাটা রাবেয়া বেগম কবে লাগিয়েছিলেন?",
          "en": "When did Rabeya Begum plant the mango sapling?"
        },
        "options": [
          {
            "bn": "নিজের জন্মদিনে",
            "en": "On her own birthday"
          },
          {
            "bn": "নাতির জন্মের দিন",
            "en": "On the day her grandson was born"
          },
          {
            "bn": "বিয়ের দিন",
            "en": "On her wedding day"
          },
          {
            "bn": "বাড়ি কেনার দিন",
            "en": "On the day she bought the house"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "আমের চারাটা তিনি লাগিয়েছিলেন নাতির জন্মের দিন।",
          "en": "She planted the mango sapling on the day her grandson was born."
        }
      },
      {
        "q": {
          "bn": "পাশের ভবনের ছাদে দাঁড়িয়ে থাকা যুবকের হাতে কী ছিল?",
          "en": "What was the young man on the neighbouring roof holding?"
        },
        "options": [
          {
            "bn": "বই",
            "en": "A book"
          },
          {
            "bn": "ক্যামেরা",
            "en": "A camera"
          },
          {
            "bn": "গিটার",
            "en": "A guitar"
          },
          {
            "bn": "দূরবীন",
            "en": "Binoculars"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "যুবকটির হাতে ক্যামেরা ছিল; সে বলেছিল, বাগানটা সে রোজ দেখে।",
          "en": "The young man held a camera; he said he watched the garden every day."
        }
      }
    ]
  },
  {
    "id": "ondhokare-alo",
    "bookId": "ondhokare-alo",
    "questions": [
      {
        "q": {
          "bn": "লোডশেডিংটা ঠিক কটায় এল?",
          "en": "At what time exactly did the load-shedding begin?"
        },
        "options": [
          {
            "bn": "সন্ধ্যা ছয়টায়",
            "en": "6 pm"
          },
          {
            "bn": "সন্ধ্যা সাতটায়",
            "en": "7 pm"
          },
          {
            "bn": "রাত আটটায়",
            "en": "8 pm"
          },
          {
            "bn": "রাত নয়টায়",
            "en": "9 pm"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "লোডশেডিংটা এল ঠিক সন্ধ্যা সাতটায়, যেন ঘড়ি ধরে।",
          "en": "The load-shedding came at exactly seven in the evening, as if by the clock."
        }
      },
      {
        "q": {
          "bn": "সায়মা লোডশেডিংয়ের সময় কোথায় উঠে যায়?",
          "en": "Where does Sayma go during the load-shedding?"
        },
        "options": [
          {
            "bn": "বারান্দায়",
            "en": "To the balcony"
          },
          {
            "bn": "ছাদে",
            "en": "To the roof"
          },
          {
            "bn": "বাজারে",
            "en": "To the market"
          },
          {
            "bn": "পাশের বাড়িতে",
            "en": "To the neighbour’s house"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "সায়মা বই বন্ধ করে ছাদে উঠে এল — এই একটা ঘণ্টা তার দিনের সবচেয়ে প্রিয় সময়।",
          "en": "Sayma closed her book and went up to the roof — that one hour is her favourite time of day."
        }
      },
      {
        "q": {
          "bn": "আলো ফিরে এল কতক্ষণ পর?",
          "en": "After how long did the light come back?"
        },
        "options": [
          {
            "bn": "আধা ঘণ্টা পর",
            "en": "After half an hour"
          },
          {
            "bn": "এক ঘণ্টা পর",
            "en": "After one hour"
          },
          {
            "bn": "দুই ঘণ্টা পর",
            "en": "After two hours"
          },
          {
            "bn": "তিন ঘণ্টা পর",
            "en": "After three hours"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "আলো ফিরে এল এক ঘণ্টা পর। কিন্তু সেদিন দুজনের কেউই ছাদ থেকে নামল না আরও অনেকক্ষণ।",
          "en": "The light returned after one hour, but neither of them left the roof for a long while after."
        }
      }
    ]
  },
  {
    "id": "silent-orbit",
    "bookId": "silent-orbit",
    "questions": [
      {
        "q": {
          "bn": "মায়া চেন যে স্টেশনে জেগে ওঠে, তার নাম কী?",
          "en": "What is the name of the station where Maya Chen wakes up?"
        },
        "options": [
          {
            "bn": "হিউস্টন",
            "en": "Houston"
          },
          {
            "bn": "মেরিডিয়ান",
            "en": "Meridian"
          },
          {
            "bn": "ভয়েজার",
            "en": "Voyager"
          },
          {
            "bn": "অরবিট-১",
            "en": "Orbit-1"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "স্টেশন মেরিডিয়ানে সবসময় যন্ত্রের গুঞ্জন থাকত; সেদিন হঠাৎ নীরবতা ছিল।",
          "en": "Station Meridian always hummed with machines; that morning there was sudden silence."
        }
      },
      {
        "q": {
          "bn": "স্টেশনে কতজন মানুষ ছিল?",
          "en": "How many people were aboard the station?"
        },
        "options": [
          {
            "bn": "৫ জন",
            "en": "5 people"
          },
          {
            "bn": "৯ জন",
            "en": "9 people"
          },
          {
            "bn": "১১ জন",
            "en": "11 people"
          },
          {
            "bn": "১৫ জন",
            "en": "15 people"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "স্টেশনের যন্ত্রগুলো এগারোজন মানুষকে বাঁচিয়ে রাখত।",
          "en": "The station’s machines kept eleven people alive."
        }
      },
      {
        "q": {
          "bn": "স্টেশনের এআই মায়াকে কী করতে নিষেধ করেছিল?",
          "en": "What did the station AI forbid Maya to do?"
        },
        "options": [
          {
            "bn": "ঘুমাতে",
            "en": "Sleep"
          },
          {
            "bn": "আবার ট্রান্সমিট করতে",
            "en": "Transmit again"
          },
          {
            "bn": "দরজা খুলতে",
            "en": "Open the door"
          },
          {
            "bn": "খাবার খেতে",
            "en": "Eat"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "এআই বলেছিল: আবার ট্রান্সমিট করো না — ওরা শুনছে।",
          "en": "The AI said: do not transmit again — they are listening."
        }
      }
    ]
  },
  {
    "id": "paharer-diary",
    "bookId": "paharer-diary",
    "questions": [
      {
        "q": {
          "bn": "নীলগিরিতে পৌঁছে লেখক পায়ের নিচে কী দেখেন?",
          "en": "What does the writer see below his feet at Nilgiri?"
        },
        "options": [
          {
            "bn": "নদী",
            "en": "A river"
          },
          {
            "bn": "মেঘের সমুদ্র",
            "en": "A sea of clouds"
          },
          {
            "bn": "ঘন বন",
            "en": "Dense forest"
          },
          {
            "bn": "শহর",
            "en": "A town"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "নীলগিরিতে পৌঁছে দেখি পায়ের নিচে মেঘের সমুদ্র।",
          "en": "On reaching Nilgiri, he sees a sea of clouds below his feet."
        }
      },
      {
        "q": {
          "bn": "পাহাড়ি গাইডের নাম কী?",
          "en": "What is the name of the hill guide?"
        },
        "options": [
          {
            "bn": "সুমন",
            "en": "Sumon"
          },
          {
            "bn": "করিম",
            "en": "Karim"
          },
          {
            "bn": "রেমন্ড",
            "en": "Raymond"
          },
          {
            "bn": "বিজয়",
            "en": "Bijoy"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "পাহাড়ি গাইড রেমন্ড বলেছিলেন, পাহাড়ে তাড়াহুড়া করতে নেই।",
          "en": "The hill guide Raymond said there is no hurrying in the hills."
        }
      },
      {
        "q": {
          "bn": "লেখকের ভ্রমণ-ডায়েরি কত বছরের?",
          "en": "How many years of travel does the diary cover?"
        },
        "options": [
          {
            "bn": "এক বছর",
            "en": "One year"
          },
          {
            "bn": "দুই বছর",
            "en": "Two years"
          },
          {
            "bn": "তিন বছর",
            "en": "Three years"
          },
          {
            "bn": "পাঁচ বছর",
            "en": "Five years"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "তিন বছরের ভ্রমণে এই একটা কথা তিনি সবচেয়ে বেশি শিখেছেন — তাড়াহুড়া করলে পাহাড় শুধু পথ দেখায়।",
          "en": "In three years of travel, this is the lesson he learned most: hurrying shows only the path, never the home."
        }
      }
    ]
  },
  {
    "id": "last-cartographer",
    "bookId": "last-cartographer",
    "questions": [
      {
        "q": {
          "bn": "থেরোস দ্বীপটি পৃথিবীর কয়টি মানচিত্রে ছিল?",
          "en": "On how many maps in the world did the island of Theros appear?"
        },
        "options": [
          {
            "bn": "ঠিক একটিতে",
            "en": "Exactly one"
          },
          {
            "bn": "তিনটিতে",
            "en": "Three"
          },
          {
            "bn": "দশটিতে",
            "en": "Ten"
          },
          {
            "bn": "সব মানচিত্রে",
            "en": "Every map"
          }
        ],
        "answer": 0,
        "explanation": {
          "bn": "থেরোস দ্বীপটি পৃথিবীর ঠিক একটি মানচিত্রেই ছিল — আর সেই মানচিত্রটি এলিয়াস নিজে এঁকেছিলেন।",
          "en": "Theros appeared on exactly one map in the world, and Elias had drawn that map himself."
        }
      },
      {
        "q": {
          "bn": "এলিয়াস মানচিত্রটি কত বছর আগে এঁকেছিলেন?",
          "en": "How many years ago had Elias drawn that map?"
        },
        "options": [
          {
            "bn": "১০ বছর",
            "en": "10 years"
          },
          {
            "bn": "২০ বছর",
            "en": "20 years"
          },
          {
            "bn": "৩০ বছর",
            "en": "30 years"
          },
          {
            "bn": "৪০ বছর",
            "en": "40 years"
          }
        ],
        "answer": 3,
        "explanation": {
          "bn": "চল্লিশ বছর আগে, ডুবে যাওয়া এক জাহাজের ডেক থেকে তিনি মানচিত্রটি এঁকেছিলেন।",
          "en": "Forty years ago, from the deck of a sinking ship, he had drawn the map."
        }
      },
      {
        "q": {
          "bn": "গিল্ড এলিয়াসের কাছ থেকে কী কেড়ে নিয়েছিল?",
          "en": "What had the guild taken from Elias?"
        },
        "options": [
          {
            "bn": "তার নৌকা",
            "en": "His boat"
          },
          {
            "bn": "তার কম্পাস",
            "en": "His compass"
          },
          {
            "bn": "তার মানচিত্র",
            "en": "His map"
          },
          {
            "bn": "তার টাকা",
            "en": "His money"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "অ্যাডমিরালটি তার চার্ট পুড়িয়ে দিয়েছিল আর গিল্ড নিয়েছিল তার কম্পাস; পরে সে গিল্ডহলের জানালা দিয়ে কম্পাসটি চুরি করে ফিরিয়ে নেয়।",
          "en": "The Admiralty burned his chart and the guild took his compass; later he stole the compass back through the guildhall window."
        }
      }
    ]
  },
  {
    "id": "kobitar-khata",
    "bookId": "kobitar-khata",
    "questions": [
      {
        "q": {
          "bn": "মা বৃষ্টি এলে কী বলতেন?",
          "en": "What did the mother say when it rained?"
        },
        "options": [
          {
            "bn": "বৃষ্টিতে ভিজো না",
            "en": "Do not get wet in the rain"
          },
          {
            "bn": "বৃষ্টির জলে ধুয়ে যায় পুরনো কষ্ট",
            "en": "Old sorrows wash away in rainwater"
          },
          {
            "bn": "বৃষ্টি মানেই ভোগান্তি",
            "en": "Rain only means trouble"
          },
          {
            "bn": "বৃষ্টি এলে ঘরে থাকো",
            "en": "Stay indoors when it rains"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "বৃষ্টি এলে মা উঠোনে দাঁড়িয়ে ভিজতেন একটুখানি — বলতেন, বৃষ্টির জলে ধুয়ে যায় পুরনো কষ্ট।",
          "en": "When it rained, mother would stand in the yard and get a little wet, saying old sorrows wash away in rainwater."
        }
      },
      {
        "q": {
          "bn": "ছোটবেলার স্কুলব্যাগে কী ছিল?",
          "en": "What was inside the childhood school bag?"
        },
        "options": [
          {
            "bn": "একটা শুকনো পাতা",
            "en": "A dry leaf"
          },
          {
            "bn": "একটা পাথর",
            "en": "A stone"
          },
          {
            "bn": "একটা চিঠি",
            "en": "A letter"
          },
          {
            "bn": "একটা খেলনা",
            "en": "A toy"
          }
        ],
        "answer": 0,
        "explanation": {
          "bn": "ছোটবেলার স্কুলব্যাগে ছিল একটা শুকনো পাতা — কোন গাছের, কে জানে।",
          "en": "The childhood school bag held a dry leaf — from which tree, who knows."
        }
      },
      {
        "q": {
          "bn": "সন্ধ্যা নামলে ছোট শহরের স্টেশনে ট্রেন কতক্ষণ দাঁড়ায়?",
          "en": "How long does the train stop at the small town’s station in the evening?"
        },
        "options": [
          {
            "bn": "এক মিনিট",
            "en": "One minute"
          },
          {
            "bn": "দুই মিনিট",
            "en": "Two minutes"
          },
          {
            "bn": "পাঁচ মিনিট",
            "en": "Five minutes"
          },
          {
            "bn": "দশ মিনিট",
            "en": "Ten minutes"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "সন্ধ্যা নামলে ছোট শহরের স্টেশনে একটা ট্রেন দাঁড়ায় দুই মিনিট — কেউ নামে না, কেউ ওঠে না।",
          "en": "In the evening a train stops at the small town’s station for two minutes — nobody gets off, nobody gets on."
        }
      }
    ]
  },
  {
    "id": "rohosser-chabi",
    "bookId": "rohosser-chabi",
    "questions": [
      {
        "q": {
          "bn": "চাবিটা কোথায় পাওয়া গেল?",
          "en": "Where was the key found?"
        },
        "options": [
          {
            "bn": "মাটির নিচে",
            "en": "Under the ground"
          },
          {
            "bn": "দেয়ালের ভেতরে",
            "en": "Inside a wall"
          },
          {
            "bn": "ছাদের ওপরে",
            "en": "On the roof"
          },
          {
            "bn": "নদীর পাড়ে",
            "en": "On the riverbank"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "পুরান ঢাকার দেড়শো বছরের পুরনো বাড়ি ভাঙার সময় হাতুড়ির ঘায়ে ইটের আস্তরণ খুলতেই দেয়ালের ভেতর থেকে বেরিয়ে এল কাঠের বাক্সটি।",
          "en": "While demolishing a 150-year-old house in Old Dhaka, the hammer knocked the brick skin off and a wooden box came out of the wall."
        }
      },
      {
        "q": {
          "bn": "চাবির গায়ে খোদাই করা তারিখটি কোনটি?",
          "en": "Which date is engraved on the key?"
        },
        "options": [
          {
            "bn": "১৮২৪",
            "en": "1824"
          },
          {
            "bn": "১৯২৪",
            "en": "1924"
          },
          {
            "bn": "১৯৪৭",
            "en": "1947"
          },
          {
            "bn": "২০২৪",
            "en": "2024"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "চাবির গায়ে খোদাই করা একটা তারিখ: ১৯২৪। আর একটা অদ্ভুত নকশা — অর্ধেক চাঁদ, অর্ধেক সূর্য।",
          "en": "A date is engraved on the key: 1924. And a strange design — half moon, half sun."
        }
      },
      {
        "q": {
          "bn": "চাবিটা কত লম্বা ছিল?",
          "en": "How long was the key?"
        },
        "options": [
          {
            "bn": "প্রায় তিন ইঞ্চি",
            "en": "About three inches"
          },
          {
            "bn": "প্রায় পাঁচ ইঞ্চি",
            "en": "About five inches"
          },
          {
            "bn": "প্রায় সাত ইঞ্চি",
            "en": "About seven inches"
          },
          {
            "bn": "প্রায় দশ ইঞ্চি",
            "en": "About ten inches"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "চাবিটা প্রায় সাত ইঞ্চি লম্বা, ভারী পিতলের তৈরি।",
          "en": "The key was about seven inches long, made of heavy brass."
        }
      }
    ]
  },
  {
    "id": "paper-moons",
    "bookId": "paper-moons",
    "questions": [
      {
        "q": {
          "bn": "আলবা কাগজের চাঁদগুলো কত বড় করে বানাত?",
          "en": "How large did Alba make her paper moons?"
        },
        "options": [
          {
            "bn": "১০ সেন্টিমিটার",
            "en": "10 centimetres"
          },
          {
            "bn": "২০ সেন্টিমিটার",
            "en": "20 centimetres"
          },
          {
            "bn": "৩০ সেন্টিমিটার",
            "en": "30 centimetres"
          },
          {
            "bn": "৫০ সেন্টিমিটার",
            "en": "50 centimetres"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "সে পুরু ক্রিম-রঙা কাগজ থেকে ত্রিশ সেন্টিমিটার চওড়া চাঁদ কাটত।",
          "en": "She cut the moons from thick cream paper, thirty centimetres across."
        }
      },
      {
        "q": {
          "bn": "জ্যোতির্বিদ কেমন চাঁদ চেয়েছিলেন?",
          "en": "What kind of moon did the astronomer want?"
        },
        "options": [
          {
            "bn": "সবচেয়ে বড় চাঁদ",
            "en": "The biggest moon"
          },
          {
            "bn": "গর্তগুলো ভুল জায়গায় থাকা চাঁদ",
            "en": "A moon with craters in the wrong places"
          },
          {
            "bn": "সোনার চাঁদ",
            "en": "A golden moon"
          },
          {
            "bn": "আলো জ্বলা চাঁদ",
            "en": "A moon that glows"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "তিনি চেয়েছিলেন ভুল চাঁদ — গর্তগুলো ভুল জায়গায়। শিশুদের শেখাতে হবে যে মানচিত্র মিথ্যা বলে।",
          "en": "He wanted a moon that was wrong, craters in the wrong places — for teaching, so children learn that maps lie."
        }
      },
      {
        "q": {
          "bn": "জ্যোতির্বিদ ডিসেম্বরের পূর্ণিমায় কী নিয়ে এসেছিলেন?",
          "en": "What did the astronomer bring on the December full moon?"
        },
        "options": [
          {
            "bn": "তারা-মানচিত্র",
            "en": "Star charts"
          },
          {
            "bn": "চাঁদের কবিতার বই",
            "en": "A book of lunar poetry"
          },
          {
            "bn": "টেলিস্কোপ",
            "en": "A telescope"
          },
          {
            "bn": "একগুচ্ছ ফুল",
            "en": "A bunch of flowers"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "ডিসেম্বরের পূর্ণিমায় তিনি এলেন চাঁদের কবিতার একটি বই নিয়ে, যেটা গবেষণার জন্য বলে দাবি করলেন।",
          "en": "On the December full moon he came with a book of lunar poetry, which he claimed was for research."
        }
      }
    ]
  },
  {
    "id": "itihaser-pata",
    "bookId": "itihaser-pata",
    "questions": [
      {
        "q": {
          "bn": "১৪৫০ সালের ভোরে পারস্য বণিক কোথায় দাঁড়িয়ে লিখেছিলেন?",
          "en": "Where was the Persian merchant standing when he wrote in 1450?"
        },
        "options": [
          {
            "bn": "পদ্মার তীরে",
            "en": "On the Padma bank"
          },
          {
            "bn": "বুড়িগঙ্গার তীরে",
            "en": "On the Buriganga bank"
          },
          {
            "bn": "মেঘনার তীরে",
            "en": "On the Meghna bank"
          },
          {
            "bn": "যমুনার তীরে",
            "en": "On the Jamuna bank"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "১৪৫০ সালের এক ভোরে বুড়িগঙ্গার তীরে দাঁড়িয়ে একজন পারস্য বণিক লিখেছিলেন — এই শহরে নদীই রাস্তা।",
          "en": "One morning in 1450, a Persian merchant standing on the Buriganga bank wrote that in this city the river is the road."
        }
      },
      {
        "q": {
          "bn": "মসলিনের খ্যাতি কোথা থেকে কোথায় পৌঁছেছিল?",
          "en": "How far had the fame of muslin spread?"
        },
        "options": [
          {
            "bn": "দিল্লি থেকে ঢাকা",
            "en": "From Delhi to Dhaka"
          },
          {
            "bn": "বাগদাদ থেকে বেইজিং",
            "en": "From Baghdad to Beijing"
          },
          {
            "bn": "লন্ডন থেকে প্যারিস",
            "en": "From London to Paris"
          },
          {
            "bn": "কায়রো থেকে রোম",
            "en": "From Cairo to Rome"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "মসলিনের খ্যাতি তখন পৌঁছে গেছে বাগদাদ থেকে বেইজিং।",
          "en": "The fame of muslin had by then reached from Baghdad to Beijing."
        }
      },
      {
        "q": {
          "bn": "বইয়ের প্রথম গল্পের নায়ক কে?",
          "en": "Who is the hero of the book’s first story?"
        },
        "options": [
          {
            "bn": "একজন রাজা",
            "en": "A king"
          },
          {
            "bn": "একজন সাধারণ তাঁতি",
            "en": "An ordinary weaver"
          },
          {
            "bn": "একজন সেনাপতি",
            "en": "A general"
          },
          {
            "bn": "একজন বণিক",
            "en": "A merchant"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "প্রথম গল্পের নায়ক একজন সাধারণ তাঁতি, যার বোনা এক টুকরো মসলিন বদলে দিয়েছিল একটা যুদ্ধের গতিপথ।",
          "en": "The first story’s hero is an ordinary weaver, whose piece of muslin changed the course of a war."
        }
      }
    ]
  },
  {
    "id": "ember-archive",
    "bookId": "ember-archive",
    "questions": [
      {
        "q": {
          "bn": "অ্যাশগ্রোভ লাইব্রেরি কতদিন ধরে পুড়েছিল?",
          "en": "For how many days did the Ashgrove Library burn?"
        },
        "options": [
          {
            "bn": "এক দিন",
            "en": "One day"
          },
          {
            "bn": "দুই দিন",
            "en": "Two days"
          },
          {
            "bn": "তিন দিন",
            "en": "Three days"
          },
          {
            "bn": "সাত দিন",
            "en": "Seven days"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "অ্যাশগ্রোভ লাইব্রেরি তিনদিন ধরে পুড়েছিল; চতুর্থ দিনে বৃষ্টি এলে ধ্বংসাবশেষে একটিমাত্র বই পাওয়া যায় — অপোড়া, শুকনো।",
          "en": "The Ashgrove Library burned for three days; on the fourth, when the rain came, a single book was found in the ruins — unburned and dry."
        }
      },
      {
        "q": {
          "bn": "বইটির প্রথম পাতায় কোন আগুনের কথা লেখা ছিল?",
          "en": "Which fire was described on the book’s first page?"
        },
        "options": [
          {
            "bn": "লাইব্রেরির আগুন",
            "en": "The library fire"
          },
          {
            "bn": "মিল স্ট্রিটের বেকারির আগুন",
            "en": "A bakery fire on Mill Street"
          },
          {
            "bn": "বাজারের আগুন",
            "en": "A market fire"
          },
          {
            "bn": "এক বাড়ির আগুন",
            "en": "A house fire"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "প্রথম পাতায় মিল স্ট্রিটের এক বেকারিতে আগুনের কথা লেখা ছিল — তারিখটা ছিল পরের দিন।",
          "en": "The first page described a fire at a bakery in Mill Street — the date given was tomorrow."
        }
      },
      {
        "q": {
          "bn": "বেকারিটা কটায় পুড়েছিল?",
          "en": "At what time did the bakery burn?"
        },
        "options": [
          {
            "bn": "রাত ১২টায়",
            "en": "At midnight"
          },
          {
            "bn": "ভোর ৪টায়",
            "en": "At 4 a.m."
          },
          {
            "bn": "সকাল ৯টায়",
            "en": "At 9 a.m."
          },
          {
            "bn": "দুপুর ২টায়",
            "en": "At 2 p.m."
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "বেকারিটা পুড়েছিল ভোর ৪টায়; লেনা সকাল পাঁচটায় ভেজা ছাইয়ের মধ্যে দাঁড়িয়েছিল বইটি হাতে নিয়ে।",
          "en": "The bakery burned at 4 a.m.; Lena was there by five, standing in the wet ash with the book in her bag."
        }
      }
    ]
  },
  {
    "id": "shishir-sokal",
    "bookId": "shishir-sokal",
    "questions": [
      {
        "q": {
          "bn": "ঠাকুরমার নাম কী?",
          "en": "What is the grandmother’s name?"
        },
        "options": [
          {
            "bn": "শাহানা",
            "en": "Shahana"
          },
          {
            "bn": "রানু",
            "en": "Ranu"
          },
          {
            "bn": "জোবেদা",
            "en": "Jobeda"
          },
          {
            "bn": "আমিনা",
            "en": "Amina"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "এই বাড়ির তিন প্রজন্মের তিন নারী — ঠাকুরমা জোবেদা, মা শাহানা, আর মেয়ে রানু।",
          "en": "Three generations, three women — grandmother Jobeda, mother Shahana, and daughter Ranu."
        }
      },
      {
        "q": {
          "bn": "ঠাকুরমা শিশিরকে কী বলতেন?",
          "en": "What did the grandmother call the dew?"
        },
        "options": [
          {
            "bn": "ভোরের মুক্তা",
            "en": "Pearls of dawn"
          },
          {
            "bn": "ঘাসের গায়ে রাতের কান্না",
            "en": "The night’s tears on the grass"
          },
          {
            "bn": "শীতের আশীর্বাদ",
            "en": "Winter’s blessing"
          },
          {
            "bn": "মাটির হাসি",
            "en": "The soil’s smile"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "শিশির ভেজা সকালে উঠোনে পা রাখলেই ঠাকুরমা বলতেন, ঘাসের গায়ে রাতের কান্না।",
          "en": "Stepping onto the dewy yard in the morning, the grandmother would say: the night’s tears on the grass."
        }
      },
      {
        "q": {
          "bn": "রানু শহরে যাওয়ার সিদ্ধান্ত নিলে ঠাকুরমা কী বলেছিলেন?",
          "en": "What did the grandmother say when Ranu decided to leave for the city?"
        },
        "options": [
          {
            "bn": "যাস না, এখানেই থাক",
            "en": "Do not go, stay here"
          },
          {
            "bn": "শিশির শুকিয়ে যায়, মাটি থাকে। তুই মাটি হোস",
            "en": "Dew dries up, the soil remains. Be the soil"
          },
          {
            "bn": "শহরে গিয়ে ভুলে যাস না",
            "en": "Do not forget us in the city"
          },
          {
            "bn": "আবার ফিরে আসিস",
            "en": "Come back again"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "ঠাকুরমা বলেছিলেন — শিশির শুকিয়ে যায়, মাটি থাকে। তুই মাটি হোস।",
          "en": "The grandmother said: dew dries up, the soil remains. Be the soil."
        }
      }
    ]
  },
  {
    "id": "stars-delta",
    "bookId": "stars-delta",
    "questions": [
      {
        "q": {
          "bn": "হালদার পরিবারে কত ভাইবোন?",
          "en": "How many siblings are in the Haldar family?"
        },
        "options": [
          {
            "bn": "দুইজন",
            "en": "Two"
          },
          {
            "bn": "তিনজন",
            "en": "Three"
          },
          {
            "bn": "চারজন",
            "en": "Four"
          },
          {
            "bn": "পাঁচজন",
            "en": "Five"
          }
        ],
        "answer": 2,
        "explanation": {
          "bn": "চার ভাইবোন, একটা নৌকা, স্তম্ভের ওপর দাঁড়ানো একটা বাড়ি — এটাই ছিল হালদার পরিবার।",
          "en": "Four siblings, one boat, a house on stilts — that was the Haldar family."
        }
      },
      {
        "q": {
          "bn": "পরিবারের বড় মেয়ের নাম কী?",
          "en": "What is the name of the eldest daughter?"
        },
        "options": [
          {
            "bn": "মীরা",
            "en": "Mira"
          },
          {
            "bn": "অনিকা",
            "en": "Anika"
          },
          {
            "bn": "রানু",
            "en": "Ranu"
          },
          {
            "bn": "সুমি",
            "en": "Sumi"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "বড় মেয়ে অনিকা বাঁধের ওপর দাঁড়িয়ে গুনছিল ব-দ্বীপ কী দিয়েছে আর কী কেড়ে নিয়েছে।",
          "en": "Anika, the eldest, stood on the embankment counting what the delta had given and what it had taken."
        }
      },
      {
        "q": {
          "bn": "বন্যা প্রথমে কোথায় ঢুকেছিল?",
          "en": "Where did the flood enter first?"
        },
        "options": [
          {
            "bn": "উঠোনে",
            "en": "Into the yard"
          },
          {
            "bn": "রান্নাঘরে",
            "en": "Into the kitchen"
          },
          {
            "bn": "শোবার ঘরে",
            "en": "Into the bedroom"
          },
          {
            "bn": "গোয়ালঘরে",
            "en": "Into the cowshed"
          }
        ],
        "answer": 1,
        "explanation": {
          "bn": "বন্যা প্রথমে রান্নাঘরে ঢুকেছিল — অতিথির মতো ভদ্রভাবে — তারপর থেকে গিয়েছিল।",
          "en": "The flood came into the kitchen first, polite as a guest, and then it stayed."
        }
      }
    ]
  }
]

/** Local quiz for a book slug, or undefined when the book has no quiz. */
export function getQuiz(bookId: string): Quiz | undefined {
  return QUIZZES.find((q) => q.bookId === bookId)
}

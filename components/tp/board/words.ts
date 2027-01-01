import type { PlainWords } from '../../wo/coaches/board/pick';

/** What the leaderboard says to a coach. The order only: no reason, and nothing about anybody who is not in it. */
export const boardWords = (ar: boolean): PlainWords =>
  ar
    ? {
        hint: 'اضغط على أي مركز وشوف مين قبله ومين بعده',
        noNames: 'مفيش أسماء تظهر في الشهر ده',
        noMonthWhy: 'أول ما شهر يتنشر، هتلاقي ترتيبه هنا.',
      }
    : {
        hint: 'Press a place to see who is before and after it',
        noNames: 'No names to show this month',
        noMonthWhy: 'As soon as one is, its order shows here.',
      };

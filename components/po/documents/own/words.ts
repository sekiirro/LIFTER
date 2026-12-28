/** What the upload says. Every problem says what to do next. */
import type { Locale } from '../../../../lib/design/preferences';
import type {
  Problem,
  ProblemCode,
} from '../../../../lib/documents/own-design';
import type { ArtworkRole } from '../../../../lib/documents/types';

type Say = (p: Problem) => string;
const EN = {
  title: 'Your own pages',
  lead: 'Upload a PDF of empty pages. LIFTER sets every plan in the space they leave.',
  role: {
    cover: 'Cover',
    opening: 'Start of a day',
    inside: 'Inside page',
    last: 'Last page',
  } satisfies Record<ArtworkRole, string>,
  optional: 'If you like',
  again: 'Repeats as often as the plan needs',
  rules: [
    '2 to 4 pages, in this order',
    'Three wide to five high, such as 120 × 200 mm or 1080 × 1800 pixels',
    'No plan, name or page number on them. LIFTER writes those',
    'PDF up to 8 MB, fonts embedded',
  ],
  choose: 'Choose a PDF',
  other: 'Choose another PDF',
  drop: 'Drop the PDF here',
  reading: 'Drawing the pages…',
  space: 'The lines show where a plan will stand.',
  use: (kind: string) => `Add and use for ${kind}`,
  kind: { nutrition: 'nutrition', workout: 'training' },
  sending: (n: number, of: number) => `Sending ${n} of ${of}…`,
  lost: 'It didn’t get there. Nothing was changed. Try again.',
  cannot:
    'This browser couldn’t open the file. Try again, or use Chrome, Edge, Firefox or Safari.',
  close: 'Close',
  menu: {
    first: 'Use your own PDF pages',
    next: 'Upload another PDF',
    file: 'Download the uploaded PDF',
    away: (f: string) => `Put away ${f}`,
  },
  away: {
    ok: 'Put away. The uploaded file stays kept.',
    in_use: 'This design is in the draft or live. Choose another one first.',
    failed: 'It wasn’t put away. Try again.',
  },
  problem: {
    'not-pdf': () =>
      'This isn’t a PDF. Export the design as PDF and choose that file.',
    'too-big': (p) =>
      `The file is ${p.a} MB, and the most is 8 MB. Export it with pictures at 300 dpi.`,
    broken: () =>
      'The file is damaged or not complete. Export it again and choose the new one.',
    locked: () => 'The file is protected. Export it without a password.',
    pages: (p) =>
      `The file has ${p.a} ${p.a === 1 ? 'page' : 'pages'}. Export 2, 3 or 4 pages.`,
    shape: (p) =>
      `Page ${p.page} is ${p.a} × ${p.b} mm. Every page has to be three wide to five high, such as 120 × 200 mm.`,
    script: () =>
      'The file can start a script or a program. Export it as a plain PDF for print.',
    attached: () =>
      'Another file is hidden inside this PDF. Export it without attachments.',
    outside: () =>
      'A picture isn’t in the file but on the internet. Embed it and export again.',
    font: (p) =>
      `Page ${p.page}: the font ${p.a || ''} isn’t in the file. Embed the fonts, or turn the words into shapes.`.replace(
        'font  isn',
        'font isn',
      ),
    giant: (p) =>
      `A picture is ${p.a} × ${p.b} pixels. 2,000 × 3,300 is enough for a whole page.`,
    slow: () =>
      'The design takes too long to draw. Flatten its effects and export it again.',
    busy: (p) =>
      `Page ${p.page} leaves ${p.a} mm empty, and a plan needs ${p.b} mm. Move drawings and words out of its middle.`,
    contrast: (p) =>
      `Words would be hard to read on page ${p.page}. Make its empty space clearly lighter or darker.`,
    links: () =>
      'Links in the design won’t work in the book. Everything else is kept.',
    blurry: (p) =>
      `A picture on page ${p.page} has only ${p.a} dpi and will look blurred in print.`,
  } as Record<ProblemCode, Say>,
};
const AR: typeof EN = {
  title: 'صفحات من تصميمك',
  lead: 'ملف PDF فيه صفحات فاضية. LIFTER بيكتب كل خطة في المساحة الفاضية.',
  role: {
    cover: 'الغلاف',
    opening: 'بداية اليوم',
    inside: 'الصفحة الداخلية',
    last: 'الصفحة الأخيرة',
  },
  optional: 'اختياري',
  again: 'بتتكرر على قد الخطة',
  rules: [
    'من 2 لـ 4 صفحات، بالترتيب ده',
    'العرض للطول 3 لـ 5، زي 120 × 200 مم أو 1080 × 1800 بكسل',
    'من غير خطة ولا أسماء ولا أرقام صفحات. LIFTER بيكتبها',
    'PDF لحد 8 MB، والخطوط محفوظة جواه',
  ],
  choose: 'اختيار ملف PDF',
  other: 'اختيار ملف تاني',
  drop: 'مكان الملف هنا',
  reading: 'الصفحات بتترسم…',
  space: 'الخطوط بتوضّح مكان الخطة.',
  use: (kind) => `إضافة واستخدام ${kind}`,
  kind: { nutrition: 'للتغذية', workout: 'للتمرين' },
  sending: (n, of) => `بيتبعت ${n} من ${of}…`,
  lost: 'الملف ما وصلش، ومفيش حاجة اتغيرت. محاولة تانية ممكن تنفع.',
  cannot:
    'المتصفح ده ما قدرش يفتح الملف. محاولة تانية، أو من Chrome أو Edge أو Firefox أو Safari.',
  close: 'قفل',
  menu: {
    first: 'استخدام صفحات من تصميمك',
    next: 'رفع PDF تاني',
    file: 'تنزيل ملف الـ PDF الأصلي',
    away: (f) => `شيل ${f} من هنا`,
  },
  away: {
    ok: 'اتشال من هنا. الملف الأصلي لسه محفوظ.',
    in_use: 'التصميم ده في المسودة أو منشور. لازم اختيار تصميم تاني الأول.',
    failed: 'ما اتشالش. محاولة تانية ممكن تنفع.',
  },
  problem: {
    'not-pdf': () => 'الملف ده مش PDF. التصميم محتاج يتحفظ PDF الأول.',
    'too-big': (p) =>
      `حجم الملف ${p.a} MB، والحد 8 MB. التصدير بصور 300 dpi بيصغّره.`,
    broken: () => 'الملف تالف أو ناقص. محتاج يتصدّر من جديد.',
    locked: () => 'الملف عليه حماية. محتاج يتصدّر من غير كلمة سر.',
    pages: (p) => `عدد الصفحات ${p.a}. المطلوب 2 أو 3 أو 4 صفحات.`,
    shape: (p) =>
      `صفحة ${p.page} مقاسها ${p.a} × ${p.b} مم. كل صفحة لازم عرضها لطولها 3 لـ 5، زي 120 × 200 مم.`,
    script: () =>
      'الملف ممكن يشغّل كود أو برنامج. محتاج يتصدّر PDF عادي للطباعة.',
    attached: () => 'فيه ملف تاني جوه الـ PDF. محتاج يتصدّر من غير مرفقات.',
    outside: () =>
      'فيه صورة مش جوه الملف، على الإنترنت. لازم تتحط جوه التصميم ويتصدّر تاني.',
    font: (p) =>
      `صفحة ${p.page}: خط ${p.a || ''} مش محفوظ جوه الملف. لازم الخطوط تتحفظ جواه، أو الكلام يتحوّل لأشكال.`,
    giant: (p) =>
      `فيه صورة مقاسها ${p.a} × ${p.b} بكسل. كفاية 2,000 × 3,300 للصفحة كلها.`,
    slow: () =>
      'التصميم بياخد وقت طويل في الرسم. دمج المؤثرات قبل التصدير بيحلها.',
    busy: (p) =>
      `المساحة الفاضية في صفحة ${p.page} هي ${p.a} مم، والخطة محتاجة ${p.b} مم. الرسومات والكلام لازم يبعدوا عن النص.`,
    contrast: (p) =>
      `الكلام هيبقى صعب يتقري في صفحة ${p.page}. المساحة الفاضية محتاجة لون أفتح أو أغمق.`,
    links: () =>
      'اللينكات اللي في التصميم مش هتشتغل في الكتاب. الباقي زي ما هو.',
    blurry: (p) =>
      `فيه صورة في صفحة ${p.page} دقتها ${p.a} dpi بس، ومش هتطلع واضحة في الطباعة.`,
  },
};
export const ownCopy = (l: Locale) => (l === 'ar' ? AR : EN);

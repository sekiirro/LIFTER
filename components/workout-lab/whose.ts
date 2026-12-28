/* The lab edits two things: a plan of one client, and a template that is nobody's yet. The work is the same, the words
   round it are not. All of those words are here, so no part of the lab has to ask twice what it is looking at. */
import type { Lab } from './store';

export function whose(lab: Lab) {
  const { template, client } = lab.get(),
    t = lab.t;
  return template
    ? {
        back: t('ارجع للقوالب', 'Back to the templates'),
        untitled: t('قالب من غير اسم', 'Untitled template'),
        name: t('اسم القالب', 'Template name'),
        it: t('القالب', 'The template'),
        fresh: t('قالب جديد', 'New template'),
        more: t(
          'القوالب التانية واللي تقدر تعمله',
          'Other templates and what you can do',
        ),
        note: t('ملحوظة للقالب كله', 'A note for the whole template'),
        versions: t('النسخ المحفوظة', 'Saved versions'),
        replace: t(
          'حطها مكان اللي في القالب',
          'Put it in place of what is here',
        ),
        became: (ar: string, en: string) =>
          t(`القالب بقى زي ${ar}`, `The template is now ${en}`),
        restored: (v: number) =>
          t(`القالب بقى زي النسخة ${v}`, `The template is now version ${v}`),
        saved: (ar: string, en: string) =>
          t(
            `اتحفظت ${ar}. النسخة المحفوظة مبتتغيرش، تقدر تكمّل منها.`,
            `Saved ${en}. A saved version never changes. You can carry on from it.`,
          ),
        newest: t('، الأحدث', ', the newest'),
        differs: (ar: string, en: string) =>
          t(`اللي قدامك فيه ${ar} عنها`, `What is open differs by ${en}`),
        same: t('زي اللي قدامك بالظبط', 'Same as what is open'),
        elsewhere: t(
          'القالب اتعدل من مكان تاني',
          'This template was changed somewhere else',
        ),
        changed: t('اتعدل من مكان تاني', 'Changed somewhere else'),
        keep: t('احفظ بتاعتي كقالب لوحده', 'Keep mine as its own template'),
        others: t('قوالب المساحة', 'Templates of the workspace'),
      }
    : {
        back: t('ارجع للعميل', 'Back to the client'),
        untitled: t('خطة من غير اسم', 'Untitled plan'),
        name: t('اسم الخطة', 'Plan name'),
        it: t('الخطة', 'The plan'),
        fresh: t('خطة جديدة', 'New plan'),
        more: t(
          `خطط ${client.first.ar} والتنزيل`,
          `${client.first.en}'s plans and downloads`,
        ),
        note: t('ملحوظة للخطة كلها', 'A note for the whole plan'),
        versions: t('النسخ المنشورة', 'Published versions'),
        replace: t('حطها مكان الخطة الحالية', 'Put it in place of this plan'),
        became: (ar: string, en: string) =>
          t(`الخطة بقت ${ar}`, `The plan is now ${en}`),
        restored: (v: number) =>
          t(`المسودة بقت زي النسخة ${v}`, `The draft is now version ${v}`),
        saved: (ar: string, en: string) =>
          t(
            `اتنشرت ${ar}. النسخة المنشورة مبتتغيرش، تقدر تكمّل عليها في مسودة.`,
            `Published ${en}. A published version never changes. You can carry on from it as a draft.`,
          ),
        newest: t(
          `، عند ${client.first.ar} دلوقتي`,
          `, with ${client.first.en} now`,
        ),
        differs: (ar: string, en: string) =>
          t(`المسودة فيها ${ar} عنها`, `The draft differs by ${en}`),
        same: t('زي المسودة بالظبط', 'Same as the draft'),
        elsewhere: t(
          'الخطة اتعدلت من مكان تاني',
          'This plan was changed somewhere else',
        ),
        changed: t('اتعدلت من مكان تاني', 'Changed somewhere else'),
        keep: t('احفظ بتاعتي كخطة لوحدها', 'Keep mine as its own plan'),
        others: t(`خطط ${client.first.ar}`, `${client.first.en}'s plans`),
      };
}

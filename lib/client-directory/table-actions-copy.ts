/**
 * S91 P04c copy: selection bar, row Actions, Export, CSV Import, empty directory, trainer reassignment.
 * EN professional; AR Egyptian colloquial, Western digits. Client-safe (no server imports).
 */
import type { Locale } from '../design/preferences';

export type ClientsActionsCopy = {
  bar: {
    region: string;
    selected: string; // {n}
    selectAllMatching: string;
    selectingAll: string;
    selectAllCapped: string; // {n}
    selectAllPartial: string; // {n}
    clear: string;
    export: string;
  };
  row: {
    actions: string;
    actionsFor: string; // {name}
    overview: string;
    nutritionLab: string;
    workoutLab: string;
    notes: string;
    checkIns: string;
    export: string;
  };
  export: {
    kind: { workout: string; nutrition: string; both: string };
    format: { pdf: string; excel: string; both: string };
    working: string;
    opened: string; // {n}
    downloaded: string; // {n}
    downloadsReady: string; // {n}
    downloadFile: string; // {name}
    nothingToExport: string;
    noRevision: string; // {n}
    denied: string; // {n}
    failed: string;
    blocked: string; // {n}
    openTab: string; // {kind}
    dismiss: string;
  };
  import: { button: string };
  empty: {
    title: string;
    description: string;
    add: string;
    import: string;
  };
  trainer: {
    change: string; // {name}
    saving: string;
    saved: string;
    failed: string;
    unassign: string;
  };
};

const en: ClientsActionsCopy = {
  bar: {
    region: 'Actions for selected clients',
    selected: '{n} selected',
    selectAllMatching: 'Select all matching clients',
    selectingAll: 'Selecting…',
    selectAllCapped: 'Selected the first {n} matching clients.',
    selectAllPartial:
      'Selected {n} matching clients (some pages could not be loaded).',
    clear: 'Clear selection',
    export: 'Export',
  },
  row: {
    actions: 'Actions',
    actionsFor: 'Actions for {name}',
    overview: 'Overview',
    nutritionLab: 'Nutrition Lab',
    workoutLab: 'Workout Lab',
    notes: 'Notes',
    checkIns: 'Check-ins',
    export: 'Export',
  },
  export: {
    kind: { workout: 'Workout', nutrition: 'Nutrition', both: 'Both' },
    format: { pdf: 'PDF', excel: 'Excel', both: 'PDF and Excel' },
    working: 'Preparing export…',
    opened: 'Opened {n} PDF tabs for printing.',
    downloaded: 'Started {n} Excel downloads.',
    downloadsReady:
      'Started {n} Excel downloads. If your browser blocked any, download them below:',
    downloadFile: 'Download {name}',
    nothingToExport: 'Nothing to export yet.',
    noRevision: '{n} without a published plan were skipped.',
    denied: '{n} could not be exported.',
    failed: 'Export failed. Try again.',
    blocked: 'Your browser blocked {n} print tabs. Open them here:',
    openTab: 'Open {kind} PDF',
    dismiss: 'Dismiss',
  },
  import: { button: 'Import CSV' },
  empty: {
    title: 'No clients yet',
    description:
      'Add your first client by hand, or import the ones you already have from a CSV file.',
    add: 'Add client',
    import: 'Import CSV',
  },
  trainer: {
    change: 'Change trainer for {name}',
    saving: 'Saving…',
    saved: 'Trainer updated',
    failed: 'Couldn’t change the trainer. Try again.',
    unassign: 'Unassigned',
  },
};

const ar: ClientsActionsCopy = {
  bar: {
    region: 'إجراءات العملاء المختارين',
    selected: '{n} مختار',
    selectAllMatching: 'اختار كل العملاء المطابقين',
    selectingAll: 'بنختار…',
    selectAllCapped: 'اخترنا أول {n} عميل مطابق.',
    selectAllPartial: 'اخترنا {n} عميل مطابق (بعض الصفحات متحمّلتش).',
    clear: 'امسح الاختيار',
    export: 'تصدير',
  },
  row: {
    actions: 'إجراءات',
    actionsFor: 'إجراءات {name}',
    overview: 'نظرة عامة',
    nutritionLab: 'معمل التغذية',
    workoutLab: 'معمل التمارين',
    notes: 'الملاحظات',
    checkIns: 'المتابعات',
    export: 'تصدير',
  },
  export: {
    kind: { workout: 'التمارين', nutrition: 'التغذية', both: 'الاتنين' },
    format: { pdf: 'PDF', excel: 'Excel', both: 'PDF و Excel' },
    working: 'بنجهّز التصدير…',
    opened: 'فتحنا {n} تاب PDF للطباعة.',
    downloaded: 'بدأنا تنزيل {n} ملف Excel.',
    downloadsReady:
      'بدأنا تنزيل {n} ملف Excel. لو المتصفح منع أي ملف، نزّله من هنا:',
    downloadFile: 'نزّل {name}',
    nothingToExport: 'مفيش حاجة تتصدّر لسه.',
    noRevision: 'اتخطّينا {n} من غير خطة منشورة.',
    denied: '{n} مقدرناش نصدّرهم.',
    failed: 'التصدير فشل. جرّب تاني.',
    blocked: 'المتصفح منع {n} تاب للطباعة. افتحهم من هنا:',
    openTab: 'افتح PDF {kind}',
    dismiss: 'إغلاق',
  },
  import: { button: 'استيراد CSV' },
  empty: {
    title: 'مفيش عملاء لسه',
    description: 'ضيف أول عميل بإيدك، أو استورد العملاء اللي عندك من ملف CSV.',
    add: 'ضيف عميل',
    import: 'استيراد CSV',
  },
  trainer: {
    change: 'غيّر مدرب {name}',
    saving: 'بنحفظ…',
    saved: 'المدرب اتغيّر',
    failed: 'مقدرناش نغيّر المدرب. جرّب تاني.',
    unassign: 'من غير مدرب',
  },
};

export function clientsActionsCopy(locale: Locale): ClientsActionsCopy {
  return locale === 'ar' ? ar : en;
}

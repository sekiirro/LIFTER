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
  import: {
    button: string;
    title: string;
    description: string;
    file: string;
    chooseFile: string;
    noFileSelected: string;
    template: string;
    limits: string;
    tooBig: string;
    tooManyRows: string;
    empty: string;
    notCsv: string;
    checking: string;
    preview: string;
    validCount: string; // {n}
    invalidCount: string; // {n}
    invalidCountOne: string; // {n}
    rowLabel: string; // {n}
    commit: string; // {n}
    committing: string;
    created: string; // {n}
    rejected: string; // {n}
    invalidRows: string;
    failedRows: string;
    notPermitted: string;
    unavailable: string;
    invalidFile: string;
    done: string;
    cancel: string;
    chooseAnother: string;
    errorCodes: string;
    errorFields: Record<string, string>;
    errorReasons: Record<string, string>;
  };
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
  import: {
    button: 'Import CSV',
    title: 'Import clients from CSV',
    description:
      'Each row becomes a client with the package you name. Valid rows are added one by one; rows that need fixes are listed and skipped.',
    file: 'CSV file',
    chooseFile: 'Choose CSV file',
    noFileSelected: 'No file selected',
    template: 'Download template',
    limits: 'Up to 500 rows and 1 MB per file.',
    tooBig: 'This file is larger than 1 MB. Split it and try again.',
    tooManyRows: 'This file has more than 500 rows. Split it and try again.',
    empty: 'This file has no client rows.',
    notCsv: 'Choose a .csv file.',
    checking: 'Checking the file…',
    preview: 'Check',
    validCount: '{n} ready to import',
    invalidCount: '{n} need fixes',
    invalidCountOne: '{n} needs fixes',
    rowLabel: 'Row {n}',
    commit: 'Import valid rows ({n})',
    committing: 'Importing…',
    created: '{n} added',
    rejected: '{n} not added',
    invalidRows: 'Rows that need fixes',
    failedRows: 'Rows that could not be added',
    notPermitted: 'You can’t import clients for this workspace.',
    unavailable: 'Couldn’t reach the server. Try again.',
    invalidFile: 'The file couldn’t be read. Check the columns and try again.',
    done: 'Done',
    cancel: 'Cancel',
    chooseAnother: 'Choose another file',
    errorCodes: 'Details',
    errorFields: {
      row: 'Row',
      name: 'Name',
      dateOfBirth: 'Date of birth',
      username: 'Username',
      telegramUsername: 'Telegram username',
      email: 'Email',
      phone: 'Phone',
      password: 'Password',
      packageVersionId: 'Package',
      installments: 'Installments',
    },
    errorReasons: {
      invalid: 'invalid value',
      required: 'required',
      duplicate: 'already in use',
      duplicate_in_file: 'duplicated in this file',
      formula_not_allowed: 'cannot start with a formula symbol',
      column_count: 'wrong number of columns',
      not_found: 'not found in this workspace',
      unavailable: 'could not be saved',
      not_permitted: 'not permitted',
    },
  },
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
  import: {
    button: 'استيراد CSV',
    title: 'استيراد العملاء من ملف CSV',
    description:
      'كل صف بيبقى عميل بالباقة اللي كتبتها. الصفوف السليمة بتتضاف واحد واحد، والصفوف اللي محتاجة تصليح بتظهر ومش بتتضاف.',
    file: 'ملف جداول (.csv)',
    chooseFile: 'اختار ملف (.csv)',
    noFileSelected: 'لسه مختارتش ملف',
    template: 'نزّل القالب',
    limits: 'لحد 500 صف و1 ميجا في الملف.',
    tooBig: 'الملف أكبر من 1 ميجا. قسّمه وجرّب تاني.',
    tooManyRows: 'الملف فيه أكتر من 500 صف. قسّمه وجرّب تاني.',
    empty: 'الملف مفيهوش صفوف عملاء.',
    notCsv: 'اختار ملف بصيغة csv.',
    checking: 'بنفحص الملف…',
    preview: 'افحص',
    validCount: '{n} جاهز للاستيراد',
    invalidCount: '{n} محتاج تصليح',
    invalidCountOne: '{n} محتاج تصليح',
    rowLabel: 'صف {n}',
    commit: 'استورد {n} عميل',
    committing: 'بنستورد…',
    created: 'اتضاف {n} عميل',
    rejected: '{n} صف ماتضافش',
    invalidRows: 'الصفوف المحتاجة تصليح',
    failedRows: 'الصفوف اللي ماتضافتش',
    notPermitted: 'مش مسموح لك تستورد عملاء للمساحة دي.',
    unavailable: 'مقدرناش نوصل للسيرفر. جرّب تاني.',
    invalidFile: 'مقدرناش نقرا الملف. راجع الأعمدة وجرّب تاني.',
    done: 'تمام',
    cancel: 'إلغاء',
    chooseAnother: 'اختار ملف تاني',
    errorCodes: 'التفاصيل',
    errorFields: {
      row: 'الصف',
      name: 'الاسم',
      dateOfBirth: 'تاريخ الميلاد',
      username: 'اسم المستخدم',
      telegramUsername: 'اسم مستخدم تيليجرام',
      email: 'الإيميل',
      phone: 'الموبايل',
      password: 'كلمة السر',
      packageVersionId: 'الباقة',
      installments: 'الأقساط',
    },
    errorReasons: {
      invalid: 'قيمة مش سليمة',
      required: 'مطلوب',
      duplicate: 'مستخدم قبل كده',
      duplicate_in_file: 'متكرر في الملف',
      formula_not_allowed: 'مينفعش يبدأ برمز معادلة',
      column_count: 'عدد الأعمدة مش مظبوط',
      not_found: 'مش موجود في المساحة دي',
      unavailable: 'مقدرناش نحفظه',
      not_permitted: 'مش مسموح',
    },
  },
  empty: {
    title: 'مفيش عملاء لسه',
    description: 'ضيف أول عميل بإيدك، أو استورد العملاء اللي عندك من ملف CSV.',
    add: 'إضافة عميل',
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

/**
 * S91 P04 Clients table copy (EN professional, AR Egyptian colloquial, Western digits,
 * package names are data and stay Latin). Client-safe: no server imports.
 */
import type { Locale } from '../design/preferences';
import { numberingLocale } from '../i18n/format';
import type { ExpiryState, StatusKey, UrgencyLevel } from './table-model';

export type ClientsTableCopy = {
  title: string;
  tableLabel: string;
  columns: {
    client: string;
    workspace: string;
    status: string;
    package: string;
    trainer: string;
    expiry: string;
    urgency: string;
    joined: string;
  };
  sortBy: string; // {column}
  sortedAsc: string;
  sortedDesc: string;
  status: Record<StatusKey, string>;
  urgencyLevel: Record<UrgencyLevel, string>;
  plans: string;
  checkIns: string;
  urgencyPlanDue: string; // {time}
  urgencyPlanOverdue: string;
  urgencyReviewDue: string;
  urgencyReviewOverdue: string;
  urgencyPending: string;
  urgencyPendingSentence: string;
  urgencyNone: string;
  telegramLabel: string; // {name}
  platformLabel: string; // {name}
  noTelegram: string;
  unassigned: string;
  packageNone: string;
  expiryNone: string;
  loadMore: string;
  loadingMore: string;
  loaded: string; // {n}
  loadError: string;
  retry: string;
  updating: string;
  fetchErrorTitle: string;
  fetchErrorBody: string;
  tooltip: Record<ExpiryState, { title: string; body: string }>;
  /** The last day with access, and the first one without: no count of days reads well there. */
  tooltipToday: { ends: string; ended: string };
  toolbar: {
    label: string;
    searchLabel: string;
    searchPlaceholder: string;
    searchPlaceholderMore: string;
    removeToken: string; // {token}
    clearSearch: string;
    filter: string;
    filterTitle: string;
    filterActive: string; // {n}
    filterCategory: {
      workspaceIds: string;
      status: string;
      packageIds: string;
      trainerIds: string;
      expiry: string;
      urgency: string;
    };
    expiryOption: Record<
      'active' | 'expiringSoon' | 'expired' | 'frozen' | 'awaiting',
      string
    >;
    noTrainers: string;
    loadingTrainers: string;
    trainersUnavailable: string;
    noPackages: string;
    clearFilters: string;
    removeFilter: string; // {label}
    filterChips: string;
    columns: string;
    toggleColumns: string;
    pinnedColumn: string;
    resetLayout: string;
    layoutSaveError: string;
    layoutResetDone: string;
    back: string;
    nothingHere: string;
  };
  grid: {
    reorderColumn: string; // {column}
    reorderHint: string;
    movedTo: string; // {column} {n} {total}
    resizeColumn: string; // {column}
    resizedTo: string; // {column} {n}
    selectAll: string;
    selectRow: string; // {name}
    selectedCount: string; // {n}
    noResultsTitle: string;
    noResultsBody: string;
    fetchError: string;
    resultsUpdated: string; // {n}
  };
  pagination: {
    navLabel: string;
    previous: string;
    next: string;
    pageOf: string; // {n} {total}
    rangeOf: string; // {start} {end} {total}
    rangeMore: string; // {start} {end} {total}
  };
  units: {
    day: [string, string, string]; // one, two, many (EN: singular, plural, plural)
    hour: [string, string, string];
    minute: [string, string, string];
    month: [string, string, string];
    hourShort: string;
  };
};

const en: ClientsTableCopy = {
  title: 'Clients',
  tableLabel: 'Client directory',
  columns: {
    client: 'Client',
    workspace: 'Workspace',
    status: 'Status',
    package: 'Package',
    trainer: 'Trainer',
    expiry: 'Expiry',
    urgency: 'Urgency',
    joined: 'Joined',
  },
  sortBy: 'Sort by {column}',
  sortedAsc: 'sorted ascending',
  sortedDesc: 'sorted descending',
  status: {
    pending: 'Pending',
    active: 'Active',
    expiring: 'Expiring',
    expired: 'Expired',
    frozen: 'Frozen',
    awaitingActivation: 'Awaiting activation',
    refunded: 'Refunded',
    other: 'Other',
  },
  urgencyLevel: { HIGH: 'High', MID: 'Medium', LOW: 'Low' },
  plans: 'PLANS',
  checkIns: 'CHECK-INS',
  urgencyPlanDue: 'Plan delivery due in {time}',
  urgencyPlanOverdue: 'Plan delivery overdue by {time}',
  urgencyReviewDue: 'Check-in review due in {time}',
  urgencyReviewOverdue: 'Check-in review overdue by {time}',
  urgencyPending: 'Pending',
  urgencyPendingSentence: 'Pending activation',
  urgencyNone: 'Nothing due',
  telegramLabel: 'Telegram {name}',
  platformLabel: 'Username {name}',
  noTelegram: 'No Telegram',
  unassigned: 'Unassigned',
  packageNone: 'No package',
  expiryNone: 'No subscription',
  loadMore: 'Load more',
  loadingMore: 'Loading…',
  loaded: '{n} clients loaded',
  loadError: 'Couldn’t load more clients. Try again.',
  retry: 'Try again',
  updating: 'Updating the list',
  fetchErrorTitle: 'Couldn’t load clients',
  fetchErrorBody: 'Check your connection and try again.',
  tooltipToday: {
    ends: "Today, {expiry_date}, is the last day of the client's subscription. Contact the client for renewal.",
    ended:
      "The client's subscription expired today. The last day was {expiry_date}.",
  },
  tooltip: {
    active: {
      title: 'Active Subscription',
      body: "The client's subscription has {remaining_days} days left. The last day is {expiry_date}.",
    },
    expiringSoon: {
      title: 'Expiring Soon',
      body: "The client's subscription has {remaining_time} left. The last day is {expiry_date}. Contact the client for renewal.",
    },
    expired: {
      title: 'Subscription Expired',
      body: "The client's subscription expired {elapsed_time} ago. The last day was {expiry_date}.",
    },
    frozen: {
      title: 'Subscription Frozen',
      body: 'The subscription has been frozen for {elapsed_time} and will resume on {resumption_date}.',
    },
    awaiting: {
      title: 'Awaiting Activation',
      body: "You need to send both nutrition and workout plans to activate the client's subscription.",
    },
    none: {
      title: 'No subscription yet',
      body: 'This client has no subscription to track.',
    },
  },
  toolbar: {
    label: 'Table controls',
    searchLabel: 'Search clients',
    searchPlaceholder: 'Search clients, press Enter',
    searchPlaceholderMore: 'Add another search',
    removeToken: 'Remove search “{token}”',
    clearSearch: 'Clear all searches',
    filter: 'Filter',
    filterTitle: 'Filters',
    filterActive: '{n} active',
    filterCategory: {
      workspaceIds: 'Workspace',
      status: 'Status',
      packageIds: 'Package',
      trainerIds: 'Trainer',
      expiry: 'Expiry',
      urgency: 'Urgency',
    },
    expiryOption: {
      active: 'Active',
      expiringSoon: 'Expiring soon',
      expired: 'Expired',
      frozen: 'Frozen',
      awaiting: 'Awaiting activation',
    },
    noTrainers: 'No trainers to filter by yet',
    loadingTrainers: 'Loading trainers…',
    trainersUnavailable: 'Couldn’t load trainers',
    noPackages: 'No packages to filter by yet',
    clearFilters: 'Clear all filters',
    removeFilter: 'Remove filter {label}',
    filterChips: 'Active filters',
    columns: 'Columns',
    toggleColumns: 'Toggle columns',
    pinnedColumn: 'Always shown',
    resetLayout: 'Reset layout',
    layoutSaveError: 'Couldn’t save your column layout.',
    layoutResetDone: 'Column layout reset.',
    back: 'Back',
    nothingHere: 'Nothing here yet',
  },
  grid: {
    reorderColumn: 'Move column {column}',
    reorderHint: 'Drag, or use the arrow keys, to reorder',
    movedTo: '{column} moved to position {n} of {total}',
    resizeColumn: 'Resize column {column}',
    resizedTo: '{column} is now {n} pixels wide',
    selectAll: 'Select all loaded clients',
    selectRow: 'Select {name}',
    selectedCount: '{n} selected',
    noResultsTitle: 'No clients match',
    noResultsBody: 'Try different words or clear some filters.',
    fetchError: 'Couldn’t load clients. Try again.',
    resultsUpdated: '{n} clients found',
  },
  pagination: {
    navLabel: 'Client directory pages',
    previous: 'Previous page',
    next: 'Next page',
    pageOf: 'Page {n} of {total}',
    rangeOf: 'Rows {start}–{end} of {total}',
    rangeMore: 'Rows {start}–{end} of {total}+',
  },
  units: {
    day: ['day', 'days', 'days'],
    hour: ['hour', 'hours', 'hours'],
    minute: ['minute', 'minutes', 'minutes'],
    month: ['month', 'months', 'months'],
    hourShort: 'h',
  },
};

const ar: ClientsTableCopy = {
  title: 'العملاء',
  tableLabel: 'قايمة العملاء',
  columns: {
    client: 'العميل',
    workspace: 'المساحة',
    status: 'الحالة',
    package: 'الباقة',
    trainer: 'المدرب',
    expiry: 'الانتهاء',
    urgency: 'الأولوية',
    joined: 'الانضمام',
  },
  sortBy: 'رتّب حسب {column}',
  sortedAsc: 'ترتيب تصاعدي',
  sortedDesc: 'ترتيب تنازلي',
  status: {
    pending: 'قيد المراجعة',
    active: 'نشط',
    expiring: 'قرب ينتهي',
    expired: 'منتهي',
    frozen: 'مجمد',
    awaitingActivation: 'في انتظار التفعيل',
    refunded: 'مسترد',
    other: 'غير ذلك',
  },
  urgencyLevel: { HIGH: 'عالية', MID: 'متوسطة', LOW: 'عادية' },
  plans: 'خطط',
  checkIns: 'متابعات',
  urgencyPlanDue: 'تسليم الخطة بعد {time}',
  urgencyPlanOverdue: 'تسليم الخطة متأخر {time}',
  urgencyReviewDue: 'مراجعة المتابعة بعد {time}',
  urgencyReviewOverdue: 'مراجعة المتابعة متأخرة {time}',
  urgencyPending: 'في انتظار التفعيل',
  urgencyPendingSentence: 'في انتظار التفعيل',
  urgencyNone: 'مفيش حاجة مستحقة',
  telegramLabel: 'تيليجرام {name}',
  platformLabel: 'اسم المستخدم {name}',
  noTelegram: 'مفيش تيليجرام',
  unassigned: 'من غير مدرب',
  packageNone: 'من غير باقة',
  expiryNone: 'مفيش اشتراك',
  loadMore: 'عرض المزيد',
  loadingMore: 'بيحمّل…',
  loaded: 'اتحمّل {n} عميل',
  loadError: 'مقدرناش نحمّل عملاء تانيين. جرّب تاني.',
  retry: 'جرّب تاني',
  updating: 'بيحدّث القايمة',
  fetchErrorTitle: 'مقدرناش نحمّل العملاء',
  fetchErrorBody: 'اتأكد من الاتصال وجرّب تاني.',
  tooltipToday: {
    ends: 'النهارده، {expiry_date}، آخر يوم في اشتراك العميل. تواصل معاه عشان يجدد.',
    ended: 'اشتراك العميل انتهى النهارده، وآخر يوم كان {expiry_date}.',
  },
  tooltip: {
    active: {
      title: 'اشتراك نشط',
      body: 'فاضل {remaining_days} يوم في اشتراك العميل، وآخر يوم {expiry_date}.',
    },
    expiringSoon: {
      title: 'الاشتراك قرب ينتهي',
      body: 'فاضل {remaining_time} في اشتراك العميل، وآخر يوم {expiry_date}. تواصل معاه عشان يجدد.',
    },
    expired: {
      title: 'الاشتراك منتهي',
      body: 'اشتراك العميل انتهى من {elapsed_time}، وآخر يوم كان {expiry_date}.',
    },
    frozen: {
      title: 'الاشتراك مجمد',
      body: 'اشتراك العميل متجمد من {elapsed_time}، وهيرجع يتفعل يوم {resumption_date}.',
    },
    awaiting: {
      title: 'في انتظار التفعيل',
      body: 'لازم تبعت للعميل نظام التغذية والتمرين عشان اشتراكه يتفعل.',
    },
    none: {
      title: 'لسه مفيش اشتراك',
      body: 'العميل ده ملوش اشتراك يتتابع.',
    },
  },
  toolbar: {
    label: 'أدوات الجدول',
    searchLabel: 'دوّر على العملاء',
    searchPlaceholder: 'دوّر على عميل واضغط إدخال',
    searchPlaceholderMore: 'ضيف بحث تاني',
    removeToken: 'شيل البحث «{token}»',
    clearSearch: 'امسح كل البحث',
    filter: 'فلتر',
    filterTitle: 'الفلاتر',
    filterActive: '{n} شغّالة',
    filterCategory: {
      workspaceIds: 'المساحة',
      status: 'الحالة',
      packageIds: 'الباقة',
      trainerIds: 'المدرب',
      expiry: 'الانتهاء',
      urgency: 'الأولوية',
    },
    expiryOption: {
      active: 'نشط',
      expiringSoon: 'قرب ينتهي',
      expired: 'منتهي',
      frozen: 'مجمد',
      awaiting: 'في انتظار التفعيل',
    },
    noTrainers: 'مفيش مدربين للفلترة لسه',
    loadingTrainers: 'بنحمّل المدربين…',
    trainersUnavailable: 'مقدرناش نحمّل المدربين',
    noPackages: 'مفيش باقات للفلترة لسه',
    clearFilters: 'امسح كل الفلاتر',
    removeFilter: 'شيل فلتر {label}',
    filterChips: 'الفلاتر الشغّالة',
    columns: 'الأعمدة',
    toggleColumns: 'إظهار وإخفاء الأعمدة',
    pinnedColumn: 'ظاهر دايمًا',
    resetLayout: 'رجّع الترتيب الافتراضي',
    layoutSaveError: 'مقدرناش نحفظ ترتيب الأعمدة.',
    layoutResetDone: 'رجّعنا ترتيب الأعمدة الافتراضي.',
    back: 'رجوع',
    nothingHere: 'مفيش حاجة هنا لسه',
  },
  grid: {
    reorderColumn: 'حرّك عمود {column}',
    reorderHint: 'اسحب أو استخدم الأسهم لتغيير الترتيب',
    movedTo: 'عمود {column} بقى في الترتيب {n} من {total}',
    resizeColumn: 'غيّر عرض عمود {column}',
    resizedTo: 'عرض عمود {column} بقى {n} بكسل',
    selectAll: 'اختار كل العملاء المحمّلين',
    selectRow: 'اختار {name}',
    selectedCount: 'اخترت {n}',
    noResultsTitle: 'مفيش عملاء مطابقين',
    noResultsBody: 'جرّب كلمات تانية أو امسح شوية فلاتر.',
    fetchError: 'مقدرناش نحمّل العملاء. جرّب تاني.',
    resultsUpdated: 'لقينا {n} عميل',
  },
  pagination: {
    navLabel: 'صفحات قايمة العملاء',
    previous: 'الصفحة اللي فاتت',
    next: 'الصفحة اللي جاية',
    pageOf: 'صفحة {n} من {total}',
    rangeOf: 'صفوف {start}–{end} من {total}',
    rangeMore: 'صفوف {start}–{end} من {total}+',
  },
  units: {
    day: ['يوم', 'يومين', 'أيام'],
    hour: ['ساعة', 'ساعتين', 'ساعات'],
    minute: ['دقيقة', 'دقيقتين', 'دقايق'],
    month: ['شهر', 'شهرين', 'شهور'],
    hourShort: 'س',
  },
};

export function clientsTableCopy(locale: Locale): ClientsTableCopy {
  return locale === 'ar' ? ar : en;
}

export function fill(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

const num = (value: number, locale: Locale) =>
  new Intl.NumberFormat(numberingLocale(locale), { useGrouping: false }).format(
    value,
  );

/** "1 day", "2 days" / Arabic dual and 3-10 / 11+ forms; Western digits. */
export function countUnit(
  value: number,
  units: [string, string, string],
  locale: Locale,
): string {
  if (locale === 'ar') {
    if (value === 1) return units[0];
    if (value === 2) return units[1];
    if (value >= 3 && value <= 10) return `${num(value, locale)} ${units[2]}`;
    // 11+ uses the singular noun in Egyptian Arabic ("11 يوم")
    return `${num(value, locale)} ${units[0]}`;
  }
  return `${num(value, locale)} ${value === 1 ? units[0] : units[1]}`;
}

/** Largest two non-zero units, e.g. "2 days 5 hours", "5 hours", "12 minutes". */
export function formatSpan(
  parts: { days: number; hours: number; minutes: number },
  copy: ClientsTableCopy,
  locale: Locale,
): string {
  const joiner = locale === 'ar' ? ' و' : ' ';
  const out: string[] = [];
  if (parts.days > 0) {
    out.push(countUnit(parts.days, copy.units.day, locale));
    if (parts.hours > 0)
      out.push(countUnit(parts.hours, copy.units.hour, locale));
  } else if (parts.hours > 0) {
    out.push(countUnit(parts.hours, copy.units.hour, locale));
    if (parts.minutes > 0)
      out.push(countUnit(parts.minutes, copy.units.minute, locale));
  } else {
    out.push(countUnit(Math.max(1, parts.minutes), copy.units.minute, locale));
  }
  return out.join(joiner);
}

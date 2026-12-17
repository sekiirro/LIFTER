import type { s91AuthEn } from './s91-auth.en';

export const s91AuthAr = {
  'auth.dismissAlert': 'اقفل الإشعار',
  'auth.tryAgain': 'جرّب تاني',
  'auth.signingIn': 'جاري تسجيل الدخول…',
  'auth.footerHelp': 'عندك مشكلة في تسجيل الدخول؟ كلّم صاحب مساحة العمل.',
  'auth.footerHelpStaff':
    'العملاء والمدربين والمبيعات: كلّم صاحب مساحة العمل لو محتاج مساعدة.',
  'auth.footerHelpOwner':
    'أصحاب مساحات العمل: كلّموا صاحب ليفتر لو محتاجين مساعدة.',
  'auth.checkEmailTitle': 'شوف إيميلك',
  'auth.checkEmailSentTo': 'الإيميل اللي كتبته:',
  'auth.recoveryVerifyTitle': 'أكّد لينك التغيير',
  'auth.recoveryVerifySubtitle':
    'كمّل عشان نتأكد من اللينك ده وتختار كلمة سر جديدة.',
  'auth.recoveryInvalidTitle': 'اللينك مش شغال',
  'auth.recoveryInvalidSubtitle':
    'اللينك ده ناقص أو مش شغال أو صلاحيته انتهت. اطلب لينك جديد عشان تكمّل.',
  'auth.recoveryPasswordSubtitle': 'اكتب كلمة السر الجديدة وأكّدها تحت.',
  'auth.pwStrengthLabel': 'قوة كلمة السر',
  'auth.pwEnter': 'اكتب كلمة سر',
  'auth.pwWeak': 'كلمة سر ضعيفة',
  'auth.pwMedium': 'كلمة سر متوسطة',
  'auth.pwStrong': 'كلمة سر قوية',
  'auth.pwMustContain': 'لازم تحتوي على:',
  'auth.pwReqLength': '8 حروف على الأقل',
  'auth.pwReqDigit': 'رقم واحد على الأقل',
  'auth.pwReqSymbol': 'رمز واحد على الأقل',
  'auth.pwReqMet': 'الشرط متحقق',
  'auth.pwReqNotMet': 'الشرط مش متحقق',
} as const satisfies Record<keyof typeof s91AuthEn, string>;

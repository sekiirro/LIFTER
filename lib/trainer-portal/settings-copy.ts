/** Trainer Settings copy (TP-PO-1 R6). EN professional, AR Egyptian colloquial. */
import type { Locale } from '../design/preferences';

const en = {
  subtitle: 'Your profile, workspaces and preferences',
  groupYou: 'You',
  profile: 'Profile',
  profileHint: 'Your name and role are set by your workspace owner.',
  name: 'Name',
  workspaces: 'Workspaces',
  workspacesHint:
    'Workspaces you coach in. Switching keeps you on the same page.',
  current: 'Current',
  switchTo: 'Switch',
  security: 'Password & session',
  securityHint: 'Keep your account secure.',
  password: 'Change password',
  passwordHint: 'Enter your current password, then choose a new one.',
  currentPassword: 'Current password',
  newPassword: 'New password',
  confirmPassword: 'Confirm new password',
  passwordRule: 'At least 8 characters, with a number and a symbol.',
  changePassword: 'Change password',
  saving: 'Saving…',
  passwordChanged: 'Your password was changed.',
  passwordErrors: {
    wrong_password: 'That isn’t your current password.',
    mismatch: 'The new passwords don’t match.',
    weak_password: 'Use at least 8 characters, with a number and a symbol.',
    same_password: 'Choose a password you haven’t used here before.',
    rate_limited: 'Too many attempts. Wait a few minutes and try again.',
    unavailable: 'Couldn’t change your password. Try again.',
  },
  session: 'This device',
  sessionHint: 'Sign out of LIFTER on this browser.',
};

export type TrainerSettingsCopy = typeof en;

const ar: TrainerSettingsCopy = {
  subtitle: 'بروفايلك وأماكن شغلك وتفضيلاتك',
  groupYou: 'إنت',
  profile: 'البروفايل',
  profileHint: 'اسمك ودورك بيحددهم صاحب الجيم.',
  name: 'الاسم',
  workspaces: 'أماكن الشغل',
  workspacesHint: 'الجيمات اللي بتدرّب فيها. لما تبدّل هتفضل في نفس الصفحة.',
  current: 'الحالي',
  switchTo: 'بدّل',
  security: 'الباسورد والجلسة',
  securityHint: 'خلّي حسابك في أمان.',
  password: 'تغيير الباسورد',
  passwordHint: 'اكتب الباسورد الحالي، وبعدين اختار واحد جديد.',
  currentPassword: 'الباسورد الحالي',
  newPassword: 'الباسورد الجديد',
  confirmPassword: 'أكّد الباسورد الجديد',
  passwordRule: '8 حروف على الأقل، فيهم رقم ورمز.',
  changePassword: 'غيّر الباسورد',
  saving: 'بنحفظ…',
  passwordChanged: 'الباسورد اتغيّر.',
  passwordErrors: {
    wrong_password: 'ده مش الباسورد الحالي بتاعك.',
    mismatch: 'الباسوردين الجداد مش زي بعض.',
    weak_password: 'استخدم 8 حروف على الأقل، فيهم رقم ورمز.',
    same_password: 'اختار باسورد مختلف عن الحالي.',
    rate_limited: 'محاولات كتير. استنى كام دقيقة وجرّب تاني.',
    unavailable: 'مقدرناش نغيّر الباسورد. جرّب تاني.',
  },
  session: 'الجهاز ده',
  sessionHint: 'اخرج من LIFTER على المتصفح ده.',
};

export function trainerSettingsCopy(locale: Locale): typeof en {
  return locale === 'ar' ? ar : en;
}

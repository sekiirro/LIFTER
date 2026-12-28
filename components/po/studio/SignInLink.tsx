'use client';

/** The workspace's own sign-in address, as its team and clients open it. It used to be in the theme studio only. */
import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { signInAddressAction } from '../../../app/(app)/po-plan-books';
import { useStudio } from './store';

export function SignInLink() {
  const { model, locale } = useStudio();
  const [at, setAt] = useState<string | null | undefined>();
  useEffect(() => {
    let on = true;
    signInAddressAction(model.id).then(
      (v) => on && setAt(v),
      /* Without an answer there is simply no link. */
      () => on && setAt(null),
    );
    return () => {
      on = false;
    };
  }, [model.id]);
  /* Its place is kept until the answer is here, so nothing under it moves. */
  return at === null ? null : (
    <a
      className="st-go"
      href={at}
      target="_blank"
      rel="noreferrer"
      style={at ? undefined : { visibility: 'hidden' }}
    >
      {locale === 'ar'
        ? 'فتح صفحة الدخول المنشورة'
        : 'Open the published sign-in page'}
      <ExternalLink size={16} aria-hidden />
    </a>
  );
}

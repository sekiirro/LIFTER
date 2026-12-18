import Link from 'next/link';
import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  ReactNode,
  Ref,
} from 'react';
import styles from './CpButton.module.css';

type Common = {
  tone?: 'primary' | 'secondary' | 'plain';
  size?: 'md' | 'lg';
  block?: boolean;
  children: ReactNode;
};

function cls(
  tone: Common['tone'],
  size: Common['size'],
  block?: boolean,
  extra?: string,
) {
  return [
    styles.btn,
    styles[tone ?? 'primary'],
    styles[size ?? 'md'],
    block ? styles.block : '',
    'cp-press',
    extra ?? '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Brand-filled capsule button (workspace brand, AA-guarded). */
export function CpButton({
  tone,
  size,
  block,
  className,
  type = 'button',
  ...props
}: Common &
  ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      type={type}
      className={cls(tone, size, block, className)}
      {...props}
    />
  );
}

export function CpLinkButton({
  tone,
  size,
  block,
  className,
  href,
  ...props
}: Common & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <Link
      href={href}
      className={cls(tone, size, block, className)}
      {...props}
    />
  );
}

/** Plain-anchor variant for full-document hops (e.g. to /login) where Next prefetch adds nothing. */
export function CpAnchorButton({
  tone,
  size,
  block,
  className,
  ...props
}: Common & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a className={cls(tone, size, block, className)} {...props} />;
}

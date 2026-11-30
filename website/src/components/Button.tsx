'use client';

import Link from 'next/link';
import { type ReactNode } from 'react';
import { useAuthAction, QrModal } from './useAuthAction';

type ButtonVariant = 'primary' | 'secondary' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonBaseProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
  className?: string;
  /**
   * When true, clicking the button triggers the same auth flow as the header
   * "模拟交易" button: PC shows a QR modal, mobile redirects to the external
   * trading platform URL. Overrides `href`.
   */
  authAction?: boolean;
}

interface ButtonAsButton extends ButtonBaseProps {
  href?: undefined;
  onClick?: () => void;
  authAction?: boolean;
}

interface ButtonAsLink extends ButtonBaseProps {
  href: string;
  onClick?: undefined;
  authAction?: never;
}

type ButtonProps = ButtonAsButton | ButtonAsLink;

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-primary-blue text-white hover:bg-[#1A6AD9]',
  secondary:
    'bg-white text-primary-dark border border-gray-300 hover:border-primary-blue',
  ghost: 'text-primary-blue bg-transparent hover:underline',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-5 py-2.5 text-base',
  lg: 'px-7 py-3.5 text-lg',
};

/**
 * Internal wrapper that owns the auth state and renders a button + QR modal.
 * Split out so non-auth buttons don't pay for the auth hook overhead.
 */
function AuthActionButton({
  variant,
  size,
  children,
  className = '',
}: {
  variant: ButtonVariant;
  size: ButtonSize;
  children: ReactNode;
  className?: string;
}) {
  const auth = useAuthAction();
  const baseClasses =
    'inline-flex items-center justify-center font-semibold rounded-btn transition-colors duration-200';
  const classes = `${baseClasses} ${variantClasses[variant]} ${sizeClasses[size]} ${className}`.trim();
  return (
    <>
      <button type="button" onClick={auth.trigger} className={classes}>
        {children}
      </button>
      <QrModal
        isOpen={auth.isQrModalOpen}
        onClose={() => auth.setIsQrModalOpen(false)}
      />
    </>
  );
}

export default function Button(props: ButtonProps) {
  const { variant = 'primary', size = 'md', children, className = '' } = props;

  // Auth-action mode: trigger QR modal (PC) / external redirect (mobile).
  if (props.authAction) {
    return (
      <AuthActionButton
        variant={variant}
        size={size}
        className={className}
      >
        {children}
      </AuthActionButton>
    );
  }

  const baseClasses =
    'inline-flex items-center justify-center font-semibold rounded-btn transition-colors duration-200';
  const classes = `${baseClasses} ${variantClasses[variant]} ${sizeClasses[size]} ${className}`.trim();

  if (props.href !== undefined) {
    return (
      <Link href={props.href} className={classes}>
        {children}
      </Link>
    );
  }

  return (
    <button type="button" onClick={props.onClick} className={classes}>
      {children}
    </button>
  );
}

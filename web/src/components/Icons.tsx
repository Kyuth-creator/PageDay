type IconProps = {
  className?: string;
};

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'square' as const,
  strokeLinejoin: 'miter' as const,
  'aria-hidden': true as const,
};

export function StreakIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M12 22c4.1 0 7-2.7 7-6.6 0-2.7-1.1-4.7-3.6-7.2-.1 2-1 3.1-2.1 3.8C13.2 8.4 10.9 5.4 7 2c.5 4.2-2 6.8-2 11.8C5 18.5 7.8 22 12 22Z" />
      <path d="M12 19c1.5 0 2.5-1.1 2.5-2.6 0-.9-.5-1.7-1.4-2.6-.2 1.1-.8 1.6-1.4 1.9-.1-1.1-.7-1.8-1.6-2.7.1 1.5-.8 2.3-.8 3.5 0 1.4 1.1 2.5 2.7 2.5Z" />
    </svg>
  );
}

export function ArrowLeftIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M19 12H5" />
      <path d="m11 18-6-6 6-6" />
    </svg>
  );
}

export function CheckIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <path d="m4 12 5 5L20 6" />
    </svg>
  );
}

export function LockIcon({ className }: IconProps) {
  return (
    <svg {...iconProps} className={className}>
      <rect x="5" y="10" width="14" height="11" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

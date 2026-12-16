export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="16" fill="#222526" />
      <path d="M10 21 29 29v6L10 43Z" fill="#FF6574" />
      <path d="M54 21 35 29v6l19 8Z" fill="#FF6574" />
      <circle cx="32" cy="32" r="6" fill="#CCDCEF" />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
      <Mark />
      butler
    </span>
  );
}

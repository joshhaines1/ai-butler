/** The bow tie from the app icon, without its dark tile. The outline keeps Mist Blue visible on a pale page. */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 26) / 48} viewBox="8 19 48 26" aria-hidden stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M10 21 29 29v6L10 43Z" fill="#CCDCEF" />
      <path d="M54 21 35 29v6l19 8Z" fill="#CCDCEF" />
      <circle cx="32" cy="32" r="6" fill="#222526" />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="flex items-center gap-2.5 text-xl font-semibold tracking-tight">
      <Mark />
      butler
    </span>
  );
}

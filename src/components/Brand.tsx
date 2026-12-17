/** The bow tie from the app icon, drawn in ink so it sits on the cream page or on a dark one. */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 26) / 48} viewBox="8 19 48 26" aria-hidden fill="currentColor">
      <path d="M10 21 29 29v6L10 43Z" />
      <path d="M54 21 35 29v6l19 8Z" />
      <circle cx="32" cy="32" r="5" />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="display flex items-center gap-2.5 text-[22px]">
      <Mark size={30} />
      butler
    </span>
  );
}

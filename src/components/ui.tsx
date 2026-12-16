import { ChevronDown, X } from 'lucide-react';
import { AlertDialog, Dialog, RadioGroup } from 'radix-ui';
import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from 'react';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

const VARIANT = {
  primary: 'bg-coral text-graphite font-semibold hover:brightness-105',
  secondary: 'border border-control text-ink font-medium hover:bg-soft',
  ghost: 'text-ink font-medium hover:bg-soft',
  danger: 'border border-danger text-danger font-medium hover:bg-soft',
};
type Variant = keyof typeof VARIANT;

export const buttonClass = (variant: Variant = 'secondary', extra?: string) =>
  cx(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] transition',
    'disabled:opacity-45 disabled:hover:brightness-100',
    VARIANT[variant],
    extra,
  );

export function Button({ variant = 'secondary', className, type = 'button', ...props }: ComponentProps<'button'> & { variant?: Variant }) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}

export function IconButton({ label, className, type = 'button', ...props }: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx('inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-soft disabled:opacity-40', className)}
      {...props}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string, hintId?: string) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {children(id, hintId)}
      {hint && <p id={hintId} className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

interface TextFieldProps extends Omit<ComponentProps<'input'>, 'value' | 'onChange'> {
  label: string;
  hint?: ReactNode;
  value: string;
  onValue(value: string): void;
}

export function TextField({ label, hint, value, onValue, className, ...props }: TextFieldProps) {
  return (
    <Field label={label} hint={hint}>
      {(id, hintId) => (
        <input id={id} aria-describedby={hintId} className={cx('field', className)} value={value} onChange={(e) => onValue(e.target.value)} {...props} />
      )}
    </Field>
  );
}

interface TextAreaProps extends Omit<ComponentProps<'textarea'>, 'value' | 'onChange'> {
  label: string;
  hint?: ReactNode;
  value: string;
  onValue(value: string): void;
}

export function TextArea({ label, hint, value, onValue, ...props }: TextAreaProps) {
  return (
    <Field label={label} hint={hint}>
      {(id, hintId) => (
        <textarea id={id} aria-describedby={hintId} rows={3} className="field resize-y" value={value} onChange={(e) => onValue(e.target.value)} {...props} />
      )}
    </Field>
  );
}

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <div className={cx('relative', className)}>
      <select className="field appearance-none pr-10" {...props}>{children}</select>
      <ChevronDown aria-hidden size={18} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
    </div>
  );
}

export interface Option<T extends string> {
  value: T;
  label: string;
  swatch?: string;
}

const Swatch = ({ color }: { color: string }) => (
  <span aria-hidden className="size-4 rounded-full border border-control" style={{ background: color }} />
);

interface ChoiceProps<T extends string> {
  label: string;
  hideLabel?: boolean;
  hint?: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange(value: NoInfer<T>): void;
  scroll?: boolean;
}

/** Pick exactly one. */
export function Choice<T extends string>({ label, hideLabel, hint, options, value, onChange, scroll }: ChoiceProps<T>) {
  const id = useId();
  return (
    <div className="min-w-0">
      <p id={id} className={hideLabel ? 'sr-only' : 'mb-2 text-sm font-medium'}>
        {label}
        {hint && <span className="ml-2 font-normal text-muted">{hint}</span>}
      </p>
      <RadioGroup.Root
        aria-labelledby={id}
        value={value ?? ''}
        onValueChange={(next) => onChange(next as T)}
        className={cx('flex gap-2', scroll ? 'no-scrollbar -mx-4 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0' : 'flex-wrap')}
      >
        {options.map((option) => (
          <RadioGroup.Item key={option.value} value={option.value} className="chip">
            {option.swatch && <Swatch color={option.swatch} />}
            {option.label}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}

interface MultiProps<T extends string> {
  label: string;
  hint?: string;
  options: readonly Option<T>[];
  value: readonly T[];
  onChange(value: T[]): void;
}

/** Pick any number. */
export function MultiChoice<T extends string>({ label, hint, options, value, onChange }: MultiProps<T>) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="min-w-0">
      <p id={id} className="mb-2 text-sm font-medium">
        {label}
        {hint && <span className="ml-2 font-normal text-muted">{hint}</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = value.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              className="chip"
              onClick={() => onChange(on ? value.filter((v) => v !== option.value) : [...value, option.value])}
            >
              {option.swatch && <Swatch color={option.swatch} />}
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Pick one or none. */
export function OptionalChoice<T extends string>({ label, hint, options, value, onChange }: {
  label: string;
  hint?: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange(value: NoInfer<T> | null): void;
}) {
  return (
    <MultiChoice
      label={label}
      hint={hint}
      options={options}
      value={value ? [value] : []}
      onChange={(next) => onChange(next.find((v) => v !== value) ?? null)}
    />
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · AI Butler`;
  }, [title]);
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3 md:mb-8">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight break-words md:text-4xl">{title}</h1>
        {sub && <p className="mt-1.5 text-[15px] text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Empty({ icon, title, children, actions }: { icon: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-3xl bg-soft px-6 py-14 text-center">
      <div aria-hidden className="mb-4 flex size-14 items-center justify-center rounded-full bg-panel">{icon}</div>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children && <p className="mt-1.5 max-w-sm text-[15px] text-muted">{children}</p>}
      {actions && <div className="mt-6 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

export function Notice({ children, role, className }: { children: ReactNode; role?: 'alert' | 'status'; className?: string }) {
  return <div role={role} className={cx('rounded-2xl border border-line bg-soft px-4 py-3 text-sm leading-relaxed', className)}>{children}</div>;
}

export function Loading() {
  return <p role="status" className="py-20 text-center text-sm text-muted">Loading…</p>;
}

interface SheetProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/** A bottom sheet on phones, a centered dialog on larger screens. */
export function Sheet({ open, onOpenChange, title, description, children, footer }: SheetProps) {
  // These dialogs have no Radix Trigger, so remember what to hand focus back to.
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement as HTMLElement | null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus({ preventScroll: true });
          }}
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-3xl bg-bg pb-[env(safe-area-inset-bottom)] text-ink shadow-xl focus:outline-none md:inset-auto md:top-1/2 md:left-1/2 md:w-[min(560px,92vw)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl"
        >
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
            <div className="min-w-0 pt-2">
              <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <IconButton label="Close"><X size={20} /></IconButton>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Confirm({ trigger, title, description, action, onConfirm }: {
  trigger: ReactNode;
  title: string;
  description: string;
  action: string;
  onConfirm(): void;
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[min(420px,90vw)] -translate-x-1/2 -translate-y-1/2 rounded-3xl bg-bg p-6 text-ink shadow-xl">
          <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm leading-relaxed text-muted">{description}</AlertDialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <AlertDialog.Cancel asChild><Button variant="ghost">Cancel</Button></AlertDialog.Cancel>
            <AlertDialog.Action asChild><Button variant="danger" onClick={onConfirm}>{action}</Button></AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

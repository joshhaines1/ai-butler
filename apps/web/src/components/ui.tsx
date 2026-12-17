import { ChevronDown, X } from 'lucide-react';
import { AlertDialog, Dialog, Popover, RadioGroup } from 'radix-ui';
import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from 'react';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

const VARIANT = {
  primary: 'border border-primary bg-primary text-on-primary font-medium hover:bg-primary-hover hover:border-primary-hover',
  secondary: 'border border-control/60 bg-transparent text-ink font-medium hover:border-ink hover:bg-surface',
  ghost: 'text-ink font-medium hover:bg-soft',
  danger: 'border border-control/60 bg-transparent text-danger font-medium hover:border-danger hover:bg-surface',
};
type Variant = keyof typeof VARIANT;

export const buttonClass = (variant: Variant = 'secondary', extra?: string) =>
  cx(
    'press inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-5 text-[15px] transition-colors [&_svg]:shrink-0',
    'disabled:border-dashed disabled:border-control disabled:bg-transparent disabled:text-muted',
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
      className={cx('press inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] hover:bg-soft disabled:text-muted', className)}
      {...props}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string, hintId?: string) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="min-w-0 space-y-1.5">
      <label id={`${id}-label`} htmlFor={id} className="block text-[13px] font-medium text-muted">{label}</label>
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
  <span aria-hidden className="size-4 shrink-0 rounded-full border border-control" style={{ background: color }} />
);

interface ChoiceProps<T extends string> {
  label: string;
  hideLabel?: boolean;
  options: readonly Option<T>[];
  value: T | null;
  onChange(value: NoInfer<T>): void;
  /** Joined up, for two or three short options. */
  segmented?: boolean;
}

/** Pick exactly one. */
export function Choice<T extends string>({ label, hideLabel, options, value, onChange, segmented }: ChoiceProps<T>) {
  const id = useId();
  return (
    <div className="min-w-0">
      <p id={id} className={hideLabel ? 'sr-only' : 'mb-2 text-[13px] font-medium text-muted'}>{label}</p>
      <RadioGroup.Root
        aria-labelledby={id}
        value={value ?? ''}
        onValueChange={(next) => onChange(next as T)}
        className={segmented ? 'grid max-w-sm auto-cols-fr grid-flow-col gap-1 rounded-xl border border-line bg-soft p-1' : 'flex flex-wrap gap-2'}
      >
        {options.map((option) => (
          <RadioGroup.Item
            key={option.value}
            value={option.value}
            className={segmented
              ? 'min-h-11 rounded-lg px-2 text-sm leading-tight text-muted hover:text-ink aria-checked:bg-surface aria-checked:font-semibold aria-checked:text-ink aria-checked:shadow-[0_1px_2px_rgb(39_36_31/0.12)]'
              : 'chip'}
          >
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
      <p id={id} className="mb-2 text-[13px] font-medium text-muted">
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

/** A dropdown for one value. */
export function ChoiceField<T extends string>({ label, hint, options, value, onChange, placeholder = 'Choose one' }: {
  label: string;
  hint?: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange(value: NoInfer<T>): void;
  placeholder?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id, hintId) => (
        <Select id={id} aria-describedby={hintId} value={value ?? ''} onChange={(event) => onChange(event.target.value as T)}>
          {value === null && <option value="" disabled>{placeholder}</option>}
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </Select>
      )}
    </Field>
  );
}

/** A dropdown for one value or none. */
export function OptionalField<T extends string>({ label, hint, options, value, onChange, empty = 'Not set' }: {
  label: string;
  hint?: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange(value: NoInfer<T> | null): void;
  empty?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id, hintId) => (
        <Select id={id} aria-describedby={hintId} value={value ?? ''} onChange={(event) => onChange((event.target.value || null) as T | null)}>
          <option value="">{empty}</option>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </Select>
      )}
    </Field>
  );
}

/** A dropdown for any number of values. A native multiple select is a list box on desktop. */
export function MultiField<T extends string>({ label, hint, options, value, onChange, empty = 'Not set' }: MultiProps<T> & { empty?: string }) {
  return (
    <Field label={label} hint={hint}>
      {(id, hintId) => (
        // Modal, so it can scroll inside a sheet and an outside tap only closes it.
        <Popover.Root modal>
          <Popover.Trigger
            id={id}
            aria-labelledby={`${id}-label ${id}-value`}
            aria-describedby={hintId}
            className="field flex items-center justify-between gap-2 text-left text-[16px]"
          >
            <span id={`${id}-value`} className="truncate">
              {options.filter((option) => value.includes(option.value)).map((option) => option.label).join(', ') || empty}
            </span>
            <ChevronDown aria-hidden size={18} className="shrink-0 text-muted" />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              aria-label={label}
              align="start"
              sideOffset={4}
              collisionPadding={8}
              className="popover z-[60] max-h-[min(20rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) min-w-52 overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-1 text-ink shadow-float"
            >
              {options.map((option) => (
                <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 hover:bg-soft">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 cursor-pointer accent-ink"
                    checked={value.includes(option.value)}
                    onChange={(event) =>
                      onChange(event.target.checked ? [...value, option.value] : value.filter((v) => v !== option.value))}
                  />
                  {option.swatch && <Swatch color={option.swatch} />}
                  {option.label}
                </label>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </Field>
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · AI Butler`;
  }, [title]);
  return (
    // On phones the settings button sits in the top right corner, so leave it room.
    <header className="mb-5 flex flex-wrap items-start justify-between gap-x-3 gap-y-3 pr-12 md:mb-10 md:items-end md:border-b md:border-line md:pr-0 md:pb-6">
      <div className="min-w-0 max-w-full">
        <h1 className="display pt-1 text-[30px] leading-9 break-words min-[360px]:text-[34px] min-[360px]:leading-10 md:text-[46px] md:leading-[52px]">{title}</h1>
        {sub && <p className="mt-1.5 text-[15px] text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Empty({ art, title, children, actions }: { art?: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[14px] border border-dashed border-control/60 px-5 py-10 text-center md:py-16">
      {art && <div className="mb-4 h-28 max-w-full md:h-40">{art}</div>}
      <h2 className="display text-2xl">{title}</h2>
      {children && <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-muted">{children}</p>}
      {actions && <div className="mt-6 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

export function Notice({ children, role, className }: { children: ReactNode; role?: 'alert' | 'status'; className?: string }) {
  return <div role={role} className={cx('rounded-xl border-l-2 border-ink bg-surface px-4 py-3 text-sm leading-relaxed', className)}>{children}</div>;
}

export function Loading() {
  return <p role="status" className="loading py-20 text-center text-sm text-muted">Loading…</p>;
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
        <Dialog.Overlay className="overlay fixed inset-0 z-50 bg-scrim" />
        <Dialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement as HTMLElement | null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus({ preventScroll: true });
          }}
          className="sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-[18px] bg-bg pb-[env(safe-area-inset-bottom)] text-ink shadow-float focus:outline-none md:inset-auto md:top-1/2 md:left-1/2 md:w-[min(560px,92vw)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[18px]"
        >
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
            <div className="min-w-0 pt-2">
              <Dialog.Title className="display text-2xl leading-8">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <IconButton label="Close"><X size={20} /></IconButton>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface px-5 py-3 md:rounded-b-[18px]">{footer}</div>}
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
        <AlertDialog.Overlay className="overlay fixed inset-0 z-50 bg-scrim" />
        <AlertDialog.Content className="dialog fixed top-1/2 left-1/2 z-50 w-[min(420px,90vw)] -translate-x-1/2 -translate-y-1/2 rounded-[18px] bg-surface p-6 text-ink shadow-float">
          <AlertDialog.Title className="display text-xl">{title}</AlertDialog.Title>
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

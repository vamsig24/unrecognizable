import { X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { CATEGORIES } from "../core/types";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

const variants = {
  primary: "bg-accent text-accent-ink hover:opacity-90",
  secondary: "border bg-surface hover:bg-sunken",
  ghost: "hover:bg-sunken",
  danger: "border border-critical text-critical hover:bg-critical-soft",
};
export const Button = ({
  variant = "secondary",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants }) => (
  <button
    type={type}
    className={cx(
      "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3.5 py-1.5 font-medium whitespace-nowrap transition disabled:opacity-50",
      variants[variant],
      className,
    )}
    {...props}
  />
);

export const IconButton = ({
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    className={cx(
      "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-30",
      className,
    )}
    {...props}
  />
);

export const Dialog = ({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el || el.open) return;
    el.showModal();
    // The browser focuses the Close button first. In a form, start in its first field instead.
    el.querySelector<HTMLElement>("form input, form select, form textarea")?.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={cx(
        "m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border bg-surface p-0 text-ink shadow-2xl",
        wide ? "max-w-2xl" : "max-w-lg",
      )}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-surface py-3 pr-3 pl-5">
        <h2 id={id} className="clamp-anywhere text-lg font-semibold">
          {title}
        </h2>
        <IconButton label="Close" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
};

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1 block text-sm font-medium">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
  </label>
);

export const Tabs = <T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
  label: string;
}) => (
  <div role="group" aria-label={label} className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-sunken p-1">
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        aria-pressed={o.value === value}
        onClick={() => onChange(o.value)}
        className={cx(
          "min-h-9 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition",
          o.value === value ? "bg-surface shadow-sm" : "text-muted hover:text-ink",
        )}
      >
        {o.label}
        {o.count !== undefined && <span className="ml-1.5 text-muted tabular-nums">{o.count}</span>}
      </button>
    ))}
  </div>
);

export const Page = ({ title, sub, actions, children }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) => (
  <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="clamp-anywhere text-2xl font-semibold tracking-tight md:text-[28px]">{title}</h1>
        {sub && <p className="mt-0.5 text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
    {children}
  </div>
);

export const Section = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => (
  <section>
    <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
      <h2 className="font-semibold">{title}</h2>
      {aside && <div className="text-sm text-muted">{aside}</div>}
    </div>
    {children}
  </section>
);

export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="card border-dashed px-6 py-10 text-center">
    <p className="font-medium">{title}</p>
    {children && <p className="mx-auto mt-1 max-w-md text-muted">{children}</p>}
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

export const CategoryTag = ({ category }: { category: string }) => {
  const index = (CATEGORIES as readonly string[]).indexOf(category);
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-muted">
      <span
        aria-hidden
        className="size-2.5 rounded-full"
        style={{ background: `var(--cat-${index < 0 ? 8 : index + 1})` }}
      />
      {category}
    </span>
  );
};

export const percent = (n: number) => `${Math.round(n * 100)}%`;

export const Bar = ({ value, label }: { value: number; label: string }) => (
  <div
    role="progressbar"
    aria-label={label}
    aria-valuenow={Math.round(value * 100)}
    aria-valuemin={0}
    aria-valuemax={100}
    className="h-1.5 overflow-hidden rounded-full bg-track"
  >
    <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: percent(value) }} />
  </div>
);

interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
  tone?: "error";
}
const ToastContext = createContext<(t: Omit<Toast, "id">) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const drop = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (t: Omit<Toast, "id">) => {
      const id = (next.current += 1);
      setToasts((all) => [...all.slice(-2), { ...t, id }]);
      setTimeout(() => drop(id), t.tone === "error" ? 12_000 : 7_000);
    },
    [drop],
  );
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col items-center gap-2 md:bottom-6">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl bg-ink py-2 pr-2 pl-4 text-page shadow-xl">
            <span className="clamp-anywhere text-sm">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="min-h-9 rounded-lg px-3 text-sm font-semibold underline underline-offset-2"
                onClick={() => {
                  t.action!.run();
                  drop(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" aria-label="Dismiss" className="inline-flex size-9 items-center justify-center" onClick={() => drop(t.id)}>
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

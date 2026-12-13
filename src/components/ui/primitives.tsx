// Form and layout primitives: Button, Input, Select, Textarea, DateInput, Card, Badge, Spinner.

"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  type ComponentProps,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: "bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-mid)] disabled:bg-[var(--brand-gray)]",
  secondary:
    "bg-white text-[var(--brand-primary)] border border-[var(--brand-primary)] hover:bg-[var(--page-bg)] disabled:text-[var(--brand-gray)] disabled:border-[var(--brand-gray)]",
  danger:
    "bg-[var(--status-blocked)] text-white hover:opacity-90 disabled:bg-[var(--brand-gray)]",
  ghost:
    "bg-transparent text-[var(--brand-text)] hover:bg-[var(--page-bg)] disabled:text-[var(--brand-gray)]",
};

// ComponentProps so a screen can hold a ref to a button and move focus to it.
type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  loading?: boolean;
};

export function Button({
  variant = "primary",
  loading = false,
  disabled,
  children,
  className = "",
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${BUTTON_STYLES[variant]} ${className}`}
    >
      {loading ? <Spinner size={16} /> : null}
      {children}
    </button>
  );
}

const FIELD_CLASS =
  "min-h-11 w-full rounded-[var(--radius)] border border-[var(--border)] bg-white px-3 py-2 text-sm text-[var(--brand-text)] placeholder:text-[var(--brand-gray)] focus:border-[var(--brand-primary)] focus:outline-none disabled:bg-[var(--page-bg)]";

type FieldWrapProps = {
  label?: string;
  hint?: string;
  error?: string;
  /**
   * A short live counter shown at the right of the label line ("37 / 200"), red when `over`. It sits
   * outside the label, so the box's name stays just the label, and the box is told about it.
   */
  counter?: { text: string; over: boolean };
  /**
   * What a screen reader is told when the error appears, when the error itself changes on every key
   * press (a length that counts up). The visible line is then not a live region; this steady text is,
   * so it is said once when the box goes wrong rather than re-read after every key.
   */
  errorAnnouncement?: string;
  children: ReactNode;
};

/**
 * A labelled box with its help line or its error underneath. The box itself is told about the line
 * (aria-describedby), an error marks it invalid (aria-invalid), and an error is announced the moment
 * it appears (role="alert"), so a screen reader hears a refusal that is shown only under the field.
 * The line sits outside the label, so it is not read a second time as part of the box's name.
 */
export function Field({ label, hint, error, counter, errorAnnouncement, children }: FieldWrapProps) {
  const id = useId();
  const messageId = error || hint ? `${id}-message` : undefined;
  const counterId = counter ? `${id}-counter` : undefined;
  const only = Children.count(children) === 1 && isValidElement(children) ? children : null;
  const box = only
    ? (() => {
        const element = only as ReactElement<Record<string, unknown>>;
        const own = element.props["aria-describedby"];
        const describedBy = [typeof own === "string" ? own : null, messageId, counterId]
          .filter(Boolean)
          .join(" ");
        return cloneElement(element, {
          ...(describedBy ? { "aria-describedby": describedBy } : {}),
          ...(error ? { "aria-invalid": true } : {}),
        });
      })()
    : children;
  return (
    <div className={`block space-y-1 ${counter ? "relative" : ""}`}>
      <label className="block space-y-1">
        {label ? (
          <span className={`block text-sm font-semibold text-[var(--brand-ink)] ${counter ? "pr-24" : ""}`}>
            {label}
          </span>
        ) : null}
        {box}
      </label>
      {counter ? (
        <span
          id={counterId}
          className={`absolute top-0 right-0 text-xs leading-5 tabular-nums ${
            counter.over ? "font-semibold text-[var(--status-blocked)]" : "text-[var(--brand-gray)]"
          }`}
        >
          {counter.text}
        </span>
      ) : null}
      {error ? (
        <span
          id={messageId}
          role={errorAnnouncement ? undefined : "alert"}
          className="block break-words [overflow-wrap:anywhere] text-xs text-[var(--status-blocked)]"
        >
          {error}
        </span>
      ) : hint ? (
        <span id={messageId} className="block break-words [overflow-wrap:anywhere] text-xs text-[var(--brand-gray)]">
          {hint}
        </span>
      ) : null}
      {error && errorAnnouncement ? (
        <span role="alert" className="sr-only">
          {errorAnnouncement}
        </span>
      ) : null}
    </div>
  );
}

// ComponentProps (not just the HTML attributes) so a screen can hold a ref to focus the box.
export function Input({ className = "", ...rest }: ComponentProps<"input">) {
  return <input {...rest} className={`${FIELD_CLASS} ${className}`} />;
}

export function DateInput({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="date" {...rest} className={`${FIELD_CLASS} ${className}`} />;
}

// ComponentProps (not just the HTML attributes) so a screen can hold a ref to focus the box.
export function Textarea({ className = "", ...rest }: ComponentProps<"textarea">) {
  return <textarea {...rest} className={`${FIELD_CLASS} min-h-24 ${className}`} />;
}

export function Select({ className = "", children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={`${FIELD_CLASS} ${className}`}>
      {children}
    </select>
  );
}

export function Card({
  id,
  title,
  action,
  children,
  className = "",
}: {
  /** Lets another screen link straight to this card (`#id`). */
  id?: string;
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      className={`min-w-0 rounded-[var(--radius)] border border-[var(--border)] bg-white ${className}`}
    >
      {title || action ? (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
          {title ? (
            <h2 className="text-sm font-semibold text-[var(--brand-ink)]">{title}</h2>
          ) : (
            <span />
          )}
          {action}
        </header>
      ) : null}
      <div className="min-w-0 p-4">{children}</div>
    </section>
  );
}

export function Badge({
  children,
  color = "var(--brand-gray)",
  textColor = "#ffffff",
}: {
  children: ReactNode;
  color?: string;
  textColor?: string;
}) {
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{ backgroundColor: color, color: textColor }}
    >
      {children}
    </span>
  );
}

export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="status"
      aria-label="Loading"
      className="animate-spin"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" fill="none" opacity="0.25" />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

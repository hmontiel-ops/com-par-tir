"use client";

import type { InputHTMLAttributes, ReactNode } from "react";

export interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string | null;
  helperText?: string;
}

export function FormField({
  id,
  label,
  error,
  helperText,
  className = "",
  type = "text",
  ...rest
}: FormFieldProps): ReactNode {
  const describedBy = error
    ? `${id}-error`
    : helperText
      ? `${id}-helper`
      : undefined;

  return (
    <div className="mb-4">
      <label
        htmlFor={id}
        className="mb-1.5 block text-sm font-semibold text-slate-900"
      >
        {label}
      </label>
      <input
        id={id}
        type={type}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className={`min-h-11 w-full rounded-xl border bg-surface px-3 py-2.5 text-base text-slate-900 placeholder:text-muted transition-all duration-200 focus:outline-2 focus:outline-offset-0 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
          error
            ? "border-danger focus:outline-danger"
            : "border-slate-300 focus:border-primary focus:outline-primary"
        } ${className}`.trim()}
        {...rest}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-danger">
          {error}
        </p>
      ) : helperText ? (
        <p id={`${id}-helper`} className="mt-1.5 text-xs text-slate-600">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}


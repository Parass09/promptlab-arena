import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import clsx from 'clsx';

const baseField =
  'w-full rounded-lg border border-white/12 bg-[#06070C]/90 px-3.5 py-2.5 font-mono text-xs text-[#F4F7FF] placeholder:text-[#5B647D] transition-all focus:border-[#19F0FF]/70 focus:outline-none focus:ring-2 focus:ring-[#19F0FF]/25';

interface FieldMeta {
  label: string;
  error?: string;
  hint?: string;
}

export function NeonInput({
  label,
  error,
  hint,
  className,
  id,
  ...props
}: FieldMeta & InputHTMLAttributes<HTMLInputElement>) {
  const inputId = id ?? label.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className="font-mono text-[10.5px] font-semibold uppercase tracking-widest text-[#8B94AD]"
      >
        {label}
      </label>
      <input
        id={inputId}
        className={clsx(baseField, error && 'border-[#FF2E88]/70 focus:ring-[#FF2E88]/25', className)}
        {...props}
      />
      {error ? (
        <span className="font-mono text-[10.5px] text-[#FF5AA3]">{error}</span>
      ) : hint ? (
        <span className="font-mono text-[10px] text-[#66708A]">{hint}</span>
      ) : null}
    </div>
  );
}

export function NeonTextarea({
  label,
  error,
  hint,
  className,
  id,
  ...props
}: FieldMeta & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const inputId = id ?? label.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className="font-mono text-[10.5px] font-semibold uppercase tracking-widest text-[#8B94AD]"
      >
        {label}
      </label>
      <textarea
        id={inputId}
        className={clsx(baseField, error && 'border-[#FF2E88]/70', className)}
        {...props}
      />
      {error ? (
        <span className="font-mono text-[10.5px] text-[#FF5AA3]">{error}</span>
      ) : hint ? (
        <span className="font-mono text-[10px] text-[#66708A]">{hint}</span>
      ) : null}
    </div>
  );
}

export function NeonSelect({
  label,
  error,
  className,
  id,
  children,
  ...props
}: FieldMeta & SelectHTMLAttributes<HTMLSelectElement>) {
  const inputId = id ?? label.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className="font-mono text-[10.5px] font-semibold uppercase tracking-widest text-[#8B94AD]"
      >
        {label}
      </label>
      <select
        id={inputId}
        className={clsx(baseField, error && 'border-[#FF2E88]/70', className)}
        {...props}
      >
        {children}
      </select>
      {error && <span className="font-mono text-[10.5px] text-[#FF5AA3]">{error}</span>}
    </div>
  );
}

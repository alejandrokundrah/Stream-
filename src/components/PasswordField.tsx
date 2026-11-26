import { useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";

export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  invalid = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-foreground">{label}</span>
      <span
        className={`flex h-14 items-center gap-3 rounded-[var(--field-radius,1rem)] border bg-surface px-4 transition focus-within:border-primary ${
          invalid ? "border-destructive" : "border-foreground/15"
        }`}
      >
        <LockKeyhole className="size-5 shrink-0 text-foreground/60" strokeWidth={1.7} />
        <input
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          required
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <button
          type="button"
          onClick={() => {
            triggerHaptic("selection");
            setVisible((current) => !current);
          }}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="flex size-9 items-center justify-center rounded-full text-foreground/60 transition hover:text-foreground active:scale-90"
        >
          {visible ? (
            <EyeOff className="size-5" strokeWidth={1.7} />
          ) : (
            <Eye className="size-5" strokeWidth={1.7} />
          )}
        </button>
      </span>
    </label>
  );
}

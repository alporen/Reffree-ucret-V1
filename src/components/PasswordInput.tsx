import { useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '../lib/cn';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

export default function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [goster, setGoster] = useState(false);

  return (
    <div className="relative">
      <input
        {...props}
        type={goster ? 'text' : 'password'}
        className={cn('input pr-10', className)}
      />
      <button
        type="button"
        onClick={() => setGoster((v) => !v)}
        aria-label={goster ? 'Şifreyi gizle' : 'Şifreyi göster'}
        aria-pressed={goster}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--muted)] transition-colors hover:text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--green)]/40"
      >
        {goster ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

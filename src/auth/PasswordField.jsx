import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export default function PasswordField({
  id,
  label = 'Password',
  value,
  onChange,
  autoComplete,
  error,
  hint,
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name="password"
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          required
          className={`h-12 w-full rounded-xl border bg-[#0B1120] px-4 pr-12 text-[#F1F5F9]
          placeholder:text-[#64748B] outline-none transition focus:ring-4 focus:ring-[#FF9F43]/15 ${
            error
              ? 'border-[#FB7185] focus:border-[#FB7185]'
              : 'border-[#334155] focus:border-[#FF9F43]'
          }`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((isVisible) => !isVisible)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-2 my-auto flex h-9 w-9 items-center justify-center
          rounded-lg text-[#94A3B8] transition hover:bg-[#1E2D45] hover:text-[#F1F5F9]
          focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF9F43]"
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-[#FB7185]" role="alert">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-[#94A3B8]">{hint}</p>
      )}
    </div>
  )
}

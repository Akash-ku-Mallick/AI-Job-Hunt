import React from 'react';
import { FieldError } from 'react-hook-form';

interface FormInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: FieldError;
}

export const FormInput = React.forwardRef<HTMLInputElement, FormInputProps>(
  ({ label, error, id, className = '', ...props }, ref) => {
    const errorId = error && id ? `${id}-error` : undefined;

    return (
      <div className="space-y-1.5 text-left">
        <label htmlFor={id} className="block text-xs font-mono font-medium text-dark-200">
          {label}
        </label>
        <input
          ref={ref}
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={errorId}
          className={`w-full px-3.5 py-2.5 min-h-[44px] rounded-lg bg-dark-900 border text-base sm:text-sm text-dark-50 placeholder:text-dark-300 transition-colors duration-150 ${
            error
              ? 'border-red-500 focus:border-red-500'
              : 'border-white/[0.08] focus:border-accent'
          } ${className}`}
          {...props}
        />
        {error && (
          <p id={errorId} role="alert" className="text-xs text-red-400 font-mono">
            {error.message}
          </p>
        )}
      </div>
    );
  }
);

FormInput.displayName = 'FormInput';

export default FormInput;

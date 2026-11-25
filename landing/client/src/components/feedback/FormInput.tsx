import React from 'react';
import { FieldError } from 'react-hook-form';

interface FormInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: FieldError;
}

export const FormInput: React.FC<FormInputProps> = ({
  label,
  error,
  id,
  className = '',
  ...props
}) => {
  return (
    <div className="space-y-1.5 text-left">
      <label htmlFor={id} className="block text-xs font-mono uppercase tracking-wider font-bold text-dark-200">
        {label}
      </label>
      <input
        id={id}
        className={`w-full px-4 py-3 rounded-2xl bg-dark-900 border text-xs text-dark-50 placeholder-dark-500 focus:outline-none focus:ring-1 transition-all ${
          error
            ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
            : 'border-white/[0.06] focus:border-accent focus:ring-accent/30'
        } ${className}`}
        {...props}
      />
      {error && (
        <p className="text-[11px] text-red-500 font-mono flex items-center gap-1">
          <span>!</span>
          <span>{error.message}</span>
        </p>
      )}
    </div>
  );
};

export default FormInput;

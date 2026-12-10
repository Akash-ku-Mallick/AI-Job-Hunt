import React from 'react';
import Select, { Props as SelectProps, StylesConfig, GroupBase } from 'react-select';
import { FieldError } from 'react-hook-form';

export interface OptionType {
  value: string;
  label: string;
}

interface NatureSelectProps extends Omit<SelectProps<OptionType, false, GroupBase<OptionType>>, 'styles'> {
  label?: string;
  error?: FieldError;
  id?: string;
}

const customStyles: StylesConfig<OptionType, false, GroupBase<OptionType>> = {
  control: (base, state) => ({
    ...base,
    backgroundColor: '#09090b',
    borderColor: state.isFocused ? '#f97316' : 'rgba(255,255,255,0.08)',
    borderRadius: '0.5rem',
    padding: '2px 4px',
    boxShadow: state.isFocused ? '0 0 0 1px rgba(249,115,22,0.35)' : 'none',
    '&:hover': {
      borderColor: state.isFocused ? '#f97316' : 'rgba(255,255,255,0.16)',
    },
    fontSize: '0.875rem',
    minHeight: '44px',
    cursor: 'pointer',
  }),
  menu: (base) => ({
    ...base,
    backgroundColor: '#111114',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '0.75rem',
    overflow: 'hidden',
    boxShadow: '0 20px 40px -12px rgba(0,0,0,0.65)',
    zIndex: 9999,
  }),
  menuList: (base) => ({
    ...base,
    padding: '4px',
  }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected
      ? '#f97316'
      : state.isFocused
      ? 'rgba(255,255,255,0.06)'
      : 'transparent',
    color: state.isSelected ? '#ffffff' : '#d4d4d8',
    fontWeight: state.isSelected ? 600 : 400,
    fontSize: '0.8125rem',
    borderRadius: '0.5rem',
    padding: '9px 12px',
    cursor: 'pointer',
    transition: 'background-color 140ms ease',
    '&:active': {
      backgroundColor: '#ea580c',
    },
  }),
  singleValue: (base) => ({
    ...base,
    color: '#fafafa',
    fontSize: '0.875rem',
    fontWeight: 500,
  }),
  placeholder: (base) => ({
    ...base,
    color: '#85858b',
    fontSize: '0.875rem',
  }),
  indicatorSeparator: (base) => ({
    ...base,
    backgroundColor: 'rgba(255,255,255,0.08)',
  }),
  dropdownIndicator: (base, state) => ({
    ...base,
    color: state.isFocused ? '#f97316' : '#85858b',
    padding: '6px',
    '&:hover': {
      color: '#fafafa',
    },
  }),
  clearIndicator: (base) => ({
    ...base,
    color: '#85858b',
    '&:hover': {
      color: '#fafafa',
    },
  }),
};

export const NatureSelect: React.FC<NatureSelectProps> = ({
  label,
  error,
  id,
  className = '',
  ...props
}) => {
  const errorId = error && id ? `${id}-error` : undefined;

  return (
    <div className={`space-y-1.5 text-left ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-xs font-mono font-medium text-dark-200">
          {label}
        </label>
      )}
      <Select
        inputId={id}
        styles={customStyles}
        isSearchable={false}
        aria-invalid={Boolean(error)}
        aria-describedby={errorId}
        {...props}
      />
      {error && (
        <p id={errorId} role="alert" className="text-xs text-red-400 font-mono">
          {error.message}
        </p>
      )}
    </div>
  );
};

export default NatureSelect;

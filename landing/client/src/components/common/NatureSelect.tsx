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
    borderColor: state.isFocused ? '#f97316' : 'rgba(255,255,255,0.06)',
    borderRadius: '0.75rem',
    padding: '2px 4px',
    boxShadow: state.isFocused ? '0 0 0 1px rgba(249,115,22,0.35)' : 'none',
    '&:hover': {
      borderColor: state.isFocused ? '#f97316' : 'rgba(255,255,255,0.1)',
    },
    fontSize: '0.75rem',
    minHeight: '42px',
    cursor: 'pointer',
  }),
  menu: (base) => ({
    ...base,
    backgroundColor: '#18181b',
    border: '1px solid rgba(255,255,255,0.06)',
    borderRadius: '0.75rem',
    overflow: 'hidden',
    boxShadow: '0 20px 40px -10px rgba(0,0,0,0.6)',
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
    fontSize: '0.75rem',
    borderRadius: '0.5rem',
    padding: '8px 12px',
    cursor: 'pointer',
    transition: 'background-color 0.15s ease',
    '&:active': {
      backgroundColor: '#f97316',
    },
  }),
  singleValue: (base) => ({
    ...base,
    color: '#fafafa',
    fontSize: '0.75rem',
    fontWeight: 500,
  }),
  placeholder: (base) => ({
    ...base,
    color: 'rgba(161,161,170,0.6)',
    fontSize: '0.75rem',
  }),
  indicatorSeparator: (base) => ({
    ...base,
    backgroundColor: 'rgba(255,255,255,0.06)',
  }),
  dropdownIndicator: (base, state) => ({
    ...base,
    color: state.isFocused ? '#f97316' : '#71717a',
    padding: '6px',
    '&:hover': {
      color: '#f97316',
    },
  }),
  clearIndicator: (base) => ({
    ...base,
    color: '#71717a',
    '&:hover': {
      color: '#f97316',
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
  return (
    <div className={`space-y-1.5 text-left ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-xs font-mono uppercase tracking-wider text-dark-300">
          {label}
        </label>
      )}
      <Select
        id={id}
        styles={customStyles}
        isSearchable={false}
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

export default NatureSelect;

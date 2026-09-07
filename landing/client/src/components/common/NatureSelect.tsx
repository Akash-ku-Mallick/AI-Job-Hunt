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
    backgroundColor: '#faf1eb',
    borderColor: state.isFocused ? '#c96e36' : '#eac5ae',
    borderRadius: '0.75rem', // rounded-xl
    padding: '2px 4px',
    boxShadow: state.isFocused ? '0 0 0 1px rgba(201, 110, 54, 0.35)' : 'none',
    '&:hover': {
      borderColor: state.isFocused ? '#c96e36' : '#dfa886',
    },
    fontSize: '0.75rem', // text-xs
    minHeight: '42px',
    cursor: 'pointer',
  }),
  menu: (base) => ({
    ...base,
    backgroundColor: '#faf1eb',
    border: '1px solid #eac5ae',
    borderRadius: '0.75rem',
    overflow: 'hidden',
    boxShadow: '0 20px 25px -5px rgba(81, 44, 21, 0.15), 0 8px 10px -6px rgba(81, 44, 21, 0.1)',
    zIndex: 9999,
  }),
  menuList: (base) => ({
    ...base,
    padding: '4px',
  }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected
      ? '#c96e36'
      : state.isFocused
      ? '#f4e2d7'
      : 'transparent',
    color: state.isSelected ? '#faf1eb' : '#28160b',
    fontWeight: state.isSelected ? 600 : 400,
    fontSize: '0.75rem',
    borderRadius: '0.5rem',
    padding: '8px 12px',
    cursor: 'pointer',
    transition: 'background-color 0.15s ease',
    '&:active': {
      backgroundColor: '#c96e36',
    },
  }),
  singleValue: (base) => ({
    ...base,
    color: '#28160b',
    fontSize: '0.75rem',
    fontWeight: 500,
  }),
  placeholder: (base) => ({
    ...base,
    color: 'rgba(121, 66, 32, 0.6)',
    fontSize: '0.75rem',
  }),
  indicatorSeparator: (base) => ({
    ...base,
    backgroundColor: 'rgba(234, 197, 174, 0.6)',
  }),
  dropdownIndicator: (base, state) => ({
    ...base,
    color: state.isFocused ? '#c96e36' : '#794220',
    padding: '6px',
    '&:hover': {
      color: '#c96e36',
    },
  }),
  clearIndicator: (base) => ({
    ...base,
    color: '#794220',
    '&:hover': {
      color: '#c96e36',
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
        <label htmlFor={id} className="block text-xs font-mono uppercase tracking-wider text-[#794220]">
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
          <span>⚠</span>
          <span>{error.message}</span>
        </p>
      )}
    </div>
  );
};

export default NatureSelect;

// GenericSelect.tsx
import React from "react";
import { FilterOption } from "@/lib/utils/types.utils";

export type GenericSelectProps = {
  id: string;
  type?: "select" | "text" | "checkbox" | "file";
  label?: string;
  placeholder?: string;
  accept?: string;                      // for file inputs
  options?: FilterOption[];             // for selects
  value: string | number | boolean | File | null;
  onChange: (value: any) => void;
  parseValue?: (raw: string) => any;    // only used for <select>
};

export function GenericFilter({
  id,
  type = "select",
  label,
  placeholder,
  accept,
  options = [],
  value,
  onChange,
  parseValue,
}: GenericSelectProps) {
  // 1) FILE
  if (type === "file") {
    return (
      <label htmlFor={id}>
        {label}
        <input
          id={id}
          type="file"
          accept={accept}
          onChange={(e) => onChange(e.target.files?.[0] ?? null)}
        />
      </label>
    );
  }

  // 2) CHECKBOX
  if (type === "checkbox") {
    return (
      <label htmlFor={id}  className="h-100 f-row a-center">
        <input className="h-100 mt-4 mr-3"
          id={id}
          type="checkbox"
          checked={!!value}
          onChange={(e) => onChange(e.target.checked)}
        />{" "}
        {label}
      </label>
    );
  }

  // 3) TEXT INPUT
  if (type === "text") {
    return (
      <label htmlFor={id}>
        {label ?? placeholder}
        <input
          id={id}
          type="text"
          placeholder={placeholder}
          value={String(value || "")}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    );
  }

  // 4) SELECT (default)
  return (
    <select
      id={id}
      value={String(value || "")}
      onChange={(e) => {
        const raw = e.target.value;
        const parsed = parseValue ? parseValue(raw) : raw || null;
        onChange(parsed);
      }}
    >
      <option value="">{placeholder}</option>
      {options.map((opt) => (
        <option key={opt.id} value={opt.id}>
          {opt.label ?? opt.id}
        </option>
      ))}
    </select>
  );
}

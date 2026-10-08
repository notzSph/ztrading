// GenericSelect.tsx
import React from "react";
import { FilterOption } from "@/lib/utils/types.utils";
import styles from "./genericFilter.module.scss";

export type GenericSelectProps = {
  id: string;
  type?: "select" | "text" | "checkbox" | "file";
  label?: string;
  placeholder?: string;
  accept?: string;                      // for file inputs
  options?: FilterOption[];             // for selects
  value: string | number | boolean | File | null;
  onChange: (value: unknown) => void;
  parseValue?: (raw: string) => unknown;    // only used for <select>
  appearance?: "default" | "chip";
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
  appearance = "default",
}: GenericSelectProps) {
  const isChip = appearance === "chip";

  if (type === "file") {
    return (
      <label htmlFor={id} className={styles.field}>
        <span className={styles.fieldLabel}>{label}</span>
        <input
          id={id}
          type="file"
          accept={accept}
          className={styles.input}
          onChange={(e) => onChange(e.target.files?.[0] ?? null)}
        />
      </label>
    );
  }

  if (type === "checkbox") {
    return (
      <label htmlFor={id} className={`${styles.checkboxField} ${isChip ? styles.chipCheckboxField : ""}`}>
        <input
          id={id}
          type="checkbox"
          className={styles.checkbox}
          checked={!!value}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className={styles.checkboxLabel}>{label}</span>
      </label>
    );
  }

  if (type === "text") {
    return (
      <label htmlFor={id} className={styles.field}>
        <span className={styles.fieldLabel}>{label ?? placeholder}</span>
        <input
          id={id}
          type="text"
          placeholder={placeholder}
          className={styles.input}
          value={String(value || "")}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    );
  }

  return (
    <label htmlFor={id} className={`${styles.field} ${isChip ? styles.chipField : ""}`}>
      {!isChip ? <span className={styles.fieldLabel}>{placeholder}</span> : null}
      <select
        id={id}
        className={styles.select}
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
    </label>
  );
}

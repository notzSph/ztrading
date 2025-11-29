// components/FilterBar.tsx
import React from "react";
import { GenericFilter as GenericFilter } from "@/lib/ui/genericFilter/genericFilter";
import styles from "./filterBar.module.scss";

export type FilterOption = {
  id: string | number;
  label?: string;
};


/** TODO
 * CSS Refactor 
 * Types Export
 */
export type FilterDefinition<T extends string> =
  | { key: T; type: "file";       label: string;          accept?: string }
  | { key: T; type: "checkbox";   label: string }
  | { key: T; type: "text";       placeholder: string;    label?: string }
  | { key: T; type: "select";     placeholder: string;    options: FilterOption[];    parseValue?: (value: string) => any };

export interface FilterBarProps<T extends string> {
  filters: Partial<Record<T, any>>;
  filterDefinitions: FilterDefinition<T>[];
  onChangeFilter: (key: T, value: any) => void;
  onRefresh?: () => void;
}

export function FilterBar<T extends string>({
  filters,
  filterDefinitions,
  onChangeFilter,
  onRefresh
}: FilterBarProps<T>) {
  return (
    <div className={`${styles.filterBar} w-100 f-row j-between a-center `}>
      {filterDefinitions.map((def) => (
        <GenericFilter
          key={def.key}
          id={def.key}
          type={def.type}
          // file & checkbox use `label`
          label={def.type === "file" || def.type === "checkbox" ? def.label : undefined}
          // text & select use `placeholder`
          placeholder={def.type === "text" || def.type === "select" ? def.placeholder : undefined}
          // file accepts
          accept={def.type === "file" ? def.accept : undefined}
          // select options
          options={def.type === "select" ? def.options : []}
          // select parsing
          parseValue={def.type === "select" ? def.parseValue : undefined}
          // normalize value per type
          value={
            def.type === "checkbox"
              ? !!filters[def.key]
              : def.type === "file"
              ? (filters[def.key] as File) || null
              : filters[def.key] ?? ""
          }
          onChange={(val) => onChangeFilter(def.key, val)}
        />
      ))}
      <button onClick={onRefresh}>Refresh Stats</button>
    </div>
  );
}

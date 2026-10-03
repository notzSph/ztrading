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
  | { key: T; type: "select";     placeholder: string;    options: FilterOption[];    parseValue?: (value: string) => unknown };

export interface FilterBarProps<T extends string> {
  filters: Partial<Record<T, unknown>>;
  filterDefinitions: FilterDefinition<T>[];
  onChangeFilter: (key: T, value: unknown) => void;
  onRefresh?: () => void;
  variant?: "panel" | "toolbar";
}

function getFilterValue<T extends string>(
  definition: FilterDefinition<T>,
  value: unknown
): string | number | boolean | File | null {
  if (definition.type === "checkbox") {
    return !!value;
  }

  if (definition.type === "file") {
    return value instanceof File ? value : null;
  }

  if (typeof value === "string" || typeof value === "number") {
    return value;
  }

  return "";
}

export function FilterBar<T extends string>({
  filters,
  filterDefinitions,
  onChangeFilter,
  onRefresh,
  variant = "panel",
}: FilterBarProps<T>) {
  const layoutClasses = variant === "toolbar" ? "a-end j-start" : "a-end j-between w-100";

  return (
    <div className={`${styles.filterBar} ${variant === "toolbar" ? styles.toolbar : ""} ${layoutClasses}`}>
      <div className={`${styles.filters} a-end f-wrap`}>
        {filterDefinitions.map((def) => (
          <GenericFilter
            key={def.key}
            id={def.key}
            type={def.type}
            label={def.type === "file" || def.type === "checkbox" ? def.label : undefined}
            placeholder={def.type === "text" || def.type === "select" ? def.placeholder : undefined}
            accept={def.type === "file" ? def.accept : undefined}
            options={def.type === "select" ? def.options : []}
            parseValue={def.type === "select" ? def.parseValue : undefined}
            appearance={variant === "toolbar" ? "chip" : "default"}
            value={getFilterValue(def, filters[def.key])}
            onChange={(val) => onChangeFilter(def.key, val)}
          />
        ))}
      </div>
      {onRefresh ? (
        <button type="button" className={styles.refreshButton} onClick={onRefresh}>
          {variant === "toolbar" ? "Refresh" : "Refresh stats"}
        </button>
      ) : null}
    </div>
  );
}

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
}

export function FilterBar<T extends string>({
  filters,
  filterDefinitions,
  onChangeFilter,
  onRefresh
}: FilterBarProps<T>) {
  return (
    <div className={styles.filterBar}>
      <div className={styles.filters}>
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
      </div>
      <button type="button" className={styles.refreshButton} onClick={onRefresh}>
        Refresh Stats
      </button>
    </div>
  );
}

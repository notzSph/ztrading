import { METRIC_CATEGORIES } from "./const.utils";

export function goToBlank(url: string) {
    window.open(url, '_blank');
}

/**
 * Inserts exact zero‐crossing points at fractional x:
 * if value[i] and value[i+1] have opposite signs, we linearly
 * interpolate the x where it hits zero and insert { x: fx, value: 0 }.
 */
export function withZeroCrossings(
    base: { x: number; value: number }[]
): { x: number; value: number }[] {
    const out: { x: number; value: number }[] = [];
    for (let i = 0; i < base.length - 1; i++) {
        const curr = base[i];
        const next = base[i + 1];
        out.push(curr);

        // detect sign flip
        if (curr.value * next.value < 0) {
            const frac = curr.value / (curr.value - next.value);
            const crossX = curr.x + frac;
            out.push({ x: crossX, value: 0 });
        }
    }
    out.push(base[base.length - 1]);
    return out;
}

/**
 * Given a flat stats object, returns an array of { title, data } for each category.
 */
export interface CategoryMetrics {
  title: string;
  data: Record<string, number | number[]>;
  chartType: "line" | "bar" | "gauge";
}
export function groupMetricsIntoCategories(data: Record<string, unknown> | null | undefined) {
  // 1) Guard against no data
  if (!data || typeof data !== "object") return [];

  // 2) Build categories, only keeping those with at least one key
  return METRIC_CATEGORIES.map(({ title, keys, chartType }) => {
    const categoryData: Record<string, number | number[]> = {};
    keys.forEach((k) => {
      const value = data[k];
      if (
        Object.prototype.hasOwnProperty.call(data, k) &&
        (typeof value === "number" || Array.isArray(value))
      ) {
        categoryData[k] = value as number | number[];
      }
    });
    return { title, data: categoryData, chartType };
  }).filter((c) => Object.keys(c.data).length > 0);
}

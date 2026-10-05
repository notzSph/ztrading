import type { CSSProperties } from "react";

import styles from "./genericChips.module.scss";

type GenericChipsProps = {
  items: string[];
  color?: string;
  className?: string;
  label?: string;
};

export function GenericChips({
  items,
  color = "var(--accent)",
  className = "",
  label,
}: GenericChipsProps) {
  if (items.length === 0) return null;

  return (
    <ul
      className={`${styles.chips} ${className} f-wrap mt-4 g-3`}
      style={{ "--generic-chips-signal": color } as CSSProperties}
      aria-label={label}
    >
      {items.map((item) => (
        <li key={item} className={`${styles.chip} ia-center code uppercase`}>{item}</li>
      ))}
    </ul>
  );
}

import type { CSSProperties } from "react";

import styles from "./zspinachCardVisual.module.scss";

// Ported from /work/ztrading/utils/zspinach/src/lib/ui/genericCard/genericCard.tsx
// CardVisual. Motion is expressed with local CSS because zTrading does not depend on motion/react.
export type ZspinachCardVisualKind =
  | "bars"
  | "graph"
  | "scan"
  | "grid"
  | "pulse"
  | "matrix"
  | "shield"
  | "type";

export function ZspinachCardVisual({ kind }: { kind: ZspinachCardVisualKind }) {
  if (kind === "bars") {
    return (
      <span className={`${styles.visual} ${styles.bars}`}>
        {[3, 5, 2, 6, 4, 5].map((height, index) => (
          <span
            key={index}
            className={styles.bar}
            style={{ "--bar-min": `${height * 2}px`, "--bar-height": `${height * 4}px`, "--bar-delay": `${index * 0.15}s` } as CSSProperties}
          />
        ))}
      </span>
    );
  }

  if (kind === "graph") {
    return (
      <svg width="36" height="24" viewBox="0 0 36 24" className={`${styles.visual} ${styles.svg}`}>
        <path className={styles.graphPath} d="M0 18 L8 12 L16 16 L24 6 L36 10" fill="none" stroke="currentColor" strokeWidth="1" />
      </svg>
    );
  }

  if (kind === "scan") {
    return <span className={`${styles.visual} ${styles.scan}`}><span className={styles.scanLine} /></span>;
  }

  if (kind === "grid") {
    return (
      <span className={`${styles.visual} ${styles.grid}`}>
        {Array.from({ length: 9 }).map((_, index) => (
          <span
            key={index}
            className={styles.gridCell}
            style={{ "--cell-delay": `${(index % 3) * 0.2 + Math.floor(index / 3) * 0.1}s` } as CSSProperties}
          />
        ))}
      </span>
    );
  }

  if (kind === "pulse") {
    return (
      <svg width="36" height="24" viewBox="0 0 36 24" className={`${styles.visual} ${styles.svg}`}>
        <path d="M0 12 L10 12 L13 4 L17 20 L21 12 L36 12" stroke="currentColor" strokeWidth="1" fill="none" />
      </svg>
    );
  }

  if (kind === "matrix") {
    return (
      <span className={`${styles.visual} ${styles.matrix}`}>
        {[0, 1, 2, 3].map((index) => <span key={index} className={`${styles.matrixCell} ${index === 1 || index === 2 ? styles.matrixCellActive : ""}`} />)}
      </span>
    );
  }

  if (kind === "shield") {
    return (
      <svg width="20" height="22" viewBox="0 0 20 22" className={`${styles.visual} ${styles.svg}`}>
        <path d="M10 1 L19 5 V12 C19 17 14 20 10 21 C6 20 1 17 1 12 V5 Z" stroke="currentColor" strokeWidth="1" fill="none" />
        <circle cx="10" cy="11" r="1.5" fill="currentColor" />
      </svg>
    );
  }

  return <span className={`${styles.visual} ${styles.type}`}>Aa</span>;
}

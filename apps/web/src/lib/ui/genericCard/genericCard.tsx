"use client";

import { motion } from "motion/react";
import type { CSSProperties, ReactNode } from "react";

import { GenericChips } from "@/lib/ui/genericChips/genericChips";
import styles from "./genericCard.module.scss";

export type GenericCardVisualKind =
  | "bars"
  | "graph"
  | "scan"
  | "grid"
  | "pulse"
  | "matrix"
  | "shield"
  | "type";

export type GenericCardVariant = "capability" | "panel" | "process" | "build";

type GenericCardGridProps = {
  children: ReactNode;
  variant: "build" | "panel";
};

export function GenericCardGrid({ children, variant }: GenericCardGridProps) {
  const variantClass = variant === "build" ? styles.gridBuild : styles.gridPanel;
  return <div className={`${styles.gridWrapper} ${variantClass}`}>{children}</div>;
}

type GenericCardProps = {
  href?: string;
  index: string;
  title: string;
  body: string | string[];
  detail?: string;
  chips?: string[];
  color?: string;
  icon?: ReactNode;
  visual?: GenericCardVisualKind;
  as?: "a" | "div" | "li";
  variant?: GenericCardVariant;
  className?: string;
  ariaLabel?: string;
  animationDelay?: number;
  showSignal?: boolean;
  showDetailArrow?: boolean;
};

export function GenericCard({
  href,
  index,
  title,
  body,
  detail,
  chips = [],
  color = "var(--accent)",
  icon,
  visual = "type",
  as = href ? "a" : "div",
  variant = "capability",
  className,
  ariaLabel,
  animationDelay = 0,
  showSignal = variant === "capability",
  showDetailArrow = true,
}: GenericCardProps) {
  const cardClass = `${styles.card} ${styles[variant]}${className ? ` ${className}` : ""}`;
  const style = { "--generic-card-signal": color } as CSSProperties;
  const visualNode = icon ? <span className={styles.icon}>{icon}</span> : <CardVisual kind={visual} />;
  const detailText = showDetailArrow ? `→ ${detail}` : detail;

  if (variant === "build") {
    const buildContent = (
      <>
        {icon}
        <span className={styles.buildLabel}>{title}</span>
      </>
    );

    if (as === "a" && href) {
      return (
        <motion.a
          href={href}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2 }}
          className={cardClass}
          aria-label={ariaLabel ?? `Read more about ${title}`}
          style={style}
        >
          {buildContent}
        </motion.a>
      );
    }

    return (
      <motion.div
        whileHover={{ y: -2 }}
        transition={{ duration: 0.2 }}
        className={cardClass}
        style={style}
      >
        {buildContent}
      </motion.div>
    );
  }

  const content = (
    <>
      <div className={styles.glow} />
      <span className={styles.rail} aria-hidden="true" />
      {showSignal && (
        <motion.span
          aria-hidden
          className={styles.signal}
          animate={{ opacity: [0.35, 1, 0.35] }}
          transition={{ duration: 2.4, repeat: Infinity, delay: animationDelay }}
        />
      )}
      <div className={styles.topline}>
        <span className={styles.index}>{index}</span>
        {visualNode}
      </div>
      <div className={styles.content}>
        <h3 className={styles.title}>{title}</h3>
        <GenericChips items={chips} color={color} label={`${title} deliverables`} />
        <p className={styles.body}>{body}</p>
        {detail && (
          <div className={styles.detailWrap}>
            <p className={styles.detail}>{detailText}</p>
          </div>
        )}
      </div>
    </>
  );

  if (as === "li") {
    return (
      <motion.li
        whileHover={{ y: -4 }}
        transition={{ duration: 0.3 }}
        className={cardClass}
        style={style}
      >
        {content}
      </motion.li>
    );
  }

  if (as === "div" || !href) {
    return (
      <motion.div
        whileHover={{ y: -4 }}
        transition={{ duration: 0.3 }}
        className={cardClass}
        style={style}
      >
        {content}
      </motion.div>
    );
  }

  return (
    <motion.a
      href={href}
      whileHover={{ y: -4 }}
      transition={{ duration: 0.3 }}
      className={cardClass}
      aria-label={ariaLabel ?? `Read more about ${title}`}
      style={style}
    >
      {content}
    </motion.a>
  );
}

function CardVisual({ kind }: { kind: GenericCardVisualKind }) {
  if (kind === "bars") {
    return (
      <div className={`${styles.visual} ${styles.bars}`}>
        {[3, 5, 2, 6, 4, 5].map((height, index) => (
          <motion.span
            key={index}
            className={styles.bar}
            initial={{ height: 4 }}
            animate={{ height: [height * 2, height * 4, height * 2] }}
            transition={{ duration: 1.6, repeat: Infinity, delay: index * 0.15 }}
          />
        ))}
      </div>
    );
  }

  if (kind === "graph") {
    return (
      <svg width="36" height="24" viewBox="0 0 36 24" className={`${styles.visual} ${styles.svg}`}>
        <motion.path
          d="M0 18 L8 12 L16 16 L24 6 L36 10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 2, repeat: Infinity, repeatType: "reverse" }}
        />
      </svg>
    );
  }

  if (kind === "scan") {
    return (
      <div className={`${styles.visual} ${styles.scan}`}>
        <motion.span
          className={styles.scanLine}
          animate={{ left: ["0%", "100%", "0%"] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }}
        />
      </div>
    );
  }

  if (kind === "grid") {
    return (
      <div className={`${styles.visual} ${styles.grid}`}>
        {Array.from({ length: 9 }).map((_, index) => (
          <motion.span
            key={index}
            className={styles.gridCell}
            animate={{ opacity: [0.42, 1, 0.42] }}
            transition={{
              duration: 2,
              repeat: Infinity,
              delay: (index % 3) * 0.2 + Math.floor(index / 3) * 0.1,
            }}
          />
        ))}
      </div>
    );
  }

  if (kind === "pulse") {
    return (
      <svg width="36" height="24" viewBox="0 0 36 24" className={`${styles.visual} ${styles.svg}`}>
        <path
          d="M0 12 L10 12 L13 4 L17 20 L21 12 L36 12"
          stroke="currentColor"
          strokeWidth="1"
          fill="none"
        />
      </svg>
    );
  }

  if (kind === "matrix") {
    return (
      <div className={`${styles.visual} ${styles.matrix}`}>
        {[0, 1, 2, 3].map((index) => (
          <span
            key={index}
            className={`${styles.matrixCell} ${
              index === 1 || index === 2 ? styles.matrixCellActive : ""
            }`}
          />
        ))}
      </div>
    );
  }

  if (kind === "shield") {
    return (
      <svg width="20" height="22" viewBox="0 0 20 22" className={`${styles.visual} ${styles.svg}`}>
        <path
          d="M10 1 L19 5 V12 C19 17 14 20 10 21 C6 20 1 17 1 12 V5 Z"
          stroke="currentColor"
          strokeWidth="1"
          fill="none"
        />
        <circle cx="10" cy="11" r="1.5" fill="currentColor" />
      </svg>
    );
  }

  return <span className={`${styles.visual} ${styles.type}`}>Aa</span>;
}

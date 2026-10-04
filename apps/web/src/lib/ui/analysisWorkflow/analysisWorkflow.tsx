import Link from "next/link";
import type { ReactNode } from "react";

import styles from "./analysisWorkflow.module.scss";

type Stage = "configuration" | "results";
type StateTone = "neutral" | "loading" | "error" | "warning";

export function AnalysisHeader({
  eyebrow,
  title,
  description,
  meta,
  showModelsLink = true,
  breadcrumbs,
}: {
  eyebrow: string;
  title: string;
  description: ReactNode;
  meta?: ReactNode;
  showModelsLink?: boolean;
  breadcrumbs?: ReadonlyArray<{ label: string; href?: string }>;
}) {
  return (
    <header className={`${styles.header} f-column`}>
      <div className={`${styles.headerTop} f-row j-between a-center f-wrap`}>
        <div className={`${styles.headerContext} f-column`}>
          {breadcrumbs?.length ? <nav className={`${styles.breadcrumbs} f-row f-wrap`} aria-label="Breadcrumb">{breadcrumbs.map((item, index) => <span key={`${item.label}-${index}`}>{index ? <span className={styles.breadcrumbSeparator} aria-hidden="true">/</span> : null}{item.href ? <Link href={item.href}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}</span>)}</nav> : null}
          <span className={`${styles.eyebrow} uppercase`}>{eyebrow}</span>
        </div>
        {showModelsLink && !breadcrumbs?.some((item) => item.href === "/models") ? <Link href="/models" className={styles.backLink}>All models</Link> : null}
      </div>
      <div className={`${styles.titleRow} f-row j-between a-end f-wrap`}>
        <div className={`${styles.titleGroup} f-column`}>
          <h1>{title}</h1>
        </div>
        <div className={`${styles.descriptionGroup} f-column`}>
          <p>{description}</p>
          {meta ? <div className={`${styles.meta} f-row f-wrap`}>{meta}</div> : null}
        </div>
      </div>
    </header>
  );
}

export function AnalysisSection({
  stage,
  title,
  description,
  children,
  className = "",
}: {
  stage: Stage;
  title?: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const labelledBy = title ? `${stage}-title` : undefined;
  return (
    <section
      id={stage}
      className={`${styles.section} f-column ${className}`}
      aria-labelledby={labelledBy}
      aria-label={title ? undefined : stage === "configuration" ? "Analysis controls" : "Analysis results"}
    >
      {title || description ? (
        <div className={`${styles.sectionHeader} f-column`}>
          {title ? <h2 id={labelledBy}>{title}</h2> : null}
          {description ? <p>{description}</p> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function AnalysisState({
  tone = "neutral",
  children,
  live = false,
}: {
  tone?: StateTone;
  children: ReactNode;
  live?: boolean;
}) {
  const role = tone === "error" ? "alert" : live || tone === "loading" ? "status" : undefined;
  return (
    <div
      className={`${styles.state} ${styles[tone]}`}
      role={role}
      aria-live={live || tone === "loading" ? "polite" : undefined}
    >
      {children}
    </div>
  );
}

export function AnalysisTableFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`${styles.tableFrame} ${className}`}>{children}</div>;
}

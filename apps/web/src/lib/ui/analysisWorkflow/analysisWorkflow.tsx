import Link from "next/link";
import type { ReactNode } from "react";

import styles from "./analysisWorkflow.module.scss";

type Stage = "configuration" | "execution" | "results";
type StateTone = "neutral" | "loading" | "error" | "warning";

const STAGES: Array<{ id: Stage; number: string; label: string }> = [
  { id: "configuration", number: "01", label: "Configuration" },
  { id: "execution", number: "02", label: "Execution" },
  { id: "results", number: "03", label: "Results" },
];

export function AnalysisHeader({
  eyebrow,
  title,
  description,
  meta,
  showModelsLink = true,
}: {
  eyebrow: string;
  title: string;
  description: ReactNode;
  meta?: ReactNode;
  showModelsLink?: boolean;
}) {
  return (
    <header className={`${styles.header} f-column`}>
      <div className={`${styles.headerTop} f-row j-between a-center f-wrap`}>
        <span className={`${styles.eyebrow} uppercase`}>{eyebrow}</span>
        {showModelsLink ? <Link href="/models" className={styles.backLink}>All models</Link> : null}
      </div>
      <div className={`${styles.titleGroup} f-column`}>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {meta ? <div className={`${styles.meta} f-row f-wrap`}>{meta}</div> : null}
    </header>
  );
}

export function AnalysisStages({ active }: { active?: Stage }) {
  return (
    <nav className={`${styles.stages} f-row f-wrap`} aria-label="Analysis workflow">
      {STAGES.map((stage) => (
        <a
          key={stage.id}
          href={`#${stage.id}`}
          className={`${styles.stage} f-row a-center ${active === stage.id ? styles.activeStage : ""}`}
          aria-current={active === stage.id ? "step" : undefined}
        >
          <span className={styles.stageNumber}>{stage.number}</span>
          <span>{stage.label}</span>
        </a>
      ))}
    </nav>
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
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const stageNumber = STAGES.find((item) => item.id === stage)?.number;
  return (
    <section id={stage} className={`${styles.section} f-column ${className}`} aria-labelledby={`${stage}-title`}>
      <div className={`${styles.sectionHeader} f-row a-start`}>
        <span className={styles.sectionNumber}>{stageNumber}</span>
        <div className={`${styles.sectionCopy} f-column`}>
          <span className={`${styles.sectionLabel} uppercase`}>{stage}</span>
          <h2 id={`${stage}-title`}>{title}</h2>
          {description ? <p>{description}</p> : null}
        </div>
      </div>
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

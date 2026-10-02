import Link from "next/link";
import { FaArrowRight, FaBalanceScale, FaClock, FaSignal, FaCrosshairs, FaStream, FaChartLine } from "react-icons/fa";

import { AnalysisHeader, AnalysisSection, AnalysisStages } from "@/lib/ui/analysisWorkflow/analysisWorkflow";

import styles from "./models.module.scss";

const MODELS = [
  { title: "Seasonal Tendencies", description: "Compare normalized calendar-year return paths across historical lookbacks.", href: "/seasonality", Icon: FaChartLine, label: "Higher timeframe" },
  {
    title: "COT Positioning",
    description: "Track commercial long, short and net positions, weekly change and historical extremes from the CFTC.",
    href: "/cot",
    Icon: FaChartLine,
    label: "Weekly positioning",
  },
  {
    title: "Sequence",
    description: "Track the 31h30 New York sequence cycle: previous and next opens, fixed price bands, hit rate and time-to-hit.",
    href: "/sequence",
    Icon: FaStream,
    label: "Time + price cycle",
  },
  {
    title: "Correlation",
    description: "Measure how instruments move together so exposure is deliberate instead of accidentally duplicated.",
    href: "/correlations",
    Icon: FaBalanceScale,
    label: "Cross-market relationships",
  },
  {
    title: "Sessions",
    description: "Break performance and directional behaviour down by trading session, timing window and market hand-off.",
    href: "/sessions",
    Icon: FaClock,
    label: "Time-based analysis",
  },
  {
    title: "PO3",
    description: "Time and volume research for +PO3 and -PO3: directional-bar timing, delta and CVD at the event.",
    href: "/directional-bars",
    Icon: FaSignal,
    label: "Time + volume model",
  },
  {
    title: "Key-Level Order Flow",
    description: "Measure delta and CVD confirmation, rejection and divergence at prior hour, day, week and month extremes.",
    href: "/key-level-flow",
    Icon: FaCrosshairs,
    label: "Order-flow reference",
  },
  {
    title: "Liquidity Sweep / Reclaim",
    description: "Test first sweeps of prior day or week extremes, then compare reclaim and continuation outcomes.",
    href: "/sweep-reclaim",
    Icon: FaCrosshairs,
    label: "Event study",
  },
];

export default function ModelsClient() {
  return (
    <main className={`${styles.page} f-column`}>
      <AnalysisHeader
        eyebrow="Research workspace"
        title="Models"
        description="Focused analysis tools for validating market behaviour before it turns into a trading decision. Every model follows the same configuration, execution, and results path."
        showModelsLink={false}
      />
      <AnalysisStages />

      <AnalysisSection
        stage="configuration"
        title="Choose a research model"
        description="Start with the question you want to test. Each workspace keeps its existing market, date, timeframe, and method defaults."
      >
        <div className={styles.grid} aria-label="Available models">
          {MODELS.map(({ title, description, href, Icon, label }) => (
            <Link key={href} href={href} className={styles.card}>
              <div className={`${styles.cardHeader} f-row j-between a-center`}>
                <span className={`${styles.iconWrap} flex-center-all`}><Icon size={20} /></span>
                <span className={`${styles.label} uppercase`}>{label}</span>
              </div>
              <div className={styles.cardContent}>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
              <span className={`${styles.cardAction} f-row a-center`}>Configure model <FaArrowRight size={13} /></span>
            </Link>
          ))}
        </div>
      </AnalysisSection>

      <div className={styles.workflowTail}>
        <AnalysisSection
          stage="execution"
          title="Run the configured study"
          description="Each model makes its existing request only when its workflow calls for it—on demand or automatically for live reference data."
        >
          <p className={styles.workflowNote}>Loading, validation, and API errors stay visible beside the run context so the result is never separated from how it was produced.</p>
        </AnalysisSection>
        <AnalysisSection
          stage="results"
          title="Review evidence in context"
          description="Tables, charts, metrics, and interactive breakdowns remain tied to the active configuration for a traceable research read."
        >
          <p className={styles.workflowNote}>Use the result as descriptive evidence, then return to Configuration when you want to test another market or assumption.</p>
        </AnalysisSection>
      </div>
    </main>
  );
}

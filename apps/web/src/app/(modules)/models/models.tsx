import Link from "next/link";
import { FaArrowRight, FaBalanceScale, FaClock, FaSignal, FaCrosshairs, FaStream, FaChartLine } from "react-icons/fa";

import { AnalysisHeader } from "@/lib/ui/analysisWorkflow/analysisWorkflow";

import styles from "./models.module.scss";

const MODELS = [
  { title: "Seasonal Tendencies", description: "Normalized calendar-year return paths across historical lookbacks.", href: "/seasonality", Icon: FaChartLine, label: "Higher timeframe" },
  { title: "COT Positioning", description: "Commercial positioning, weekly change and historical extremes.", href: "/cot", Icon: FaChartLine, label: "Weekly positioning" },
  { title: "Sequence", description: "31h30 cycle opens, price bands, hit rate and time-to-hit.", href: "/sequence", Icon: FaStream, label: "Time + price cycle" },
  { title: "Correlation", description: "Cross-market relationships and duplicated exposure.", href: "/correlations", Icon: FaBalanceScale, label: "Cross-market" },
  { title: "Sessions", description: "Performance and direction by session window and hand-off.", href: "/sessions", Icon: FaClock, label: "Time-based" },
  { title: "PO3", description: "Directional-bar timing, delta and CVD at the event.", href: "/directional-bars", Icon: FaSignal, label: "Time + volume" },
  { title: "Key-Level Order Flow", description: "Flow confirmation, rejection and divergence at prior extremes.", href: "/key-level-flow", Icon: FaCrosshairs, label: "Order flow" },
  { title: "Liquidity Sweep / Reclaim", description: "First sweeps of prior extremes and their forward outcomes.", href: "/sweep-reclaim", Icon: FaCrosshairs, label: "Event study" },
];

export default function ModelsClient() {
  return (
    <main className={`${styles.page} f-column`}>
      <AnalysisHeader
        eyebrow="Research workspace"
        title="Models"
        description="Choose a model, configure the study, and review the evidence."
        showModelsLink={false}
      />
      <nav className={styles.grid} aria-label="Available models">
        {MODELS.map(({ title, description, href, Icon, label }) => (
          <Link key={href} href={href} className={`${styles.card} f-row a-center`}>
            <span className={`${styles.iconWrap} flex-center-all`}><Icon size={17} /></span>
            <span className={`${styles.cardContent} f-column`}>
              <span className={`${styles.label} uppercase`}>{label}</span>
              <strong>{title}</strong>
              <span>{description}</span>
            </span>
            <FaArrowRight className={styles.arrow} size={13} aria-hidden="true" />
          </Link>
        ))}
      </nav>
    </main>
  );
}

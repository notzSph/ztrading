import Link from "next/link";
import type { ComponentType } from "react";
import {
  FaBalanceScale,
  FaBuilding,
  FaChartLine,
  FaExchangeAlt,
  FaFileAlt,
} from "react-icons/fa";

import styles from "./homeLanding.module.scss";

type HomeLandingUser = {
  username: string;
  organization_id?: number | null;
  organization?: {
    name: string;
  } | null;
  is_organization_admin?: boolean;
};

type HubLink = {
  title: string;
  href: string;
  description: string;
  Icon: ComponentType<{ size?: number }>;
};

const HUB_LINKS: HubLink[] = [
  {
    title: "Tradelog",
    href: "/tradelog",
    description:
      "Import trades, review the journal, and open instrument, market, and account drill-down pages.",
    Icon: FaExchangeAlt,
  },
  {
    title: "Performance",
    href: "/performance",
    description:
      "Review grouped analytics, compare scopes, and jump into the detail pages from metric groups.",
    Icon: FaChartLine,
  },
  {
    title: "Daily",
    href: "/daily",
    description:
      "Review daily PnL on the calendar and drill into the trades behind each session.",
    Icon: FaFileAlt,
  },
  {
    title: "Correlations",
    href: "/correlations",
    description:
      "Run TA correlation studies without leaving the main application shell.",
    Icon: FaBalanceScale,
  },
  {
    title: "Organization",
    href: "/businesses",
    description:
      "Open the organization workspace for member visibility, account scope, and business administration.",
    Icon: FaBuilding,
  },
];

export default function HomeLanding({
  user,
}: {
  user: HomeLandingUser;
}) {
  const scopeLabel = user.organization?.name
    ? `Organization: ${user.organization.name}`
    : "Individual workspace";
  const accessLabel = user.is_organization_admin
    ? "Business admin access"
    : "Standard access";

  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>zTrading</p>
        <h1>Welcome back, {user.username}</h1>
        <p className={styles.heroCopy}>
          Start with your journal, inspect performance, review daily results, or
          manage the organization workspace from one place.
        </p>
        <div className={styles.metaRow}>
          <span className={styles.metaPill}>{scopeLabel}</span>
          <span className={styles.metaPill}>{accessLabel}</span>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2>Core Workflows</h2>
          <p className={styles.sectionCopy}>
            Choose a workspace to continue. Instrument, market, and account
            details remain available from the related trade and analytics views.
          </p>
        </div>

        <div className={styles.grid}>
          {HUB_LINKS.map(({ title, href, description, Icon }) => (
            <Link key={href} href={href} className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.iconWrap}>
                  <Icon size={18} />
                </span>
                <h3>{title}</h3>
              </div>
              <p>{description}</p>
              <span className={styles.cardCta}>Open {title}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.note}>
        <h2>Need a starting point?</h2>
        <p>
          Open Tradelog to import or review trades. Use Performance and Daily
          when you are ready to inspect results in more detail.
        </p>
      </section>
    </main>
  );
}

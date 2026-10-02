import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import styles from "./settings.module.scss";

function SettingsContent() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Workspace settings</p>
          <h1>Control center</h1>
          <p>
            Review interface, security, data, and deployment configuration for this workspace.
            These values are informational until matching controls become available.
          </p>
        </div>
        <span className={styles.statusBadge}>Read only</span>
      </header>

      <section className={styles.grid} aria-label="Workspace configuration">
        <article className={styles.panel}>
          <div className={styles.panelHeader}>
            <div><p className={styles.panelKicker}>Appearance</p><h2>Interface</h2></div>
            <span className={styles.panelIndex}>01</span>
          </div>
          <p className={styles.muted}>
            Theme mode is available from the sidebar and persists locally for each browser.
          </p>
          <div className={styles.badgeRow} aria-label="Supported interface modes">
            <span className={styles.badge}>Light mode</span>
            <span className={styles.badge}>Night mode</span>
            <span className={styles.badge}>Responsive shell</span>
          </div>
        </article>

        <article className={styles.panel}>
          <div className={styles.panelHeader}>
            <div><p className={styles.panelKicker}>Session</p><h2>Security</h2></div>
            <span className={styles.panelIndex}>02</span>
          </div>
          <dl className={styles.list}>
            <div className={styles.row}><dt>Session transport</dt><dd>HTTP-only cookie</dd></div>
            <div className={styles.row}><dt>Cookie secure flag</dt><dd>Env controlled</dd></div>
            <div className={styles.row}><dt>CORS origins</dt><dd>Env controlled</dd></div>
          </dl>
        </article>

        <article className={styles.panel}>
          <div className={styles.panelHeader}>
            <div><p className={styles.panelKicker}>Storage</p><h2>Data</h2></div>
            <span className={styles.panelIndex}>03</span>
          </div>
          <dl className={styles.list}>
            <div className={styles.row}><dt>Database</dt><dd>PostgreSQL</dd></div>
            <div className={styles.row}><dt>Migrations</dt><dd>Alembic</dd></div>
            <div className={styles.row}><dt>Uploads</dt><dd>Persistent volume</dd></div>
          </dl>
        </article>

        <article className={styles.panel}>
          <div className={styles.panelHeader}>
            <div><p className={styles.panelKicker}>Runtime</p><h2>Deployment</h2></div>
            <span className={styles.panelIndex}>04</span>
          </div>
          <p className={styles.muted}>
            The Docker stack runs web, API, and database separately while preserving the
            existing `infra`, `apps/api`, and `apps/web` architecture.
          </p>
        </article>
      </section>
    </main>
  );
}

export default async function SettingsPage() {
  await getAuthUser();
  return <GenericLayout ContentComponent={SettingsContent} />;
}

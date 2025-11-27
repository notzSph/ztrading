import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import styles from "./settings.module.scss";

function SettingsContent() {
  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Workspace settings</p>
          <h1>Control center</h1>
          <p>
            Deployment, account security, theme preferences, and workspace defaults live here.
            Some controls are read-only until the matching backend endpoint is added.
          </p>
        </div>
      </section>

      <section className={styles.grid}>
        <div className={styles.panel}>
          <h2>Interface</h2>
          <p className={styles.muted}>
            Theme mode is available from the sidebar and persists locally for each browser.
          </p>
          <div className={styles.badgeRow}>
            <span className={styles.badge}>Light mode</span>
            <span className={styles.badge}>Night mode</span>
            <span className={styles.badge}>Responsive shell</span>
          </div>
        </div>

        <div className={styles.panel}>
          <h2>Security</h2>
          <div className={styles.list}>
            <div className={styles.row}>
              <span>Session transport</span>
              <strong>HTTP-only cookie</strong>
            </div>
            <div className={styles.row}>
              <span>Cookie secure flag</span>
              <strong>Env controlled</strong>
            </div>
            <div className={styles.row}>
              <span>CORS origins</span>
              <strong>Env controlled</strong>
            </div>
          </div>
        </div>

        <div className={styles.panel}>
          <h2>Data</h2>
          <div className={styles.list}>
            <div className={styles.row}>
              <span>Database</span>
              <strong>PostgreSQL</strong>
            </div>
            <div className={styles.row}>
              <span>Migrations</span>
              <strong>Alembic</strong>
            </div>
            <div className={styles.row}>
              <span>Uploads</span>
              <strong>Persistent volume</strong>
            </div>
          </div>
        </div>

        <div className={styles.panel}>
          <h2>Deployment</h2>
          <p className={styles.muted}>
            The Docker stack runs web, API, and database separately while preserving the
            existing `infra`, `apps/api`, and `apps/web` architecture.
          </p>
        </div>
      </section>
    </main>
  );
}

export default async function SettingsPage() {
  await getAuthUser();
  return <GenericLayout ContentComponent={SettingsContent} />;
}

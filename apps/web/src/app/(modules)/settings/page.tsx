import Link from "next/link";

import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import styles from "./settings.module.scss";

type AuthUser = {
  username: string;
  email: string;
  profile_type: string;
};

function SettingsContent({ user }: { user: AuthUser }) {
  return (
    <main className={`${styles.page} f-column w-100`}>
      <header className={`${styles.hero} flex j-between a-end`}>
        <div className={`${styles.heroCopy} f-column`}>
          <p className={styles.eyebrow}>Personal settings</p>
          <h1>Account preferences</h1>
          <p>
            Review the browser appearance and session controls connected to your personal
            account. Business members, roles, and funded accounts remain in Workspace.
          </p>
        </div>
        <span className={styles.statusBadge}>Personal</span>
      </header>

      <section className={styles.grid} aria-label="Personal account settings">
        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Appearance</p><h2>Interface</h2></div>
            <span className={styles.panelIndex}>01</span>
          </div>
          <p className={styles.muted}>
            Switch between light and night themes from the sidebar. The preference is stored in
            this browser and does not alter workspace data.
          </p>
          <div className={`${styles.badgeRow} flex f-wrap`} aria-label="Supported interface modes">
            <span className={styles.badge}>Light</span>
            <span className={styles.badge}>Night</span>
            <span className={styles.badge}>Responsive</span>
          </div>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Account</p><h2>Signed-in identity</h2></div>
            <span className={styles.panelIndex}>02</span>
          </div>
          <dl className={styles.list}>
            <div className={`${styles.row} flex j-between a-center`}><dt>Username</dt><dd>{user.username}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}><dt>Email</dt><dd>{user.email}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}><dt>Profile</dt><dd>{user.profile_type}</dd></div>
          </dl>
          <Link className={`${styles.row} flex j-between a-center`} href="/profile">
            <span>Open personal profile</span>
            <strong>View →</strong>
          </Link>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Session</p><h2>Security</h2></div>
            <span className={styles.panelIndex}>03</span>
          </div>
          <p className={styles.muted}>
            Your current authenticated session protects private analytics and workspace data.
            Sign out when you are finished on a shared device.
          </p>
          <Link className={`${styles.row} flex j-between a-center`} href="/logout">
            <span>End this session</span>
            <strong>Sign out →</strong>
          </Link>
        </article>
      </section>
    </main>
  );
}

export default async function SettingsPage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <SettingsContent user={user} />} />;
}

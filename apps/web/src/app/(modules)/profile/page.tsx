import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import styles from "../settings/settings.module.scss";

type AuthUser = {
  id: number;
  username: string;
  email: string;
  profile_type: string;
  created_at: string;
  is_organization_admin: boolean;
  active_scope?: "personal" | "organization" | "combined";
  organization?: {
    name: string;
  } | null;
};

function ProfileContent({ user }: { user: AuthUser }) {
  const organization =
    user.active_scope === "combined"
      ? "Combined personal + business"
      : user.organization?.name ?? "Personal workspace";

  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Profile</p>
          <h1>{user.username}</h1>
          <p>{user.email}</p>
        </div>
        <span className={styles.statusBadge}>{user.profile_type}</span>
      </header>

      <section className={styles.grid} aria-label="Profile details">
        <article className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <p className={styles.panelKicker}>Identity</p>
              <h2>Account</h2>
            </div>
            <span className={styles.panelIndex}>01</span>
          </div>
          <dl className={styles.list}>
            <div className={styles.row}>
              <dt>User ID</dt>
              <dd>{user.id}</dd>
            </div>
            <div className={styles.row}>
              <dt>Profile type</dt>
              <dd>{user.profile_type}</dd>
            </div>
            <div className={styles.row}>
              <dt>Created</dt>
              <dd>{new Date(user.created_at).toLocaleDateString()}</dd>
            </div>
          </dl>
        </article>

        <article className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <p className={styles.panelKicker}>Active scope</p>
              <h2>Current context</h2>
            </div>
            <span className={styles.panelIndex}>02</span>
          </div>
          <dl className={styles.list}>
            <div className={styles.row}>
              <dt>Workspace</dt>
              <dd>{organization}</dd>
            </div>
            <div className={styles.row}>
              <dt>Admin access</dt>
              <dd>{user.is_organization_admin ? "Yes" : "No"}</dd>
            </div>
          </dl>
        </article>
      </section>
    </main>
  );
}

export default async function ProfilePage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <ProfileContent user={user} />} />;
}

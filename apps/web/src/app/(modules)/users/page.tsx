import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import styles from "../settings/settings.module.scss";

type AuthUser = {
  username: string;
  email: string;
  profile_type: string;
  memberships?: Array<{
    organization_id: number;
    organization: { name: string };
    is_organization_admin: boolean;
  }>;
};

function UsersContent({ user }: { user: AuthUser }) {
  const memberships = user.memberships ?? [];

  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Users</p>
          <h1>Workspace access</h1>
          <p>
            Review the signed-in identity and the business memberships currently attached to it.
          </p>
        </div>
        <span className={styles.statusBadge}>
          {memberships.length} {memberships.length === 1 ? "membership" : "memberships"}
        </span>
      </header>

      <section className={styles.grid} aria-label="User access summary">
        <article className={styles.panel}>
          <div className={styles.panelHeader}>
            <div><p className={styles.panelKicker}>Signed in</p><h2>Current user</h2></div>
            <span className={styles.panelIndex}>01</span>
          </div>
          <dl className={styles.list}>
            <div className={styles.row}><dt>Username</dt><dd>{user.username}</dd></div>
            <div className={styles.row}><dt>Email</dt><dd>{user.email}</dd></div>
            <div className={styles.row}><dt>Profile</dt><dd>{user.profile_type}</dd></div>
          </dl>
        </article>

        <article className={styles.panel}>
          <div className={styles.panelHeader}>
            <div><p className={styles.panelKicker}>Organizations</p><h2>Memberships</h2></div>
            <span className={styles.panelIndex}>02</span>
          </div>
          {memberships.length ? (
            <dl className={styles.list}>
              {memberships.map((membership) => (
                <div className={styles.row} key={membership.organization_id}>
                  <dt>{membership.organization.name}</dt>
                  <dd>{membership.is_organization_admin ? "Admin" : "Member"}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className={styles.muted}>No business memberships are linked to this profile.</p>
          )}
        </article>
      </section>
    </main>
  );
}

export default async function UsersPage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <UsersContent user={user} />} />;
}

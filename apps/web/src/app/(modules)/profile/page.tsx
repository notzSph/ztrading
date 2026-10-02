import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import styles from "../settings/settings.module.scss";

type AuthUser = {
  id: number;
  username: string;
  email: string;
  profile_type: string;
  created_at: string;
};

function ProfileContent({ user }: { user: AuthUser }) {
  return (
    <main className={`${styles.page} f-column w-100`}>
      <header className={`${styles.hero} flex j-between a-end`}>
        <div className={`${styles.heroCopy} f-column`}>
          <p className={styles.eyebrow}>Personal account</p>
          <h1>{user.username}</h1>
          <p>
            Your sign-in identity and account record. Business memberships and workspace roles
            are kept separate under Workspace access.
          </p>
        </div>
        <span className={styles.statusBadge}>{user.profile_type}</span>
      </header>

      <section className={styles.grid} aria-label="Personal profile details">
        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div>
              <p className={styles.panelKicker}>Identity</p>
              <h2>Account details</h2>
            </div>
            <span className={styles.panelIndex}>01</span>
          </div>
          <dl className={styles.list}>
            <div className={`${styles.row} flex j-between a-center`}>
              <dt>Username</dt>
              <dd>{user.username}</dd>
            </div>
            <div className={`${styles.row} flex j-between a-center`}>
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div className={`${styles.row} flex j-between a-center`}>
              <dt>Profile type</dt>
              <dd>{user.profile_type}</dd>
            </div>
          </dl>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div>
              <p className={styles.panelKicker}>Account record</p>
              <h2>Membership</h2>
            </div>
            <span className={styles.panelIndex}>02</span>
          </div>
          <dl className={styles.list}>
            <div className={`${styles.row} flex j-between a-center`}>
              <dt>User ID</dt>
              <dd>{user.id}</dd>
            </div>
            <div className={`${styles.row} flex j-between a-center`}>
              <dt>Member since</dt>
              <dd>{new Date(user.created_at).toLocaleDateString()}</dd>
            </div>
          </dl>
          <p className={styles.muted}>
            Organization membership and admin permissions are shown on Workspace access, not in
            this personal profile.
          </p>
        </article>
      </section>
    </main>
  );
}

export default async function ProfilePage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <ProfileContent user={user} />} />;
}

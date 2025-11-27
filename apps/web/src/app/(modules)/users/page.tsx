import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import styles from "../settings/settings.module.scss";

type AuthUser = {
  username: string;
  email: string;
  profile_type: string;
  memberships?: Array<{
    organization_id: number;
    organization: {
      name: string;
    };
    is_organization_admin: boolean;
  }>;
};

function UsersContent({ user }: { user: AuthUser }) {
  const memberships = user.memberships ?? [];

  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Users</p>
          <h1>Workspace access</h1>
          <p>
            User administration starts from the current account and organization memberships.
            Full user management can plug into this route once the API exposes member invites.
          </p>
        </div>
      </section>

      <section className={styles.grid}>
        <div className={styles.panel}>
          <h2>Current user</h2>
          <div className={styles.list}>
            <div className={styles.row}>
              <span>Username</span>
              <strong>{user.username}</strong>
            </div>
            <div className={styles.row}>
              <span>Email</span>
              <strong>{user.email}</strong>
            </div>
            <div className={styles.row}>
              <span>Profile</span>
              <strong>{user.profile_type}</strong>
            </div>
          </div>
        </div>

        <div className={styles.panel}>
          <h2>Memberships</h2>
          {memberships.length ? (
            <div className={styles.list}>
              {memberships.map((membership) => (
                <div className={styles.row} key={membership.organization_id}>
                  <span>{membership.organization.name}</span>
                  <strong>{membership.is_organization_admin ? "Admin" : "Member"}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className={styles.muted}>No business memberships yet.</p>
          )}
        </div>
      </section>
    </main>
  );
}

export default async function UsersPage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <UsersContent user={user} />} />;
}

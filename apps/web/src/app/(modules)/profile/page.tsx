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
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Profile</p>
          <h1>{user.username}</h1>
          <p>{user.email}</p>
        </div>
      </section>

      <section className={styles.grid}>
        <div className={styles.panel}>
          <h2>Account</h2>
          <div className={styles.list}>
            <div className={styles.row}>
              <span>User ID</span>
              <strong>{user.id}</strong>
            </div>
            <div className={styles.row}>
              <span>Profile type</span>
              <strong>{user.profile_type}</strong>
            </div>
            <div className={styles.row}>
              <span>Created</span>
              <strong>{new Date(user.created_at).toLocaleDateString()}</strong>
            </div>
          </div>
        </div>

        <div className={styles.panel}>
          <h2>Current context</h2>
          <div className={styles.list}>
            <div className={styles.row}>
              <span>Workspace</span>
              <strong>{organization}</strong>
            </div>
            <div className={styles.row}>
              <span>Admin access</span>
              <strong>{user.is_organization_admin ? "Yes" : "No"}</strong>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export default async function ProfilePage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <ProfileContent user={user} />} />;
}

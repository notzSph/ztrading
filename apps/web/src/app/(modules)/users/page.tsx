import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import styles from "../settings/settings.module.scss";

type AuthUser = {
  username: string;
  active_scope?: "personal" | "organization" | "combined";
  memberships?: Array<{
    organization_id: number;
    organization: { name: string };
    is_organization_admin: boolean;
  }>;
};

function UsersContent({ user }: { user: AuthUser }) {
  const memberships = user.memberships ?? [];
  const activeScope =
    user.active_scope === "combined"
      ? "Combined"
      : user.active_scope === "organization"
        ? "Business"
        : "Personal";

  return (
    <main className={`${styles.page} f-column w-100`}>
      <header className={`${styles.hero} flex j-between a-end`}>
        <div className={`${styles.heroCopy} f-column`}>
          <p className={styles.eyebrow}>Workspace access</p>
          <h1>Business roles</h1>
          <p>
            Review the organizations available to {user.username} and the role granted in each
            workspace. Personal identity details remain on Profile.
          </p>
        </div>
        <span className={styles.statusBadge}>
          {memberships.length} {memberships.length === 1 ? "workspace" : "workspaces"}
        </span>
      </header>

      <section className={styles.grid} aria-label="Business workspace access">
        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Context</p><h2>Current analytics scope</h2></div>
            <span className={styles.panelIndex}>01</span>
          </div>
          <dl className={styles.list}>
            <div className={`${styles.row} flex j-between a-center`}>
              <dt>Active context</dt>
              <dd>{activeScope}</dd>
            </div>
            <div className={`${styles.row} flex j-between a-center`}>
              <dt>Available businesses</dt>
              <dd>{memberships.length}</dd>
            </div>
          </dl>
          <p className={styles.muted}>
            Change the active personal, combined, or business context from the sidebar selector.
          </p>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Organizations</p><h2>Assigned roles</h2></div>
            <span className={styles.panelIndex}>02</span>
          </div>
          {memberships.length ? (
            <dl className={styles.list}>
              {memberships.map((membership) => (
                <div className={`${styles.row} flex j-between a-center`} key={membership.organization_id}>
                  <dt>{membership.organization.name}</dt>
                  <dd>{membership.is_organization_admin ? "Admin" : "Member"}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className={styles.muted}>No business workspace is linked to this account.</p>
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

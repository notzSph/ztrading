"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import ProfileAvatar from "@/lib/ui/profileAvatar/profileAvatar";
import { getOrganizationMemberImageUrl } from "@/lib/utils/profile-media.utils";

import styles from "../settings/settings.module.scss";

type OrganizationUser = {
  id: number;
  username: string;
  email: string;
  profile_pic?: string | null;
  is_organization_admin: boolean;
  created_at: string;
};

type AuthUser = {
  username: string;
  organization_id?: number | null;
  organization?: { name: string } | null;
  active_scope?: "personal" | "organization" | "combined";
  is_organization_admin?: boolean;
  memberships?: Array<{
    organization_id: number;
    organization: { name: string };
    is_organization_admin: boolean;
  }>;
};

export default function UsersClient({ user }: { user: AuthUser }) {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const memberships = user.memberships ?? [];
  const activeScope =
    user.active_scope === "combined"
      ? "Combined"
      : user.active_scope === "organization"
        ? user.organization?.name ?? "Business"
        : "Personal";
  const [members, setMembers] = useState<OrganizationUser[]>([]);
  const [rosterState, setRosterState] = useState<"idle" | "loading" | "ready" | "error">(
    user.organization_id ? "loading" : "idle",
  );

  useEffect(() => {
    if (!apiBase || !user.organization_id) return;

    let active = true;
    const loadRoster = async () => {
      try {
        const response = await fetch(`${apiBase}/api/v1/organizations/me/users`, {
          credentials: "include",
          cache: "no-store",
        });

        if (response.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!response.ok) throw new Error("Could not load workspace roster");

        const payload = (await response.json()) as OrganizationUser[];
        if (active) {
          setMembers(payload);
          setRosterState("ready");
        }
      } catch {
        if (active) setRosterState("error");
      }
    };

    void loadRoster();
    return () => {
      active = false;
    };
  }, [apiBase, user.organization_id]);

  return (
    <main className={`${styles.page} f-column w-100`}>
      <header className={`${styles.hero} flex j-between a-end`}>
        <div className={`${styles.heroCopy} f-column`}>
          <p className={styles.eyebrow}>Workspace access</p>
          <h1>Members and roles</h1>
          <p>
            Review the organizations available to {user.username}, inspect the active roster, and
            open permission-gated management in the organization workspace.
          </p>
        </div>
        <span className={styles.statusBadge}>{activeScope}</span>
      </header>

      <section className={styles.grid} aria-label="Business workspace access">
        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Context</p><h2>Current analytics scope</h2></div>
            <span className={styles.panelIndex}>01</span>
          </div>
          <dl className={styles.list}>
            <div className={`${styles.row} flex j-between a-center`}><dt>Active context</dt><dd>{activeScope}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}><dt>Available businesses</dt><dd>{memberships.length}</dd></div>
            {user.organization_id ? (
              <div className={`${styles.row} flex j-between a-center`}>
                <dt>Current permission</dt>
                <dd>{user.is_organization_admin ? "Admin" : "Member"}</dd>
              </div>
            ) : null}
          </dl>
          <p className={styles.muted}>Change personal, combined, or business context from the sidebar selector.</p>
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

        <article className={`${styles.panel} ${styles.widePanel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Active roster</p><h2>{user.organization?.name ?? "Workspace members"}</h2></div>
            <span className={styles.panelIndex}>03</span>
          </div>
          {!user.organization_id ? (
            <p className={styles.muted}>Select a business context in the sidebar to inspect its member roster.</p>
          ) : null}
          {rosterState === "loading" ? <p className={styles.muted} role="status">Loading members…</p> : null}
          {rosterState === "error" ? <p className={styles.muted} role="status">The active roster is temporarily unavailable.</p> : null}
          {rosterState === "ready" && members.length === 0 ? <p className={styles.muted}>No members were returned for this workspace.</p> : null}
          {rosterState === "ready" && members.length ? (
            <ul className={styles.memberRoster}>
              {members.map((member) => (
                <li className={`${styles.memberCard} flex j-between a-center`} key={member.id}>
                  <div className={`${styles.memberIdentity} flex a-center`}>
                    <ProfileAvatar
                      name={member.username}
                      profilePic={member.profile_pic}
                      imageSrc={getOrganizationMemberImageUrl(apiBase, member.id, member.profile_pic)}
                      size="small"
                    />
                    <div className="f-column">
                      <strong>{member.username}</strong>
                      <span>{member.email}</span>
                    </div>
                  </div>
                  <div className={`${styles.memberRole} f-column`}>
                    <strong>{member.is_organization_admin ? "Admin" : "Member"}</strong>
                    <span>Joined {new Date(member.created_at).toLocaleDateString()}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {user.organization_id ? (
            <Link className={`${styles.row} flex j-between a-center`} href="/businesses">
              <span>{user.is_organization_admin ? "Manage members and accounts" : "Open organization workspace"}</span>
              <strong>Open →</strong>
            </Link>
          ) : null}
          <p className={styles.muted}>
            Role changes and member removal are not available in the current server contract.
          </p>
        </article>
      </section>
    </main>
  );
}

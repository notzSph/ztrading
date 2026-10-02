"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

import { getBrokerLogoForAccountName } from "@/lib/utils/broker.utils";
import { getInitials, getOrganizationMemberImageUrl } from "@/lib/utils/profile-media.utils";

import styles from "./businesses.module.scss";

type AccountRead = {
  id: number;
  owner_user_id?: number | null;
  assigned_user_id?: number | null;
  organization_id?: number | null;
  name: string;
  created_at: string;
};

type AccountDraft = {
  name: string;
  assigned_user_id: number | null;
};

type OrganizationUserRead = {
  id: number;
  username: string;
  email: string;
  profile_pic?: string | null;
  is_organization_admin: boolean;
  created_at: string;
};

type OrganizationRead = {
  id: number;
  name: string;
  logo_filename?: string | null;
  created_at: string;
  users: OrganizationUserRead[];
  accounts: AccountRead[];
};

type CurrentUser = {
  id: number;
  username: string;
  email: string;
  profile_type: string;
  organization?: {
    name: string;
  } | null;
  organization_id?: number | null;
  is_organization_admin?: boolean;
  memberships?: Array<{
    organization_id: number;
    organization: {
      name: string;
    };
    is_organization_admin: boolean;
  }>;
};

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatDateValue(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return dateFormatter.format(date);
}

function formatJoinedDate(value: string) {
  const formattedDate = formatDateValue(value);
  return formattedDate ? `Joined ${formattedDate}` : "Joined date unavailable";
}

function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export default function BusinessesClient() {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    []
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [organization, setOrganization] = useState<OrganizationRead | null>(null);
  const [userAccounts, setUserAccounts] = useState<AccountRead[]>([]);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberUsername, setMemberUsername] = useState("");
  const [memberPassword, setMemberPassword] = useState("");
  const [existingMemberEmail, setExistingMemberEmail] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [organizationLogoFile, setOrganizationLogoFile] = useState<File | null>(null);
  const [brokenOrganizationLogo, setBrokenOrganizationLogo] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [accountAssignedUserId, setAccountAssignedUserId] = useState<number | null>(null);
  const [accountDrafts, setAccountDrafts] = useState<Record<number, AccountDraft>>({});
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState("");
  const [brokenMemberImages, setBrokenMemberImages] = useState<Set<number>>(
    () => new Set<number>(),
  );
  const [brokenBrokerLogos, setBrokenBrokerLogos] = useState<Set<number>>(
    () => new Set<number>(),
  );

  const handleAuthError = (status: number) => {
    if (status === 401) {
      window.location.href = "/login";
      return true;
    }
    return false;
  };

  const markMemberImageBroken = (userId: number) => {
    setBrokenMemberImages((previous) => {
      if (previous.has(userId)) {
        return previous;
      }

      const next = new Set(previous);
      next.add(userId);
      return next;
    });
  };

  const markBrokerLogoBroken = (accountId: number) => {
    setBrokenBrokerLogos((previous) => {
      if (previous.has(accountId)) {
        return previous;
      }

      const next = new Set(previous);
      next.add(accountId);
      return next;
    });
  };

  const buildAccountDrafts = (nextAccounts: AccountRead[]) =>
    nextAccounts.reduce<Record<number, AccountDraft>>((drafts, account) => {
      drafts[account.id] = {
        name: account.name,
        assigned_user_id: account.assigned_user_id ?? null,
      };
      return drafts;
    }, {});

  const refresh = async () => {
    if (!apiBase) {
      setError("NEXT_PUBLIC_API_URL is not set");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    setSuccessMessage("");

    try {
      const [meRes, organizationRes] = await Promise.all([
        fetch(`${apiBase}/api/v1/auth/me`, {
          credentials: "include",
          cache: "no-store",
        }),
        fetch(`${apiBase}/api/v1/organizations/me`, {
          credentials: "include",
          cache: "no-store",
        }),
      ]);

      if (
        handleAuthError(meRes.status)
        || handleAuthError(organizationRes.status)
      ) {
        return;
      }

      if (!meRes.ok) {
        const text = await meRes.text();
        throw new Error(text || "Could not load current user");
      }
      const me = (await meRes.json()) as CurrentUser;
      setCurrentUser(me);

      if (organizationRes.status === 404) {
        setOrganization(null);
        setAccountDrafts({});
        const accountsRes = await fetch(`${apiBase}/api/v1/accounts`, {
          credentials: "include",
          cache: "no-store",
        });

        if (handleAuthError(accountsRes.status)) {
          return;
        }

        if (!accountsRes.ok) {
          const text = await accountsRes.text();
          throw new Error(text || "Could not load user accounts");
        }

        const nextAccounts = (await accountsRes.json()) as AccountRead[];
        setUserAccounts(nextAccounts);
      } else if (!organizationRes.ok) {
        const text = await organizationRes.text();
        throw new Error(text || "Could not load organization");
      } else {
        const nextOrganization = (await organizationRes.json()) as OrganizationRead;
        setOrganization(nextOrganization);
        setOrganizationName(nextOrganization.name);
        setBrokenOrganizationLogo(false);
        setAccountDrafts(buildAccountDrafts(nextOrganization.accounts));
        setUserAccounts([]);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!memberUsername.trim() || !memberEmail.trim() || !memberPassword.trim()) {
      setError("All member fields are required.");
      return;
    }

    setPendingAction("create-member");
    try {
      const res = await fetch(`${apiBase}/api/v1/organizations/me/users`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: memberUsername.trim(),
          email: memberEmail.trim(),
          password: memberPassword,
        }),
      });

      if (handleAuthError(res.status)) return;
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Could not add organization member");
      }

      setMemberUsername("");
      setMemberEmail("");
      setMemberPassword("");
      await refresh();
      setSuccessMessage("Organization member created.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPendingAction(null);
    }
  };

  const attachExistingMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!existingMemberEmail.trim()) {
      setError("Existing member email is required.");
      return;
    }

    setPendingAction("attach-member");
    try {
      const res = await fetch(`${apiBase}/api/v1/organizations/me/users/attach`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: existingMemberEmail.trim(),
        }),
      });

      if (handleAuthError(res.status)) return;
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Could not attach existing organization member");
      }

      setExistingMemberEmail("");
      await refresh();
      setSuccessMessage("Existing user attached to this organization.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPendingAction(null);
    }
  };

  const updateOrganizationIdentity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!organizationName.trim()) { setError("Organization name is required."); return; }
    setPendingAction("update-organization"); setError("");
    try {
      const res = await fetch(`${apiBase}/api/v1/organizations/me`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: organizationName.trim() }),
      });
      if (handleAuthError(res.status)) return;
      if (!res.ok) throw new Error((await res.text()) || "Could not update organization identity");
      await refresh(); setSuccessMessage("Organization identity updated.");
    } catch (err) { setError((err as Error).message); }
    finally { setPendingAction(null); }
  };

  const uploadOrganizationLogo = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!organizationLogoFile) { setError("Choose a logo first."); return; }
    setPendingAction("upload-logo"); setError("");
    try {
      const body = new FormData(); body.append("file", organizationLogoFile);
      const res = await fetch(`${apiBase}/api/v1/organizations/me/logo`, { method: "POST", credentials: "include", body });
      if (handleAuthError(res.status)) return;
      if (!res.ok) throw new Error((await res.text()) || "Could not upload organization logo");
      setOrganizationLogoFile(null); await refresh(); setSuccessMessage("Organization logo updated.");
    } catch (err) { setError((err as Error).message); }
    finally { setPendingAction(null); }
  };

  const deleteOrganizationLogo = async () => {
    setPendingAction("delete-logo"); setError("");
    try {
      const res = await fetch(`${apiBase}/api/v1/organizations/me/logo`, { method: "DELETE", credentials: "include" });
      if (handleAuthError(res.status)) return;
      if (!res.ok) throw new Error((await res.text()) || "Could not remove organization logo");
      await refresh(); setSuccessMessage("Organization logo removed.");
    } catch (err) { setError((err as Error).message); }
    finally { setPendingAction(null); }
  };

  const updateMemberRole = async (user: OrganizationUserRead) => {
    setPendingAction(`role-${user.id}`); setError("");
    try {
      const res = await fetch(`${apiBase}/api/v1/organizations/me/users/${user.id}`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_admin: !user.is_organization_admin }),
      });
      if (handleAuthError(res.status)) return;
      if (!res.ok) throw new Error((await res.text()) || "Could not update member role");
      await refresh(); setSuccessMessage("Member role updated.");
    } catch (err) { setError((err as Error).message); }
    finally { setPendingAction(null); }
  };

  const removeMember = async (user: OrganizationUserRead) => {
    if (!window.confirm(`Remove ${user.username} from this organization?`)) return;
    setPendingAction(`remove-member-${user.id}`); setError("");
    try {
      const res = await fetch(`${apiBase}/api/v1/organizations/me/users/${user.id}`, { method: "DELETE", credentials: "include" });
      if (handleAuthError(res.status)) return;
      if (!res.ok) throw new Error((await res.text()) || "Could not remove organization member");
      await refresh(); setSuccessMessage("Member removed from the organization.");
    } catch (err) { setError((err as Error).message); }
    finally { setPendingAction(null); }
  };

  const createOrganizationAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!accountName.trim()) {
      setError("Account name is required.");
      return;
    }

    setPendingAction("create-account");
    try {
      const res = await fetch(`${apiBase}/api/v1/organizations/me/accounts`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: accountName.trim(),
          assigned_user_id: accountAssignedUserId,
        }),
      });

      if (handleAuthError(res.status)) return;
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Could not create organization account");
      }

      setAccountName("");
      setAccountAssignedUserId(null);
      await refresh();
      setSuccessMessage("Organization account created.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPendingAction(null);
    }
  };

  const updateOrganizationAccount = async (
    event: FormEvent<HTMLFormElement>,
    accountId: number,
  ) => {
    event.preventDefault();
    setError("");

    const draft = accountDrafts[accountId];
    if (!draft?.name.trim()) {
      setError("Account name is required.");
      return;
    }

    setPendingAction(`update-account-${accountId}`);
    try {
      const res = await fetch(`${apiBase}/api/v1/organizations/me/accounts/${accountId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name.trim(),
          assigned_user_id: draft.assigned_user_id,
        }),
      });

      if (handleAuthError(res.status)) return;
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Could not update organization account");
      }

      await refresh();
      setSuccessMessage("Organization account updated.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPendingAction(null);
    }
  };

  const deleteOrganizationAccount = async (account: AccountRead) => {
    setError("");

    if (!window.confirm(`Delete ${account.name}? This permanently removes the organization account.`)) {
      return;
    }

    setPendingAction(`delete-account-${account.id}`);
    try {
      const res = await fetch(`${apiBase}/api/v1/organizations/me/accounts/${account.id}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (handleAuthError(res.status)) return;
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Could not delete organization account");
      }

      await refresh();
      setSuccessMessage("Organization account deleted.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPendingAction(null);
    }
  };

  if (loading) {
    return (
      <main className={styles.page}>
        <section className={styles.statePanel} role="status" aria-live="polite">
          <span className={styles.eyebrow}>Organization Workspace</span>
          <div className={styles.loadingRow}>
            <span className={styles.loadingDot} aria-hidden="true" />
            <p>Loading organization data...</p>
          </div>
        </section>
      </main>
    );
  }

  const membershipNames = new Map(
    (currentUser?.memberships ?? []).map((membership) => [
      membership.organization_id,
      membership.organization.name,
    ]),
  );
  const organizationUsers = organization?.users ?? [];
  const organizationAccounts = organization?.accounts ?? [];
  const activeOrganizationName =
    organization?.name ?? currentUser?.organization?.name ?? "Organization";
  const membershipCount = currentUser?.memberships?.length ?? 0;
  const organizationLogoValue = organization?.logo_filename;
  const organizationLogoSrc = organizationLogoValue
    ? `${apiBase}/api/v1/organizations/me/logo`
    : null;

  const getProfileImageSrc = (userId: number, profilePic: string | null | undefined) =>
    getOrganizationMemberImageUrl(apiBase, userId, profilePic);

  const getAccountScopeLabel = (account: AccountRead) =>
    account.organization_id == null
      ? "Personal"
      : membershipNames.get(account.organization_id) ?? "Business";

  const getAssignedTraderLabel = (assignedUserId: number | null | undefined) => {
    if (assignedUserId == null) {
      return "Unassigned";
    }

    return (
      organizationUsers.find((user) => user.id === assignedUserId)?.username
      ?? `User ${assignedUserId}`
    );
  };

  const updateAccountDraft = (accountId: number, patch: Partial<AccountDraft>) => {
    setAccountDrafts((previous) => ({
      ...previous,
      [accountId]: {
        name: previous[accountId]?.name ?? "",
        assigned_user_id: previous[accountId]?.assigned_user_id ?? null,
        ...patch,
      },
    }));
  };

  const renderAccountRow = (
    account: AccountRead,
    scopeLabel = getAccountScopeLabel(account),
    options: { manage?: boolean; showAssignment?: boolean } = {},
  ) => {
    const brokerLogo = getBrokerLogoForAccountName(account.name);
    const brokerLogoSrc =
      brokerLogo !== null && !brokenBrokerLogos.has(account.id)
        ? brokerLogo.logoSrc
        : null;
    const createdDate = formatDateValue(account.created_at);
    const assignedTraderLabel = getAssignedTraderLabel(account.assigned_user_id);
    const draft = accountDrafts[account.id] ?? {
      name: account.name,
      assigned_user_id: account.assigned_user_id ?? null,
    };

    return (
      <li key={account.id} className={styles.accountRow}>
        <div className={styles.accountIdentity}>
          <span className={styles.brokerMark}>
            {brokerLogoSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={brokerLogoSrc}
                alt={`${brokerLogo?.broker ?? account.name} logo`}
                className={styles.brokerLogo}
                onError={() => markBrokerLogoBroken(account.id)}
              />
            ) : (
              <span className={styles.brokerFallback}>{getInitials(account.name)}</span>
            )}
          </span>
          <div className={styles.accountCopy}>
            <span className={styles.accountName}>{account.name}</span>
            <span className={styles.accountMeta}>
              {scopeLabel}
              {options.showAssignment ? ` · Operator: ${assignedTraderLabel}` : ""}
              {createdDate ? ` · Created ${createdDate}` : ""}
            </span>
          </div>
        </div>
        {options.manage ? (
          <form
            className={styles.accountControls}
            onSubmit={(event) => updateOrganizationAccount(event, account.id)}
            aria-busy={pendingAction === `update-account-${account.id}` || pendingAction === `delete-account-${account.id}`}
          >
            <input
              aria-label={`Account name for ${account.name}`}
              value={draft.name}
              onChange={(event) => updateAccountDraft(account.id, { name: event.target.value })}
              className={styles.compactInput}
              disabled={pendingAction !== null}
            />
            <select
              aria-label={`Assigned operator for ${account.name}`}
              value={draft.assigned_user_id ?? ""}
              onChange={(event) =>
                updateAccountDraft(account.id, {
                  assigned_user_id: event.target.value ? Number(event.target.value) : null,
                })}
              className={styles.compactInput}
              disabled={pendingAction !== null}
            >
              <option value="">Unassigned</option>
              {organizationUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.username}
                </option>
              ))}
            </select>
            <button type="submit" className={styles.secondaryButton} disabled={pendingAction !== null}>
              {pendingAction === `update-account-${account.id}` ? "Saving…" : "Save"}
              <span className={styles.srOnly}> changes to {account.name}</span>
            </button>
            <button
              type="button"
              className={styles.dangerButton}
              aria-label={`Delete ${account.name}`}
              onClick={() => deleteOrganizationAccount(account)}
              disabled={pendingAction !== null}
            >
              {pendingAction === `delete-account-${account.id}` ? "Deleting…" : "Delete"}
            </button>
          </form>
        ) : null}
      </li>
    );
  };

  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <span className={styles.eyebrow}>Organization Workspace</span>
        <div className={styles.heroHeader}>
          <div className={styles.heroIdentity}>
            {organizationLogoSrc && !brokenOrganizationLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.organizationLogo} src={organizationLogoSrc} alt="" onError={() => setBrokenOrganizationLogo(true)} />
            ) : organization ? <span className={styles.organizationLogoFallback}>{getInitials(activeOrganizationName)}</span> : null}
            <div className={styles.heroCopyBlock}>
            <h1>{organization ? activeOrganizationName : "Organization"}</h1>
            <p className={styles.heroCopy}>
              Monitor members, trader performance, and organization-owned accounts from one oversight workspace.
            </p>
            </div>
          </div>
          <span className={styles.heroBadge}>
            {organization ? "Oversight context" : "Personal context"}
          </span>
        </div>
        <div className={styles.metaRow}>
          {organization ? (
            <>
              <span className={styles.metaPill}>Organization ID {organization.id}</span>
              <span className={styles.metaPill}>{pluralize(organizationUsers.length, "member")}</span>
              <span className={styles.metaPill}>{pluralize(organizationAccounts.length, "organization account")}</span>
              <span className={styles.metaPill}>
                {currentUser?.is_organization_admin ? "Admin access" : "Member access"}
              </span>
            </>
          ) : (
            <>
              <span className={styles.metaPill}>
                {membershipCount
                  ? pluralize(membershipCount, "business", "businesses")
                  : "No business memberships"}
              </span>
              <span className={styles.metaPill}>User-owned accounts</span>
            </>
          )}
        </div>
      </header>

      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {successMessage ? <p className={styles.success} role="status">{successMessage}</p> : null}

      {!organization ? (
        <>
          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionLabel}>Business Access</span>
              <h2>Active Business</h2>
            </div>
            {membershipCount ? (
              <p className={styles.emptyState}>
                Choose a business context to open its oversight workspace.
              </p>
            ) : (
              <p className={styles.emptyState}>
                No business memberships are currently linked to this profile.
              </p>
            )}
          </section>

          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionLabel}>User Accounts</span>
              <div className={styles.titleRow}>
                <h2>Trader Accounts</h2>
                <span className={styles.countBadge}>{pluralize(userAccounts.length, "account")}</span>
              </div>
              <p className={styles.sectionCopy}>
                These accounts belong to your user profile. Funded organization accounts stay in their organization context.
              </p>
            </div>
            {userAccounts.length === 0 ? (
              <p className={styles.emptyState}>
                No accounts are linked to this user profile yet.
              </p>
            ) : (
              <ul className={styles.accountList} aria-label="User-owned accounts">
                {userAccounts.map((account) => renderAccountRow(account))}
              </ul>
            )}
          </section>
        </>
      ) : (
        <>
          {currentUser?.is_organization_admin ? (
            <section className={styles.section}>
              <div className={styles.sectionHeader}><span className={styles.sectionLabel}>Organization Identity</span><h2>Name and Logo</h2><p className={styles.sectionCopy}>Keep the business identity recognizable across its workspace.</p></div>
              <div className={styles.formGrid}>
                <form className={styles.formCard} onSubmit={updateOrganizationIdentity} aria-busy={pendingAction === "update-organization"}>
                  <div className={styles.field}><label htmlFor="organization-name">Organization name</label><input id="organization-name" className={styles.input} value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} required /></div>
                  <div className={styles.actionRow}><button className={styles.primaryButton} type="submit" disabled={pendingAction !== null}>{pendingAction === "update-organization" ? "Saving…" : "Save Name"}</button></div>
                </form>
                <form className={styles.formCard} onSubmit={uploadOrganizationLogo} aria-busy={pendingAction === "upload-logo"}>
                  <div className={styles.field}><label htmlFor="organization-logo">Organization logo</label><input id="organization-logo" className={styles.input} type="file" accept="image/png" onChange={(event) => setOrganizationLogoFile(event.target.files?.[0] ?? null)} /></div>
                  <div className={styles.actionRow}><button type="button" className={styles.dangerButton} onClick={deleteOrganizationLogo} disabled={pendingAction !== null || !organizationLogoValue}>Remove</button><button className={styles.primaryButton} type="submit" disabled={pendingAction !== null}>{pendingAction === "upload-logo" ? "Uploading…" : "Upload Logo"}</button></div>
                </form>
              </div>
            </section>
          ) : null}

          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionLabel}>Members</span>
              <div className={styles.titleRow}>
                <h2>Organization Members</h2>
                <span className={styles.countBadge}>{pluralize(organizationUsers.length, "member")}</span>
              </div>
              <p className={styles.sectionCopy}>
                Business members inherit visibility through organization membership.
              </p>
            </div>

            {organizationUsers.length === 0 ? (
              <p className={styles.emptyState}>No members found.</p>
            ) : (
              <ul className={styles.memberList} aria-label="Organization members">
                {organizationUsers.map((user) => {
                  const profileImageSrc = getProfileImageSrc(user.id, user.profile_pic);
                  const visibleProfileImageSrc =
                    profileImageSrc !== null && !brokenMemberImages.has(user.id)
                      ? profileImageSrc
                      : null;

                  return (
                    <li key={user.id} className={styles.memberRow}>
                      <div className={styles.memberIdentity}>
                        <span className={styles.avatar}>
                          {visibleProfileImageSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={visibleProfileImageSrc}
                              alt={`${user.username} profile`}
                              className={styles.avatarImage}
                              onError={() => markMemberImageBroken(user.id)}
                            />
                          ) : (
                            <span className={styles.avatarFallback}>{getInitials(user.username)}</span>
                          )}
                        </span>
                        <div className={styles.memberCopy}>
                          <span className={styles.memberName}>{user.username}</span>
                          <span className={styles.memberEmail}>{user.email}</span>
                        </div>
                      </div>
                      <div className={styles.memberMeta}>
                        <span className={`${styles.roleBadge} ${user.is_organization_admin ? styles.adminBadge : ""}`}>{user.is_organization_admin ? "Admin" : "Member"}</span>
                        <span className={styles.memberDate}>{formatJoinedDate(user.created_at)}</span>
                        {currentUser?.is_organization_admin && user.id !== currentUser.id ? (
                          <div className={styles.memberActions}>
                            <button type="button" className={styles.secondaryButton} disabled={pendingAction !== null} onClick={() => updateMemberRole(user)}>{pendingAction === `role-${user.id}` ? "Saving…" : user.is_organization_admin ? "Make Member" : "Make Admin"}</button>
                            <button type="button" className={styles.dangerButton} disabled={pendingAction !== null} onClick={() => removeMember(user)}>{pendingAction === `remove-member-${user.id}` ? "Removing…" : "Remove"}</button>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {currentUser?.is_organization_admin ? (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <span className={styles.sectionLabel}>Member Management</span>
                <div className={styles.titleRow}>
                  <h2>Add Members</h2>
                </div>
                <p className={styles.sectionCopy}>
                  Attach an existing login by email, or create a new member with a temporary password.
                  Account assignment is managed in the organization-owned account section.
                </p>
              </div>

              <div className={styles.formGrid}>
                <form onSubmit={attachExistingMember} className={styles.formCard} aria-busy={pendingAction === "attach-member"}>
                  <div className={styles.formHeader}>
                    <span className={styles.formKicker}>Existing user</span>
                    <h3>Attach by Email</h3>
                    <p>
                      Add a user who already has a zTrading Hub login to this organization.
                    </p>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="existing-member-email">Account email</label>
                    <input
                      id="existing-member-email"
                      type="email"
                      value={existingMemberEmail}
                      onChange={(event) => setExistingMemberEmail(event.target.value)}
                      className={styles.input}
                      placeholder="member@example.com"
                      autoComplete="email"
                      required
                    />
                    <span className={styles.fieldHint}>
                      Membership only. Account ownership stays managed separately.
                    </span>
                  </div>
                  <div className={styles.actionRow}>
                    <button type="submit" className={styles.primaryButton} disabled={pendingAction !== null}>
                      {pendingAction === "attach-member" ? "Attaching…" : "Attach Existing User"}
                    </button>
                  </div>
                </form>

                <form onSubmit={createMember} className={styles.formCard} aria-busy={pendingAction === "create-member"}>
                  <div className={styles.formHeader}>
                    <span className={styles.formKicker}>New user</span>
                    <h3>Create Organization Member</h3>
                    <p>
                      Create a login that is immediately linked to this organization.
                    </p>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="member-username">Username</label>
                    <input
                      id="member-username"
                      value={memberUsername}
                      onChange={(event) => setMemberUsername(event.target.value)}
                      className={styles.input}
                      placeholder="Member username"
                      autoComplete="username"
                      required
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="member-email">Email</label>
                    <input
                      id="member-email"
                      type="email"
                      value={memberEmail}
                      onChange={(event) => setMemberEmail(event.target.value)}
                      className={styles.input}
                      placeholder="member@example.com"
                      autoComplete="email"
                      required
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="member-password">Temporary password</label>
                    <input
                      id="member-password"
                      type="password"
                      value={memberPassword}
                      onChange={(event) => setMemberPassword(event.target.value)}
                      className={styles.input}
                      placeholder="Set a temporary password"
                      autoComplete="new-password"
                      minLength={10}
                      required
                    />
                  </div>
                  <div className={styles.actionRow}>
                    <button type="submit" className={styles.primaryButton} disabled={pendingAction !== null}>
                      {pendingAction === "create-member" ? "Creating…" : "Add Member"}
                    </button>
                  </div>
                </form>
              </div>
            </section>
          ) : (
            <section className={styles.statePanel}>
              <span className={styles.eyebrow}>Member Management</span>
              <p>Only the business admin can add organization members.</p>
            </section>
          )}

          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionLabel}>Organization-Owned Accounts</span>
              <div className={styles.titleRow}>
                <h2>Funded Account Coverage</h2>
                <span className={styles.countBadge}>{pluralize(organizationAccounts.length, "organization account")}</span>
              </div>
              <p className={styles.sectionCopy}>
                Accounts shown here are owned by {activeOrganizationName}. Assigned traders operate them without owning them.
              </p>
            </div>

            {currentUser?.is_organization_admin ? (
              <form onSubmit={createOrganizationAccount} className={styles.formCard} aria-busy={pendingAction === "create-account"}>
                <div className={styles.formHeader}>
                  <span className={styles.formKicker}>Org-owned account</span>
                  <h3>Create and Assign Account</h3>
                  <p>
                    Create a funded account owned by the organization, then assign an operator.
                  </p>
                </div>
                <div className={styles.accountCreateGrid}>
                  <div className={styles.field}>
                    <label htmlFor="organization-account-name">Account name</label>
                    <input
                      id="organization-account-name"
                      value={accountName}
                      onChange={(event) => setAccountName(event.target.value)}
                      className={styles.input}
                      placeholder="Funded account name"
                      required
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="organization-account-assignee">Assigned operator</label>
                    <select
                      id="organization-account-assignee"
                      value={accountAssignedUserId ?? ""}
                      onChange={(event) =>
                        setAccountAssignedUserId(
                          event.target.value ? Number(event.target.value) : null,
                        )}
                      className={styles.input}
                    >
                      <option value="">Unassigned</option>
                      {organizationUsers.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.username}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className={styles.actionRow}>
                  <button type="submit" className={styles.primaryButton} disabled={pendingAction !== null}>
                    {pendingAction === "create-account" ? "Creating…" : "Create Account"}
                  </button>
                </div>
              </form>
            ) : null}

            {organizationAccounts.length === 0 ? (
              <p className={styles.emptyState}>
                No organization-owned accounts yet. Create and assign a funded account before traders import organization trades.
              </p>
            ) : (
              <ul className={styles.accountList} aria-label="Organization-owned accounts">
                {organizationAccounts.map((account) =>
                  renderAccountRow(account, `Owned by ${activeOrganizationName}`, {
                    manage: Boolean(currentUser?.is_organization_admin),
                    showAssignment: true,
                  }),
                )}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}

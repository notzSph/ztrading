"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { FaMoon, FaSignOutAlt, FaSun } from "react-icons/fa";

import { useLayout } from "@/lib/hooks/useLayout";
import { useTheme } from "@/lib/hooks/useTheme";
import SidebarTile from "@/lib/ui/sideBarTile/sideBarTile";
import { SIDEBAR_ITEMS } from "@/lib/utils/const.utils";

import styles from "./sideBar.module.scss";

const NAV_GROUPS: ReadonlyArray<{ label: string; hrefs: readonly string[] }> = [
  {
    label: "Analytics",
    hrefs: ["/dashboard", "/tradelog", "/performance", "/daily"],
  },
  { label: "Research", hrefs: ["/datafeed", "/models"] },
  {
    label: "Workspace",
    hrefs: ["/businesses", "/users"],
  },
  {
    label: "Account",
    hrefs: ["/profile", "/settings"],
  },
];

type SidebarUser = {
  username: string;
  profile_pic?: string | null;
  profile_type?: string;
  organization_id?: number | null;
  organization?: {
    name: string;
  } | null;
  active_scope?: "personal" | "organization" | "combined";
  memberships?: Array<{
    organization_id: number;
    organization: {
      name: string;
    };
    is_organization_admin: boolean;
  }>;
};

function getInitials(value: string | undefined) {
  const parts = (value ?? "User")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  return parts.map((part) => part.charAt(0).toUpperCase()).join("") || "U";
}

export default function Sidebar() {
  const { isMobile } = useLayout();
  const { theme, setTheme } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const [user, setUser] = useState<SidebarUser | null>(null);
  const [imageBroken, setImageBroken] = useState(false);
  const [switchingContext, setSwitchingContext] = useState(false);

  useEffect(() => {
    let mounted = true;

    const loadUser = async () => {
      try {
        if (!apiBase) {
          return;
        }

        const res = await fetch(`${apiBase}/api/v1/auth/me`, {
          credentials: "include",
          cache: "no-store",
        });

        if (!res.ok) {
          return;
        }

        const payload = (await res.json()) as SidebarUser;
        if (!mounted) {
          return;
        }

        setUser(payload);
        setImageBroken(false);
      } catch {
        if (mounted) {
          setUser(null);
        }
      }
    };

    loadUser();

    return () => {
      mounted = false;
    };
  }, [apiBase]);

  const username = user?.username ?? "Workspace";
  const contextOptions = useMemo(
    () => [
      { value: "personal", label: "Personal" },
      ...((user?.memberships?.length ?? 0) > 0
        ? [{ value: "combined", label: "Combined / My Total" }]
        : []),
      ...((user?.memberships ?? []).map((membership) => ({
        value: String(membership.organization_id),
        label: membership.organization.name,
      }))),
    ],
    [user?.memberships],
  );
  const activeContextValue =
    user?.active_scope === "combined"
      ? "combined"
      : user?.organization_id != null
        ? String(user.organization_id)
        : "personal";
  const profileSubtitle =
    user?.active_scope === "combined"
      ? "Combined context"
      : user?.organization?.name
        ? `${user.organization.name} context`
        : "Personal context";
  const profileImageSrc =
    apiBase && user?.profile_pic
      ? `${apiBase}/uploads/profile_pics/${user.profile_pic}`
      : null;
  const containerClass = `${styles.sidebar} w-100 h-100 f-column px-3 pt-4 pb-3 ${isMobile ? "d-none" : ""}`;

  const handleContextChange = async (nextValue: string) => {
    if (!apiBase || switchingContext) {
      return;
    }

    setSwitchingContext(true);

    try {
      const res = await fetch(`${apiBase}/api/v1/auth/active-organization`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organization_id:
            nextValue === "personal" || nextValue === "combined"
              ? null
              : Number(nextValue),
          scope:
            nextValue === "combined"
              ? "combined"
              : nextValue === "personal"
                ? "personal"
                : "organization",
        }),
      });

      if (!res.ok) {
        throw new Error("Could not switch business context");
      }

      const payload = (await res.json()) as SidebarUser;
      setUser(payload);
      window.location.reload();
    } catch {
      setSwitchingContext(false);
    }
  };

  const handleLogout = async () => {
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/logout`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error("Logout failed");
      }
      router.replace("/login");
      router.refresh();
    } catch {
      // Keep the session intact if the API cannot confirm logout.
    }
  };

  return (
    <aside className={containerClass}>
      <div className={styles.topSection}>
        <Link href="/dashboard" className={styles.brandLink}>
          <div className={styles.logoContainer}>
            <span className={styles.brandMark}>z</span>
            <div className={styles.brandCopy}>
              <span className={styles.brandName}>zTrading</span>
              <span className={`${styles.brandTag} uppercase`}>Analytics workspace</span>
            </div>
          </div>
        </Link>

        <div className={styles.profileRow}>
          {profileImageSrc && !imageBroken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profileImageSrc}
              alt={`${username} profile`}
              className={styles.avatarImage}
              onError={() => setImageBroken(true)}
            />
          ) : (
            <div className={styles.avatarFallback}>{getInitials(username)}</div>
          )}
          <div className={styles.profileMeta}>
            <span className={styles.username}>{username}</span>
            <span className={styles.profileDetail}>{profileSubtitle}</span>
          </div>
        </div>

        <section className={styles.contextSwitcher} aria-label="Business context selector">
          <div className={`${styles.contextHeader} uppercase`}>
            <span>Workspace Context</span>
            <span className={styles.contextValue}>
              {activeContextValue === "personal"
                ? "Personal"
                : activeContextValue === "combined"
                  ? "Combined"
                  : "Business"}
            </span>
          </div>
          <select
            className={styles.contextSelect}
            aria-label="Active workspace context"
            aria-describedby="workspace-context-hint"
            value={activeContextValue}
            disabled={switchingContext}
            onChange={(event) => handleContextChange(event.target.value)}
          >
            {contextOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span id="workspace-context-hint" className={styles.contextHint}>
            Combined adds your personal trades to business trades attributed to you.
          </span>
        </section>
      </div>

      <nav className={styles.navDock} aria-label="Primary navigation">
        <ul className={`${styles.navList} f-column w-100`}>
          {NAV_GROUPS.map((group) => (
            <li key={group.label} className={`${styles.navGroup} f-column`}>
              <span className={`${styles.navGroupLabel} uppercase`}>{group.label}</span>
              <ul>
                {SIDEBAR_ITEMS.filter((item) =>
                  group.hrefs.includes(item.href),
                ).map((item) => {
                  const isActive =
                    pathname === item.href || pathname.startsWith(`${item.href}/`);

                  return (
                    <SidebarTile
                      key={item.href}
                      {...item}
                      active={isActive}
                    />
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      </nav>

      <div className={styles.footerDock}>
        <button
          type="button"
          className={styles.utilityButton}
          aria-label={`Switch to ${theme === "night" ? "light" : "night"} theme`}
          title={`Switch to ${theme === "night" ? "light" : "night"} theme`}
          onClick={() => setTheme(theme === "night" ? "light" : "night")}
        >
          {theme === "night" ? <FaSun size={15} /> : <FaMoon size={15} />}
        </button>
        <button type="button" className={`${styles.utilityButton} ${styles.logoutButton}`} aria-label="Log out" title="Log out" onClick={handleLogout}>
          <FaSignOutAlt size={15} />
        </button>
      </div>
    </aside>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useLayout } from "@/lib/hooks/useLayout";
import { useTheme } from "@/lib/hooks/useTheme";
import SidebarTile from "@/lib/ui/sideBarTile/sideBarTile";
import { SIDEBAR_ITEMS } from "@/lib/utils/const.utils";

import styles from "./sideBar.module.scss";

type SidebarUser = {
  username: string;
  profile_pic?: string | null;
  profile_type?: string;
  organization_id?: number | null;
  organization?: {
    name: string;
  } | null;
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
      ...((user?.memberships ?? []).map((membership) => ({
        value: String(membership.organization_id),
        label: membership.organization.name,
      }))),
    ],
    [user?.memberships],
  );
  const activeContextValue =
    user?.organization_id != null ? String(user.organization_id) : "personal";
  const profileSubtitle = user?.organization?.name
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
          organization_id: nextValue === "personal" ? null : Number(nextValue),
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

  return (
    <aside className={containerClass}>
      <div className={styles.topSection}>
        <Link href="/dashboard" className={styles.brandLink}>
          <div className={styles.logoContainer}>
            <span className={styles.brandMark}>ZH</span>
            <div className={styles.brandCopy}>
              <span className={styles.brandName}>zTrading Hub</span>
              <span className={styles.brandTag}>Analytics workspace</span>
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

        <section className={styles.themeToggle} aria-label="Theme selector">
          <div className={styles.themeHeader}>
            <span>Theme Mode</span>
            <span className={styles.themeValue}>{theme}</span>
          </div>
          <div className={styles.themeButtons}>
            {(["light", "night"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={theme === mode}
                onClick={() => setTheme(mode)}
                className={`${styles.themeButton} ${theme === mode ? styles.themeButtonActive : ""}`}
              >
                {mode}
              </button>
            ))}
          </div>
        </section>

        <section className={styles.contextSwitcher} aria-label="Business context selector">
          <div className={styles.contextHeader}>
            <span>Workspace Context</span>
            <span className={styles.contextValue}>{activeContextValue === "personal" ? "Personal" : "Business"}</span>
          </div>
          <select
            className={styles.contextSelect}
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
          <span className={styles.contextHint}>
            Personal shows your own accounts. Business applies the active organization scope.
          </span>
        </section>
      </div>

      <nav className={styles.navDock}>
        <ul className={styles.navList}>
          {SIDEBAR_ITEMS.map((item, index) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <SidebarTile
                key={`${item.href}-${index}`}
                {...item}
                active={isActive}
              />
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}

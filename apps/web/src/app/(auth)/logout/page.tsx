"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { apiUrl } from "@/lib/utils/api.utils";
import { AuthError, AuthFrame } from "../login/login";
import styles from "../login/login.module.scss";

export default function LogoutClient() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleLogout = async () => {
    setSubmitting(true);
    setError("");

    try {
      const res = await fetch(apiUrl("/api/v1/auth/logout"), {
        method: "POST",
        credentials: "include",
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.detail || "Logout failed.");
      }

      router.replace("/login");
      router.refresh();
    } catch (nextError) {
      console.error("Error during logout:", nextError);
      setError(
        nextError instanceof Error
          ? nextError.message
          : "Could not end the current session.",
      );
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame mode="login">
      <div className={styles.formHeader}>
        <p className={styles.eyebrow}>Session</p>
        <h2>Sign out of zTrading?</h2>
        <p>
          End the current browser session. Your imported trades and workspace data
          remain available the next time you sign in.
        </p>
      </div>

      <div aria-live="polite" aria-atomic="true">
        {error ? <AuthError>{error}</AuthError> : null}
      </div>

      <div className={styles.buttonRow} aria-busy={submitting}>
        <Link className={styles.secondaryAction} href="/dashboard">
          Return to dashboard
        </Link>
        <button type="button" onClick={handleLogout} disabled={submitting}>
          {submitting ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </AuthFrame>
  );
}

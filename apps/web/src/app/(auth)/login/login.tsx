"use client";

import Link from "next/link";
import { FormEvent, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { apiUrl } from "@/lib/utils/api.utils";
import styles from "./login.module.scss";

type AuthMode = "login" | "register" | "reset";

function AuthFrame({
  mode,
  children,
}: {
  mode: AuthMode;
  children: React.ReactNode;
}) {
  const copy = {
    login: {
      eyebrow: "Secure workspace",
      title: "Welcome back",
      body: "Access research, trade logs, performance analytics, and market studies from a focused trading operations shell.",
    },
    register: {
      eyebrow: "Create workspace",
      title: "Build your trading hub",
      body: "Create an individual workspace or open a business context for shared accounts and organization scoped analytics.",
    },
    reset: {
      eyebrow: "Account recovery",
      title: "Reset access",
      body: "Request a recovery token, set a new password, and get back into the trading workspace cleanly.",
    },
  }[mode];

  return (
    <main className={styles.authPage}>
      <section className={styles.shell}>
        <aside className={styles.brandPanel}>
          <Link href="/login" className={styles.brand}>
            <span className={styles.brandMark}>ZH</span>
            <span>
              <strong>zTrading Hub</strong>
              <small>Research OS</small>
            </span>
          </Link>

          <div className={styles.brandCopy}>
            <p className={styles.eyebrow}>{copy.eyebrow}</p>
            <h1>{copy.title}</h1>
            <p>{copy.body}</p>
          </div>

          <div className={styles.metricsStrip}>
            <span>
              <strong>TA</strong>
              Models
            </span>
            <span>
              <strong>Risk</strong>
              Analytics
            </span>
            <span>
              <strong>Ops</strong>
              Journal
            </span>
          </div>
        </aside>

        <section className={styles.formPanel}>{children}</section>
      </section>
    </main>
  );
}

export function AuthNotice({ children }: { children: React.ReactNode }) {
  return <p className={styles.notice}>{children}</p>;
}

export function AuthError({ children }: { children: React.ReactNode }) {
  return <p className={styles.error}>{children}</p>;
}

export function AuthLoading({ mode }: { mode: AuthMode }) {
  return (
    <AuthFrame mode={mode}>
      <div className={styles.loadingState} role="status" aria-live="polite">
        <span aria-hidden="true" />
        Loading secure workspace…
      </div>
    </AuthFrame>
  );
}

export { AuthFrame };

export default function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const registered = searchParams.get("registered") === "1";
  const reset = searchParams.get("reset") === "1";
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const statusMessage = useMemo(() => {
    if (registered) return "Account created. Sign in to open your workspace.";
    if (reset) return "Password updated. Sign in with your new password.";
    return null;
  }, [registered, reset]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const formData = new FormData(e.currentTarget);
    const identity = formData.get("identity")?.toString().trim() ?? "";
    const password = formData.get("password")?.toString() ?? "";

    if (!identity || !password) {
      setError("Enter your username/email and password.");
      setSubmitting(false);
      return;
    }

    try {
      const loginBody = identity.includes("@")
        ? { email: identity, password }
        : { username: identity, password };

      const res = await fetch(apiUrl("/api/v1/auth/login"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginBody),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.detail || "Login failed.");
        setSubmitting(false);
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      console.error(err);
      setError("Could not reach the API. Check the deployment URL.");
      setSubmitting(false);
    }
  }

  return (
    <AuthFrame mode="login">
      <div className={styles.formHeader}>
        <p className={styles.eyebrow}>Sign in</p>
        <h2>Open your workspace</h2>
        <p>Use your username or email. The session is stored as an HTTP-only cookie.</p>
      </div>

      <div aria-live="polite" aria-atomic="true">
        {statusMessage && <AuthNotice>{statusMessage}</AuthNotice>}
        {error && <AuthError>{error}</AuthError>}
      </div>

      <form className={styles.form} onSubmit={handleSubmit} aria-busy={submitting}>
        <label htmlFor="identity">Username or email</label>
        <input id="identity" name="identity" type="text" autoComplete="username" required />

        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />

        <button type="submit" disabled={submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <div className={styles.linkRow}>
        <Link href="/reset-password">Forgot password?</Link>
        <span />
        <Link href="/register">Create account</Link>
      </div>
    </AuthFrame>
  );
}

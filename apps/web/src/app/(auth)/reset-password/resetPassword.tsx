"use client";

import { FormEvent, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";

import { apiUrl } from "@/lib/utils/api.utils";
import { AuthError, AuthFrame, AuthNotice } from "../login/login";
import styles from "../login/login.module.scss";

export default function ResetPasswordClient() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const id = searchParams.get("id");
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleForgotSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch(apiUrl("/api/v1/auth/forgot-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();

      if (res.ok) {
        setMessage(
          data.message ||
            "If an account with that email exists, a reset link has been generated.",
        );
      } else {
        setError(data.detail || "Failed to request password reset.");
      }
    } catch (err) {
      console.error(err);
      setError("Could not reach the API. Check the deployment URL.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);
    setError(null);

    if (!token || !id) {
      setError("Invalid or missing reset token.");
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch(apiUrl("/api/v1/auth/reset-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          user_id: Number(id),
          new_password: password,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.detail || "Password reset failed.");
        setSubmitting(false);
        return;
      }

      setMessage(data.message || "Password reset successful.");
      router.replace("/login?reset=1");
    } catch (err) {
      console.error(err);
      setError("Could not reach the API. Check the deployment URL.");
      setSubmitting(false);
    }
  }

  const isResetFlow = Boolean(token && id);

  return (
    <AuthFrame mode="reset">
      <div className={styles.formHeader}>
        <p className={styles.eyebrow}>{isResetFlow ? "New password" : "Recovery"}</p>
        <h2>{isResetFlow ? "Set a new password" : "Recover your account"}</h2>
        <p>
          {isResetFlow
            ? "Choose a new password and return to the login screen."
            : "Enter the email tied to your zTrading Hub account."}
        </p>
      </div>

      <div aria-live="polite" aria-atomic="true">
        {message && <AuthNotice>{message}</AuthNotice>}
        {error && <AuthError>{error}</AuthError>}
      </div>

      {isResetFlow ? (
        <form className={styles.form} onSubmit={handleResetSubmit} aria-busy={submitting}>
          <label htmlFor="password">New password</label>
          <input
            id="password"
            type="password"
            placeholder="Enter new password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            required
          />
          <button type="submit" disabled={submitting}>
            {submitting ? "Updating…" : "Reset password"}
          </button>
        </form>
      ) : (
        <form className={styles.form} onSubmit={handleForgotSubmit} aria-busy={submitting}>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
          <button type="submit" disabled={submitting}>
            {submitting ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
    </AuthFrame>
  );
}

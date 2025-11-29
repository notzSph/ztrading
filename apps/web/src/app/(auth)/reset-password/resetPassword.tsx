"use client";

import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";

export default function ResetPasswordClient() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const id = searchParams.get("id"); // user id from link
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string>("");

  async function handleForgotSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    try {
      const res = await fetch(
        "http://localhost:8000/api/v1/auth/forgot-password",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        }
      );
      const data = await res.json();
      if (res.ok) {
        // data has { message, token, user_id } in dev mode
        setMessage(
          data.message ||
            "If an account with that email exists, a reset link has been generated."
        );
        console.log("DEV reset link:", {
          token: data.token,
          user_id: data.user_id,
        });
      } else {
        setMessage(data.detail || "Failed to request password reset.");
      }
    } catch (error) {
      console.error(error);
      setMessage("An error occurred. Please try again later.");
    }
  }

  async function handleResetSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");

    if (!token || !id) {
      setMessage("Invalid or missing token.");
      return;
    }

    try {
      const res = await fetch(
        "http://localhost:8000/api/v1/auth/reset-password",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            user_id: Number(id),
            new_password: password,
          }),
        }
      );
      const data = await res.json();
      setMessage(data.message || "Password reset response received.");
      if (res.ok) {
        setTimeout(() => router.push("/login"), 2000);
      }
    } catch (error) {
      console.error(error);
      setMessage("An error occurred. Please try again later.");
    }
  }

  return (
    <div style={{ padding: "2rem", textAlign: "center" }}>
      {token && id ? (
        <>
          <h1>Reset Password</h1>
          <form onSubmit={handleResetSubmit}>
            <input
              type="password"
              placeholder="Enter new password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              style={{ width: "300px", padding: "0.5rem" }}
            />
            <br />
            <button type="submit" style={{ marginTop: "1rem" }}>
              Reset Password
            </button>
          </form>
        </>
      ) : (
        <>
          <h1>Forgot Password</h1>
          <form onSubmit={handleForgotSubmit}>
            <input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{ width: "300px", padding: "0.5rem" }}
            />
            <br />
            <button type="submit" style={{ marginTop: "1rem" }}>
              Send Reset Link
            </button>
          </form>
        </>
      )}
      {message && <p style={{ marginTop: "1rem" }}>{message}</p>}
    </div>
  );
}

"use client";

import { FormEvent, useState } from "react";
import styles from "./login.module.scss";
import Image from "next/image";

export default function LoginClient() {
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const formData = new FormData(e.currentTarget);
    const username = formData.get("username")?.toString().trim();
    const password = formData.get("password")?.toString() ?? "";

    if (!username || !password) {
      setError("Please enter username and password.");
      return;
    }

    try {
      const res = await fetch("http://localhost:8000/api/v1/auth/login", {
        method: "POST",
        credentials: "include", // 👈 so cookies are stored
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.detail || "Login failed");
        return;
      }

      alert("Logged in!"); // later: redirect
    } catch (err) {
      console.error(err);
      setError("Something went wrong.");
    }
  }

  return (
    <main className="w-100 h-100 flex-center-all">
      <div className={`${styles.wrapper} w-60 f-row a-center j-between`}>
        <div className="w-50 f-column a-center j-between">
          <Image src={"/public/vercel.svg"} alt="logo" width={300} height={50} />
        </div>
        <div className="w-50 f-column a-start j-between">
          <h1 className="mb-5">Login</h1>
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: "1rem" }}>
              <label htmlFor="username">Username:</label>
              <br />
              <input
                id="username"
                name="username"
                type="text"
                required
                style={{ width: "300px" }}
              />
            </div>

            <div style={{ marginBottom: "1rem" }}>
              <label htmlFor="password">Password:</label>
              <br />
              <input
                id="password"
                name="password"
                type="password"
                required
                style={{ width: "300px" }}
              />
            </div>

            <button type="submit">Login</button>
          </form>
          <div className="f-row mt-5">
            <a href="/reset-password">Forgot Password?</a>
            <p className="ml-2">|</p>
            <a className="ml-2" href="/register">Don't Have an Account?</a>
          </div>
          {error && <p style={{ color: "red", marginTop: "1rem" }}>{error}</p>}
        </div>
      </div>
    </main>
  );
}
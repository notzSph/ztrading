"use client";

import { FormEvent, useState } from "react";

export default function RegisterPage() {
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const formData = new FormData(e.currentTarget);
    const email = formData.get("email")?.toString().trim();
    const username = formData.get("username")?.toString().trim();
    const password = formData.get("password")?.toString() ?? "";

    if (!email || !username || !password) {
      setError("Please fill all fields.");
      return;
    }

    try {
      const res = await fetch("http://localhost:8000/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, username, password }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.detail || "Registration failed");
        return;
      }

      alert("Registered! Now log in.");
    } catch (err) {
      console.error(err);
      setError("Something went wrong.");
    }
  }

  return (
    <main>
      <h1>Register</h1>
      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="email">Email:</label><br />
          <input id="email" name="email" type="email" />
        </div>

        <div>
          <label htmlFor="username">Username:</label><br />
          <input id="username" name="username" type="text" />
        </div>

        <div>
          <label htmlFor="password">Password:</label><br />
          <input id="password" name="password" type="password" />
        </div>

        <button type="submit">Register</button>
      </form>
      {error && <p>{error}</p>}
    </main>
  );
}

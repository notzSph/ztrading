"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import { apiUrl } from "@/lib/utils/api.utils";
import { AuthError, AuthFrame, AuthNotice } from "../login/login";
import styles from "../login/login.module.scss";

export default function RegisterClient() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [mandatory, setMandatory] = useState({
    email: "",
    password: "",
    profileType: "individual",
  });
  const [profilePicFile, setProfilePicFile] = useState<File | null>(null);
  const [username, setUsername] = useState("");
  const [organizationName, setOrganizationName] = useState("");

  function handleMandatorySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);
    const email = formData.get("email")?.toString().trim() || "";
    const password = formData.get("password")?.toString() || "";
    const confirmPassword = formData.get("confirmPassword")?.toString() || "";
    const profileType = formData.get("profileType")?.toString().trim() || "individual";

    if (!email || !password || !confirmPassword) {
      setError("Fill out all account fields.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!["individual", "business"].includes(profileType)) {
      setError("Choose a valid workspace type.");
      return;
    }

    setMandatory({ email, password, profileType });
    setStep(2);
  }

  async function handleOptionalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    if (!username.trim()) {
      setError("Choose a username.");
      setSubmitting(false);
      return;
    }

    if (mandatory.profileType === "business" && !organizationName.trim()) {
      setError("Enter the business name.");
      setSubmitting(false);
      return;
    }

    let profilePic = "";

    if (profilePicFile) {
      const allowedProfileImageTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
      if (!allowedProfileImageTypes.has(profilePicFile.type)) {
        setError("Choose a PNG, JPEG, WebP, or GIF profile image. SVG files are not supported.");
        setSubmitting(false);
        return;
      }
      if (profilePicFile.size > 5 * 1024 * 1024) {
        setError("Profile images must be 5 MB or smaller.");
        setSubmitting(false);
        return;
      }

      const uploadData = new FormData();
      uploadData.append("file", profilePicFile);

      try {
        const uploadRes = await fetch(apiUrl("/api/v1/upload/profile-pic"), {
          method: "POST",
          body: uploadData,
        });
        const uploadJson = await uploadRes.json();

        if (uploadRes.ok && uploadJson.success) {
          profilePic = uploadJson.filename;
        } else {
          setError(uploadJson.detail || "File upload failed.");
          setSubmitting(false);
          return;
        }
      } catch (err) {
        console.error(err);
        setError("Profile image upload failed.");
        setSubmitting(false);
        return;
      }
    }

    try {
      const res = await fetch(apiUrl("/api/v1/auth/register"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: mandatory.email,
          username: username.trim(),
          password: mandatory.password,
          profile_pic: profilePic || null,
          profile_type: mandatory.profileType,
          organization_name:
            mandatory.profileType === "business" ? organizationName.trim() : null,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.detail || data.message || "Registration failed.");
        setSubmitting(false);
        return;
      }

      router.replace("/login?registered=1");
    } catch (err) {
      console.error(err);
      setError("Could not reach the API. Check the deployment URL.");
      setSubmitting(false);
    }
  }

  return (
    <AuthFrame mode="register">
      <div className={styles.formHeader}>
        <p className={styles.eyebrow}>Step {step} of 2</p>
        <h2>{step === 1 ? "Create account" : "Complete workspace"}</h2>
        <p>
          {step === 1
            ? "Start with secure login credentials and choose the workspace scope."
            : "Add the profile details shown across your trading workspace."}
        </p>
      </div>

      <div aria-live="polite" aria-atomic="true">
        {error && <AuthError>{error}</AuthError>}
        {step === 2 && <AuthNotice>{mandatory.email}</AuthNotice>}
      </div>

      {step === 1 ? (
        <form className={styles.form} onSubmit={handleMandatorySubmit}>
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required />

          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="new-password" required />

          <label htmlFor="confirmPassword">Confirm password</label>
          <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required />

          <label htmlFor="profileType">Workspace type</label>
          <select id="profileType" name="profileType" defaultValue="individual">
            <option value="individual">Individual</option>
            <option value="business">Business</option>
          </select>

          <button type="submit">Continue</button>
        </form>
      ) : (
        <form className={styles.form} onSubmit={handleOptionalSubmit} aria-busy={submitting}>
          {mandatory.profileType === "business" && (
            <>
              <label htmlFor="organizationName">Business name</label>
              <input
                id="organizationName"
                name="organizationName"
                type="text"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                required
              />
            </>
          )}

          <label htmlFor="username">Username</label>
          <input
            id="username"
            name="username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
          />

          <label htmlFor="profilePic">Profile picture</label>
          <input
            id="profilePic"
            name="profilePic"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => setProfilePicFile(e.target.files?.[0] ?? null)}
          />

          <div className={styles.buttonRow}>
            <button type="button" className={styles.secondaryButton} onClick={() => setStep(1)}>
              Back
            </button>
            <button type="submit" disabled={submitting}>
              {submitting ? "Creating…" : "Create account"}
            </button>
          </div>
        </form>
      )}

      <div className={styles.linkRow}>
        <Link href="/login">Already have an account?</Link>
      </div>
    </AuthFrame>
  );
}

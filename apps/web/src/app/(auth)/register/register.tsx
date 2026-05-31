"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
// import styles from "./register.module.scss";

export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [error, setError] = useState<string | null>(null);

  // hold step 1 data
  const [mandatory, setMandatory] = useState({
    email: "",
    password: "",
    profileType: "individual",
  });

  // local state for profile pic & username
  const [profilePicFile, setProfilePicFile] = useState<File | null>(null);
  const [username, setUsername] = useState("");
  const [organizationName, setOrganizationName] = useState("");

  async function handleMandatorySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);
    const email = formData.get("email")?.toString().trim() || "";
    const password = formData.get("password")?.toString() || "";
    const confirmPassword = formData.get("confirmPassword")?.toString() || "";
    const profileType = formData.get("profileType")?.toString().trim() || "individual";

    if (!email || !password || !confirmPassword) {
      setError("Please fill out all fields.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!["individual", "business"].includes(profileType)) {
      setError("Choose a valid profile type.");
      return;
    }

    setMandatory({ email, password, profileType });
    setStep(2);
  }

  async function handleOptionalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!username.trim()) {
      setError("Please choose a username.");
      return;
    }
    if (
      mandatory.profileType === "business"
      && !organizationName.trim()
    ) {
      setError("Please enter the business name.");
      return;
    }

    let profilePic = "";

    // 1) Upload profile pic if we have one
    if (profilePicFile) {
      const uploadData = new FormData();
      uploadData.append("file", profilePicFile);
      try {
        const uploadRes = await fetch(
          "http://localhost:8000/api/v1/upload/profile-pic",
          {
            method: "POST",
            body: uploadData,
          }
        );
        const uploadJson = await uploadRes.json();
        if (uploadRes.ok && uploadJson.success) {
          profilePic = uploadJson.filename;
        } else {
          setError(uploadJson.detail || "File upload failed.");
          return;
        }
      } catch (err) {
        console.error(err);
        setError("File upload error.");
        return;
      }
    }

    // 2) Call backend register
    const registrationData = {
      email: mandatory.email,
      username: username.trim(),
      password: mandatory.password,
      profile_pic: profilePic || null,
      profile_type: mandatory.profileType,
      organization_name:
        mandatory.profileType === "business" ? organizationName.trim() : null,
    };

    try {
      const res = await fetch(
        "http://localhost:8000/api/v1/auth/register",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(registrationData),
        }
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.detail || data.message || "Registration failed.");
        return;
      }

      // success → go to login
      router.push("/login");
    } catch (err) {
      console.error(err);
      setError("Something went wrong. Please try again later.");
    }
  }

  return (
    <main className="w-100 h-100 flex-center-all">
      <div className="w-60" style={{ display: "flex" }}>
        <div className="w-50">
          {/* Replace with your actual logo path or text */}
          <Image src="/vercel.svg" alt="logo" width={300} height={50} />
        </div>

        <div className="w-50">
          {step === 1 && (
            <>
              <h1>Register</h1>
              <form onSubmit={handleMandatorySubmit}>
                <div style={{ marginBottom: "1rem" }}>
                  <label htmlFor="email">Email:</label>
                  <br />
                  <input
                    id="email"
                    name="email"
                    type="email"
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

                <div style={{ marginBottom: "1rem" }}>
                  <label htmlFor="profileType">Profile Type:</label>
                  <br />
                  <select
                    id="profileType"
                    name="profileType"
                    defaultValue="individual"
                    style={{ width: "300px" }}
                  >
                    <option value="individual">Individual</option>
                    <option value="business">Business</option>
                  </select>
                </div>

                <div style={{ marginBottom: "1rem" }}>
                  <label htmlFor="confirmPassword">Confirm Password:</label>
                  <br />
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    required
                    style={{ width: "300px" }}
                  />
                </div>

                <button type="submit">Next</button>
              </form>
              {error && (
                <p style={{ color: "red", marginTop: "1rem" }}>{error}</p>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <h1>Account Info</h1>
              <form onSubmit={handleOptionalSubmit}>
                {mandatory.profileType === "business" && (
                  <div style={{ marginBottom: "1rem" }}>
                    <label htmlFor="organizationName">Business Name:</label>
                    <br />
                    <input
                      id="organizationName"
                      name="organizationName"
                      type="text"
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      required
                      style={{ width: "300px" }}
                    />
                  </div>
                )}

                <div style={{ marginBottom: "1rem" }}>
                  <label htmlFor="username">Username:</label>
                  <br />
                  <input
                    id="username"
                    name="username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    style={{ width: "300px" }}
                  />
                </div>

                <div style={{ marginBottom: "1rem" }}>
                  <label htmlFor="profilePic">Profile Picture:</label>
                  <br />
                  <input
                    id="profilePic"
                    name="profilePic"
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setProfilePicFile(e.target.files[0]);
                      }
                    }}
                    style={{ width: "300px" }}
                  />
                </div>

                <button type="submit">Register</button>
              </form>
              {error && (
                <p style={{ color: "red", marginTop: "1rem" }}>{error}</p>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}

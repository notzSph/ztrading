import LoginClient, { AuthLoading } from "./login";
import { Suspense } from "react";

export default function LoginPage() {

  return (
    <Suspense fallback={<AuthLoading mode="login" />}>
      <LoginClient />
    </Suspense>
  );
}

"use client";

import { Suspense } from "react";
import ResetPasswordContent from "./resetPassword";
import { AuthLoading } from "../login/login";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthLoading mode="reset" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}

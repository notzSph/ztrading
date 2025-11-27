"use client";

import { Suspense } from "react";
import ResetPasswordContent from "./resetPassword";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <ResetPasswordContent />
    </Suspense>
  );
}

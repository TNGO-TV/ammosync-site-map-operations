"use client";

import { useEffect } from "react";
import { AuthStatusScreen } from "./auth/status-screen";
import { SERVER_ERROR_COPY } from "@/lib/auth/error-pages";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  void error;
  useEffect(() => {
    document.title = `${SERVER_ERROR_COPY.title} · Client Portal`;
  }, []);

  return (
    <AuthStatusScreen
      title={SERVER_ERROR_COPY.title}
      subtitle={SERVER_ERROR_COPY.subtitle}
      alert={SERVER_ERROR_COPY.alert}
      primary={{ label: SERVER_ERROR_COPY.primary, onClick: () => reset() }}
      secondary={{ label: SERVER_ERROR_COPY.secondary, href: "/auth/sign-in" }}
      testId="app-error"
    />
  );
}

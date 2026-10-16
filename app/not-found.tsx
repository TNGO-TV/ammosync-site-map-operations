import type { Metadata } from "next";
import { AuthStatusScreen } from "./auth/status-screen";
import { NOT_FOUND_COPY } from "@/lib/auth/error-pages";

export const metadata: Metadata = {
  title: `${NOT_FOUND_COPY.title} · AmmoSync`,
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <AuthStatusScreen
      title={NOT_FOUND_COPY.title}
      subtitle={NOT_FOUND_COPY.subtitle}
      alert={NOT_FOUND_COPY.alert}
      primary={{ label: NOT_FOUND_COPY.primary, href: "/" }}
      secondary={{ label: NOT_FOUND_COPY.secondary, href: "/auth/sign-in" }}
      testId="not-found"
    />
  );
}

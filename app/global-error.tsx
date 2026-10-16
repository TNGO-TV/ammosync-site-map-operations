"use client";

import { AuthStatusScreen } from "./auth/status-screen";
import { SERVER_ERROR_COPY } from "@/lib/auth/error-pages";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  void error;
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex,nofollow" />
        <title>{`${SERVER_ERROR_COPY.title} · Client Portal`}</title>
        <link rel="stylesheet" href="/fonts/sign-in.css" />
      </head>
      <body>
        <AuthStatusScreen
          title={SERVER_ERROR_COPY.title}
          subtitle={SERVER_ERROR_COPY.subtitle}
          alert={SERVER_ERROR_COPY.alert}
          primary={{ label: SERVER_ERROR_COPY.primary, onClick: () => reset() }}
          secondary={{ label: SERVER_ERROR_COPY.secondary, href: "/auth/sign-in" }}
          testId="global-error"
        />
      </body>
    </html>
  );
}

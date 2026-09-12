import { env } from "cloudflare:workers";

export function getServerEnvironment(): Record<string, unknown> {
  return env as unknown as Record<string, unknown>;
}

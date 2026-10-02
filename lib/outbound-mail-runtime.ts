import { env } from "cloudflare:workers";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { readSendEmailBinding, type MailContext } from "@/lib/outbound-mail";

export function mailContextFromRuntime(): MailContext {
  return {
    environment: getServerEnvironment(),
    emailBinding: readSendEmailBinding(env.EMAIL),
  };
}

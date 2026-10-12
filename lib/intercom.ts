/**
 * Intercom workspace ma1583j3. App ID is public (Messenger snippet).
 * Messenger boots only on signed-in CONSUMER (/app) and DEALER (/dealer).
 * Never on marketing `/`, `/news`, `/offers`, or `/operations`.
 * Fin stays off until Help Center articles are glossary-locked.
 */

export const INTERCOM_APP_ID = "ma1583j3";
export const INTERCOM_API_BASE = "https://api-iam.intercom.io";
export const INTERCOM_WIDGET_SRC = `https://widget.intercom.io/widget/${INTERCOM_APP_ID}`;

export type IntercomAudience = "CONSUMER" | "DEALER";

export type IntercomBootSettings = {
  api_base: typeof INTERCOM_API_BASE;
  app_id: typeof INTERCOM_APP_ID;
  email: string;
  user_id: string;
  name?: string;
  audience: IntercomAudience;
};

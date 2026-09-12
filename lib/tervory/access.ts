export const TERVORY_OWNER_EMAIL = "zenas.capetown@gmail.com";

export function isTervoryOwnerEmail(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === TERVORY_OWNER_EMAIL;
}

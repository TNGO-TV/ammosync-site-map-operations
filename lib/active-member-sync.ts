export const ACTIVE_MEMBER_SYNC_INTERVAL_SECONDS = 15 * 60;

export type StoredMemberIdentity = {
  email: string;
  displayName: string;
  lastSeenAtEpoch: number | null;
};

export function activeMemberNeedsSync(
  stored: StoredMemberIdentity,
  current: Pick<StoredMemberIdentity, "email" | "displayName">,
  nowEpochSeconds: number,
): boolean {
  if (stored.email !== current.email || stored.displayName !== current.displayName) {
    return true;
  }
  return !Number.isFinite(stored.lastSeenAtEpoch)
    || Number(stored.lastSeenAtEpoch) <= nowEpochSeconds - ACTIVE_MEMBER_SYNC_INTERVAL_SECONDS;
}

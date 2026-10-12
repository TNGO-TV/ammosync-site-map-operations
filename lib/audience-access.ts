/**
 * Audience shells (/app, /dealer): signed-in identity + (owner privilege OR
 * active CONSUMER/DEALER purchasing membership). Owner allowlist is NOT
 * required to hold a Google identity session — only for owner surfaces.
 */

import { redirect } from "next/navigation";
import {
  ensureAudienceMembership,
  findActiveAudienceMembership,
  normalizeCommerceAudience,
  type CommerceAudience,
  type PurchasingContext,
} from "@/lib/commerce-audience";
import {
  audienceJoinPath,
  ownerSignInPath,
  safeRelativeReturnPath,
} from "@/lib/owner-auth-paths";
import {
  getGoogleIdentity,
  getOwnerUser,
  type GoogleIdentity,
  type OwnerUser,
} from "@/lib/owner-user";
import { requireActiveMember, type ActiveMember } from "@/lib/review";
import { ReviewHttpError } from "@/lib/review-error";

export type AudienceAccess = {
  identity: GoogleIdentity;
  owner: OwnerUser | null;
  member: ActiveMember;
  audience: CommerceAudience;
  membership: PurchasingContext | null;
  accessVia: "owner" | "membership";
};

export function parseAudienceParam(value: unknown): CommerceAudience | null {
  return normalizeCommerceAudience(value);
}

function isNextControlFlow(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const digest = "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";
  return digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_NOT_FOUND");
}

function deskUnavailablePath(returnTo: string, error: unknown): string {
  const code = error instanceof ReviewHttpError ? error.code : "APP_UNAVAILABLE";
  const params = new URLSearchParams({
    code,
    return_to: returnTo,
  });
  const desk = returnTo.startsWith("/dealer") ? "/dealer/unavailable" : "/app/unavailable";
  return `${desk}?${params.toString()}`;
}

function ownerSessionMember(identity: GoogleIdentity): ActiveMember {
  return {
    id: `owner-session:${identity.email.trim().toLowerCase()}`,
    platformUserId: identity.userId,
    displayName: identity.displayName || identity.email,
    role: "OPERATIONS",
  };
}

export async function requireAudienceAccess(
  audience: CommerceAudience,
  returnTo: string,
): Promise<AudienceAccess> {
  const safeReturnTo = safeRelativeReturnPath(returnTo);
  const googleIdentity = await getGoogleIdentity();
  const owner = await getOwnerUser();
  const identity = googleIdentity ?? owner;
  if (!identity) {
    redirect(ownerSignInPath(safeReturnTo));
  }

  let member: ActiveMember;
  try {
    member = await requireActiveMember(identity);
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    if (error instanceof ReviewHttpError && error.status === 401) {
      redirect(ownerSignInPath(safeReturnTo));
    }
    if (owner) {
      member = ownerSessionMember(identity);
    } else {
      redirect(deskUnavailablePath(safeReturnTo, error));
    }
  }

  try {
    if (owner) {
      return {
        identity,
        owner,
        member,
        audience,
        membership: null,
        accessVia: "owner",
      };
    }

    const membership = await findActiveAudienceMembership(member.id, audience);
    if (!membership) {
      redirect(audienceJoinPath(audience, safeReturnTo));
    }

    return {
      identity,
      owner: null,
      member,
      audience,
      membership,
      accessVia: "membership",
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    if (owner) {
      return {
        identity,
        owner,
        member,
        audience,
        membership: null,
        accessVia: "owner",
      };
    }
    redirect(deskUnavailablePath(safeReturnTo, error));
  }
}

export async function completeAudienceJoin(input: {
  audience: CommerceAudience;
  returnTo: string;
}): Promise<{ returnTo: string; membership: PurchasingContext }> {
  const identity = await getGoogleIdentity();
  if (!identity) {
    throw new ReviewHttpError(
      401,
      "AUTHENTICATION_REQUIRED",
      "Google sign-in is required before creating an AmmoSync membership.",
    );
  }

  const member = await requireActiveMember(identity);
  const membership = await ensureAudienceMembership(member, input.audience);
  return {
    returnTo: safeRelativeReturnPath(input.returnTo),
    membership,
  };
}

export type DealerClaimActor = {
  identity: GoogleIdentity;
  owner: OwnerUser | null;
  member: ActiveMember;
  accessVia: "owner" | "membership";
};

export async function requireDealerClaimActor(): Promise<DealerClaimActor> {
  const googleIdentity = await getGoogleIdentity();
  const owner = await getOwnerUser();
  const identity = googleIdentity ?? owner;
  if (!identity?.email) {
    throw new ReviewHttpError(
      401,
      "AUTHENTICATION_REQUIRED",
      "Sign in before claiming a profile.",
    );
  }

  const member = await requireActiveMember(identity);

  if (owner) {
    return {
      identity,
      owner,
      member,
      accessVia: "owner",
    };
  }

  const membership = await findActiveAudienceMembership(member.id, "DEALER");
  if (!membership) {
    throw new ReviewHttpError(
      403,
      "DEALER_MEMBERSHIP_REQUIRED",
      "A dealer membership is required to claim a profile.",
    );
  }

  return {
    identity,
    owner: null,
    member,
    accessVia: "membership",
  };
}

export async function requireConsumerPortalActor(): Promise<DealerClaimActor> {
  const googleIdentity = await getGoogleIdentity();
  const owner = await getOwnerUser();
  const identity = googleIdentity ?? owner;
  if (!identity?.email) {
    throw new ReviewHttpError(
      401,
      "AUTHENTICATION_REQUIRED",
      "Sign in before using the client portal.",
    );
  }

  const member = await requireActiveMember(identity);
  if (owner) {
    return {
      identity,
      owner,
      member,
      accessVia: "owner",
    };
  }

  const membership = await findActiveAudienceMembership(member.id, "CONSUMER");
  if (!membership) {
    const dealer = await findActiveAudienceMembership(member.id, "DEALER");
    throw new ReviewHttpError(
      403,
      dealer ? "CLIENT_DEALER_SPLIT" : "CONSUMER_MEMBERSHIP_REQUIRED",
      dealer
        ? "Client sandbox actions stay on /app with a client membership. Shop rails stay on /dealer."
        : "A client membership is required for Deposit Ammo and Request Delivery.",
    );
  }

  return {
    identity,
    owner: null,
    member,
    accessVia: "membership",
  };
}

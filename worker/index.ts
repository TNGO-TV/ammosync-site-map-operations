/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import { runGroupBuyLifecycleMaintenance } from "../lib/group-buy-lifecycle";
import { portalEntryPathForHost } from "../lib/portal-hosts";
import {
  isOwnerCaptureBridgeRequest,
  publicPreviewBlockedResponse,
  publicPreviewRestrictionForRequest,
} from "../lib/public-preview";
import { resolveAuthenticatedEmailFromRequest } from "../lib/owner-auth-request";
import { runWorkflowMaintenance } from "../lib/workflow-runner";
import { isCacheablePublicPage, isCacheableStaticPath, withCacheControl } from "../lib/edge-cache";
import { handleTervoryCloudRequest, TERVORY_CLOUD_PATH } from "../lib/tervory/cloud-worker";
import { handleMigrationExport, migrationPaused, MIGRATION_PATH, type MigrationEnvironment } from "../lib/migration-export";
import type { TervoryObjectStore } from "../lib/tervory/durable/ports";

interface Env extends MigrationEnvironment {
  ASSETS: Fetcher;
  DB: D1Database;
  RESEARCH_EVIDENCE: TervoryObjectStore & MigrationEnvironment["RESEARCH_EVIDENCE"];
  TERVORY_CLOUD_WORKER_TOKEN?: string;
  TERVORY_CLOUD_WORKER_ENABLED?: string;
  AMMOSYNC_OWNER_CAPTURE_CLOUD_ENGINE_ENABLED?: string;
  AMMOSYNC_PUBLIC_PREVIEW_MODE?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  AUTH_SECRET?: string;
  AMMOSYNC_OWNER_EMAILS?: string;
  AMMOSYNC_OWNER_AUTH_OAI_FALLBACK?: string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    if (host === "ammosync.co.za" || host === "www.ammosync.co.za") {
      url.hostname = "ammosync.com";
      return Response.redirect(url.toString(), 301);
    }
    // Portal hosts: "/" → gated shell entry (clients → /app, dealers → /dealer, ops → /operations).
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/") {
      const portalEntry = portalEntryPathForHost(url.hostname);
      if (portalEntry) {
        return new Response(null, {
          status: 307,
          headers: {
            location: portalEntry,
            "cache-control": "private, no-store",
          },
        });
      }
    }
    if (url.pathname === MIGRATION_PATH) return handleMigrationExport(request, env);
    // A bounded migration window drains every dynamic handler, including GETs
    // that initialize member records. Static assets remain available.
    if (migrationPaused(env)) {
      return new Response("AmmoSync is briefly paused for a verified data backup. Please retry shortly.", {
        status: 503, headers: { "cache-control": "no-store", "retry-after": "60" },
      });
    }
    // The Sites private gate still applies. This route also requires its own server secret.
    if (url.pathname === TERVORY_CLOUD_PATH) return handleTervoryCloudRequest(request, env);
    const ownerCaptureBridgeRequest = isOwnerCaptureBridgeRequest(request);
    const ownerCaptureSubmission = request.method === "POST"
      && url.pathname === "/api/operations/research-captures";

    if ((ownerCaptureBridgeRequest || ownerCaptureSubmission)
      && env.AMMOSYNC_OWNER_CAPTURE_CLOUD_ENGINE_ENABLED !== "ENABLED") {
      return Response.json({
        code: "OWNER_CAPTURE_CLOUD_ENGINE_REQUIRED",
        message: "The private research inbox remains paused until its cloud engine is enabled.",
        status: 503,
      }, { status: 503, headers: { "cache-control": "private, no-store" } });
    }

    if ((request.method === "GET" || request.method === "HEAD") && isCacheableStaticPath(url.pathname)) {
      const asset = await handler.fetch(request, env, ctx);
      return withCacheControl(asset, "public, max-age=31536000, immutable");
    }

    const authenticatedEmail = await resolveAuthenticatedEmailFromRequest(
      request,
      env as unknown as Record<string, unknown>,
    );
    const publicPreviewRestriction = publicPreviewRestrictionForRequest(
      request,
      env as unknown as Record<string, unknown>,
      authenticatedEmail,
    );
    if (publicPreviewRestriction && !ownerCaptureBridgeRequest) {
      return publicPreviewBlockedResponse(publicPreviewRestriction);
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    const rendered = await handler.fetch(request, env, ctx);
    if (isCacheablePublicPage(request) && rendered.ok) {
      return withCacheControl(rendered, "public, max-age=30, s-maxage=60, stale-while-revalidate=120");
    }
    return rendered;
  },

  scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    if (migrationPaused(env)) return;
    ctx.waitUntil(
      (async () => {
        const groupBuy = await runGroupBuyLifecycleMaintenance({
          db: env.DB,
          environment: env as unknown as Record<string, unknown>,
          now: Math.floor(controller.scheduledTime / 1000),
        });
        const result = await runWorkflowMaintenance(env.DB, {
          environment: env as unknown as Record<string, unknown>,
        });
          console.info("workflow maintenance completed", {
            cron: controller.cron,
            scheduledTime: controller.scheduledTime,
            requeuedBeforeDispatch: result.requeuedBeforeDispatch,
            reconciliationRequired: result.reconciliationRequired,
            storedOutcomeAppliedCount: result.storedOutcomeAppliedCount,
            providerDispatchCount: result.providerDispatchCount,
            outboxPublishedCount: result.outboxPublishedCount,
            outboxFailedCount: result.outboxFailedCount,
            outboxFenceLostCount: result.outboxFenceLostCount,
            outboxHashBackfilledCount: result.outboxHashBackfilledCount,
            outboxInvalidPayloadCount: result.outboxInvalidPayloadCount,
            groupBuyLockedCampaignCount: groupBuy.lockedCampaignCount,
            groupBuyExpiredCampaignCount: groupBuy.expiredCampaignCount,
            groupBuyExpiredAcceptanceCount: groupBuy.expiredAcceptanceCount,
            groupBuyFinalizedSnapshotCount: groupBuy.finalizedSnapshotCount,
            groupBuyDeferredSnapshotCount: groupBuy.deferredSnapshotCount,
          });
        })()
        .catch((error: unknown) => {
          console.error("workflow maintenance failed", {
            cron: controller.cron,
            scheduledTime: controller.scheduledTime,
            errorName: error instanceof Error ? error.name : "UnknownError",
          });
          throw error;
        }),
    );
  },
};

export default worker;

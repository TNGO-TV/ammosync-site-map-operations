import { resolveRuntimeModeOrBlocked, isProductionRuntime } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";

import { runtimeBannerCopy } from "@/lib/runtime-banner-copy";

export function RuntimeModeBanner() {
  const environment = getServerEnvironment();
  const mode = resolveRuntimeModeOrBlocked(environment);
  const copy = runtimeBannerCopy(mode, isProductionRuntime(environment));
  if (!copy) return null;
  const background = copy.tone === "error" ? "#7f1d1d" : copy.tone === "locked" ? "#c4845a" : "#1e3a5f";
  return (
    <div
      role="status"
      data-testid="runtime-mode-banner"
      data-mode={mode}
      style={{ position: "sticky", top: 0, zIndex: 1000, background, color: "#fff", textAlign: "center", padding: "8px 16px", font: "600 14px/1.4 Inter, system-ui, sans-serif" }}
    >
      {copy.text}
    </div>
  );
}

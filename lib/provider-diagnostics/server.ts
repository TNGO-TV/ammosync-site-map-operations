import snapshot from "./snapshot.json";
import { analyzeSnapshot } from "./analyze";
import type { DiagnosticSnapshot } from "./contracts";

// Server imports only. No credential, private path, raw header or product data is retained here.
export function getProviderDiagnosticReport() {
  return analyzeSnapshot(snapshot as DiagnosticSnapshot, new Date().toISOString());
}

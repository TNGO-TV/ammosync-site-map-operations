import type { ReactNode } from "react";
import { OperationsDeskFrame } from "./operations-desk-frame";

export const dynamic = "force-dynamic";

export default function OperationsLayout({ children }: { children: ReactNode }) {
  return <OperationsDeskFrame>{children}</OperationsDeskFrame>;
}

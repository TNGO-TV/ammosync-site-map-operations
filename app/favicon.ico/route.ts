import { NextResponse } from "next/server";

/** Legacy /favicon.ico probes → existing SVG mark. */
export function GET() {
  return NextResponse.redirect(new URL("/favicon.svg", "https://ammosync.com"), 308);
}

/** Build-time git SHA, injected by vite `define` (see vite.config.ts). Never read from git at runtime. */
declare const __AMMOSYNC_GIT_SHA__: string | undefined;

const injected = typeof __AMMOSYNC_GIT_SHA__ === "string" ? __AMMOSYNC_GIT_SHA__ : "";

export const BUILD_GIT_SHA: string = /^[0-9a-f]{40}$/.test(injected) ? injected : "unknown";
export const BUILD_GIT_SHA_SHORT: string = BUILD_GIT_SHA === "unknown" ? "unknown" : BUILD_GIT_SHA.slice(0, 7);

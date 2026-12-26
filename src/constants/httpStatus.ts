/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * HTTP statuses, as the bridge between an editor and its servers reads them.
 *
 * Pure: no `vscode`, so the extension and the webview both import it.
 *
 * @module constants/httpStatus
 */

/** The statuses whose response has no body: `Response` refuses to be built with one. */
const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([
  101, 103, 204, 205, 304,
]);

/**
 * Whether a response of this status has no body: a kernel's interrupt and a
 * deleted kernel or session answer 204. `new Response(body, { status })`
 * throws for such a status with any body, an empty one included.
 *
 * @param status - The HTTP status.
 *
 * @returns True for 101, 103, 204, 205 and 304.
 */
export function isNullBodyStatus(status: number): boolean {
  return NULL_BODY_STATUSES.has(status);
}

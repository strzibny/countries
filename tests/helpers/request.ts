/**
 * The headers of the request a route handler is handling. Route handlers read them
 * through `headers()` from next/headers, which only works inside Next.js; tests/setup.ts
 * points it here, and tests/helpers/api.ts sets them before calling a handler.
 */
export const requestHeaders = { current: new Headers() }

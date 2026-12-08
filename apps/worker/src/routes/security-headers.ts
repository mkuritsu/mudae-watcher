import type { Context, Next } from "hono";

// `public/_headers` only reaches the website's static assets; the API's responses need these too.
export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
} as const;

export async function securityHeaders(c: Context, next: Next) {
  await next();
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    c.res.headers.set(name, value);
  }
}

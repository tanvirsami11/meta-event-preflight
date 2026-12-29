// Shared HTTP helpers for the agent endpoints.
// Issue: MCP and REST routes need identical CORS, body limits and abuse caps.
// Use case: both routes stay consistent; the free tier cannot be hammered
// into burning the site's Cloudflare Functions quota.
// What changed: new helper module for the agent-endpoint test.

export const MAX_BODY_BYTES = 131_072; // 128 KB request cap

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
};

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS },
  });
}

export function optionsResponse() {
  return new Response(null, { status: 204, headers: CORS });
}

// Best-effort per-isolate rate limit (not durable across isolates).
// 60 requests/minute/IP is far above a real agent validation workflow.
const buckets = new Map();
export function rateLimited(request) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const now = Date.now();
  const bucket = buckets.get(ip) ?? [];
  const recent = bucket.filter((t) => now - t < 60_000);
  recent.push(now);
  buckets.set(ip, recent);
  if (buckets.size > 10_000) buckets.clear();
  return recent.length > 60;
}

export async function readJsonBody(request) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return { error: { code: 'BODY_TOO_LARGE', message: `Request body exceeds ${MAX_BODY_BYTES} bytes. Free limit: 500 rows per call; larger files belong in the web tool at https://meta.danubeledger.com.` } };
  }
  try {
    return { value: JSON.parse(text) };
  } catch {
    return { error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } };
  }
}

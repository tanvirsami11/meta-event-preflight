// REST twin of the MCP validate tool: POST /api/validate
// Issue: not every agent speaks MCP; plain HTTP agents need the same check.
// Use case: POST {"csv_text": "...", "fixed_event_name": "Purchase",
// "fixed_action_source": "physical_store"} -> summary + masked diagnostics.
// What changed: new route sharing the MCP core; stateless, nothing stored.

import { validateCsv, requirements } from '../_lib/preflight.js';
import { jsonResponse, optionsResponse, rateLimited, readJsonBody } from '../_lib/http.js';

export async function onRequest(context) {
  const { request } = context;
  if (request.method === 'OPTIONS') return optionsResponse();
  if (request.method === 'GET') {
    return jsonResponse({
      endpoint: 'POST https://meta.danubeledger.com/api/validate',
      mcp_endpoint: 'https://meta.danubeledger.com/mcp',
      docs: 'https://meta.danubeledger.com/agent.html',
      example_request: {
        csv_text: 'event_name,event_time,email,value,currency\nPurchase,1735689600,buyer@example.com,49.99,USD',
        fixed_action_source: 'physical_store',
      },
      requirements: requirements(),
    });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST with a JSON body containing csv_text.' } }, 405);
  }
  if (rateLimited(request)) {
    return jsonResponse({ error: { code: 'RATE_LIMITED', message: 'Free endpoint limit: 60 requests/minute.' } }, 429);
  }
  const { value, error } = await readJsonBody(request);
  if (error) return jsonResponse({ ok: false, error }, 400);
  const result = validateCsv(value ?? {});
  return jsonResponse(result, result.ok ? 200 : 400);
}

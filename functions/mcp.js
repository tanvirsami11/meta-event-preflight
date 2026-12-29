// Remote MCP server (stateless Streamable HTTP) for Meta Event Preflight.
// Issue: agents could not call the validator; only humans in a browser could.
// Use case: Claude/Cursor/any MCP client connects to https://meta.danubeledger.com/mcp
// and validates an offline-conversion CSV before uploading it to Meta.
// What changed: new /mcp route — initialize, ping, tools/list, tools/call.
// No auth, no sessions, no storage: input is processed in memory only.

import { validateCsv, requirements, NON_WEB_ACTION_SOURCES } from './_lib/preflight.js';
import { jsonResponse, optionsResponse, rateLimited, readJsonBody } from './_lib/http.js';

const SERVER_INFO = { name: 'meta-event-preflight', title: 'Meta Event Preflight', version: '1.0.0' };
const DEFAULT_PROTOCOL = '2025-06-18';

export const TOOLS = [
  {
    name: 'validate_meta_events_csv',
    title: 'Validate Meta offline events CSV',
    description:
      'Validate a CRM/POS offline-conversion CSV (or TSV) before sending it to Meta Conversions API. ' +
      'Checks column mapping, required fields, timestamp freshness (7-day rule), action_source, ' +
      'customer identifiers, value/currency and duplicate event_id. Returns a summary plus masked, ' +
      'row-level diagnostics with fixes. Free, no account. Limit 500 rows / 100 KB per call. ' +
      'Input is processed in memory only and never stored or logged; identifier values are masked ' +
      'in the output. If your policy forbids sending customer data to a third party, use the ' +
      'browser-local web tool at https://meta.danubeledger.com instead.',
    inputSchema: {
      type: 'object',
      properties: {
        csv_text: { type: 'string', description: 'CSV or TSV text with a header row, e.g. "event_name,event_time,email,value,currency\\nPurchase,1735689600,buyer@example.com,49.99,USD".' },
        fixed_event_name: { type: 'string', description: 'Event name for all rows when the CSV has no event_name column, e.g. "Purchase" or "Lead".' },
        fixed_action_source: { type: 'string', enum: NON_WEB_ACTION_SOURCES, description: 'Non-web action source for all rows when the CSV has no action_source column. Never assumed; must be explicit.' },
        timezone: { type: 'string', description: 'IANA timezone (e.g. "Europe/Budapest") used only for timestamps without an offset. Naive timestamps without a timezone are rejected, never guessed.' },
        default_phone_country_code: { type: 'string', description: 'Digits-only country code (e.g. "1", "36") for phone numbers without a + prefix.' },
        column_mappings: {
          type: 'object',
          description: 'Optional explicit header -> Meta field mapping overriding auto-detection. Fields: event_name, event_time, action_source, event_id, em, ph, external_id, lead_id, fn, ln, value, currency, order_id. Empty string unmaps a header.',
          additionalProperties: { type: 'string' },
        },
      },
      required: ['csv_text'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'get_meta_event_requirements',
    title: 'Meta offline event requirements',
    description:
      'Return the requirements for a valid Meta offline/non-web conversion event: required fields, ' +
      'the 7-day freshness rule, value/currency rule, deduplication, free limits and privacy notes. ' +
      'No input, no customer data involved.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}
function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function toolResult(structured) {
  return {
    content: [{ type: 'text', text: JSON.stringify(structured, null, 2) }],
    structuredContent: structured,
    isError: structured.ok === false,
  };
}

export function handleRpc(message) {
  const { id, method, params } = message ?? {};
  switch (method) {
    case 'initialize':
      return rpcResult(id, {
        protocolVersion: params?.protocolVersion ?? DEFAULT_PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
        instructions:
          'Validate Meta offline-conversion CSVs before uploading them to Meta. ' +
          'Call validate_meta_events_csv with CSV text; fix every error diagnostic, then upload. ' +
          'Free, stateless, nothing stored.',
      });
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, { tools: TOOLS });
    case 'tools/call': {
      const name = params?.name;
      const args = params?.arguments ?? {};
      if (name === 'validate_meta_events_csv') return rpcResult(id, toolResult(validateCsv(args)));
      if (name === 'get_meta_event_requirements') return rpcResult(id, toolResult({ ok: true, ...requirements() }));
      return rpcError(id, -32602, `Unknown tool: ${name}`);
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === 'OPTIONS') return optionsResponse();
  if (request.method === 'GET') {
    // Human/agent-readable discovery document; the protocol itself is POST.
    return jsonResponse({
      name: SERVER_INFO.name,
      title: SERVER_INFO.title,
      version: SERVER_INFO.version,
      description: 'Free remote MCP server: validate Meta offline-conversion CSVs before uploading them to Meta.',
      transport: 'streamable-http',
      endpoint: 'https://meta.danubeledger.com/mcp',
      tools: TOOLS.map((t) => ({ name: t.name, description: t.description })),
      rest_alternative: 'POST https://meta.danubeledger.com/api/validate with the same JSON arguments.',
      docs: 'https://meta.danubeledger.com/agent.html',
      privacy: 'Stateless. Input processed in memory only, never stored or logged.',
    });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST for MCP JSON-RPC, GET for discovery.' } }, 405);
  }
  if (rateLimited(request)) {
    return jsonResponse({ error: { code: 'RATE_LIMITED', message: 'Free endpoint limit: 60 requests/minute. Slow down or use the web tool.' } }, 429);
  }
  const { value, error } = await readJsonBody(request);
  if (error) return jsonResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: error.message } }, 400);
  const messages = Array.isArray(value) ? value : [value];
  const responses = [];
  for (const message of messages) {
    // Notifications (no id) get 202 with an empty body, per Streamable HTTP.
    if (message && message.id === undefined && typeof message.method === 'string') continue;
    responses.push(handleRpc(message));
  }
  if (responses.length === 0) return new Response(null, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  return jsonResponse(Array.isArray(value) ? responses : responses[0]);
}

import { createMcpHandler } from "@modelcontextprotocol/server";

import { withNoticeOnToolError } from "../../sample/transport.js";
import { createDemoServer } from "./server.js";
import { demoHomePage } from "./page.js";

/**
 * The public demo Worker's handler (index.ts is its entry): ynab-mcp-server on its made-up sample plan, open to
 * anyone, with no sign-in. It is deployed only from wrangler.demo.toml
 * (`npm run deploy:demo`); the Deploy to Cloudflare button and DEPLOY.md
 * deploy src/worker/index.ts, which still needs a YNAB token and a sign-in.
 *
 * What keeps it cheap and harmless on a free Cloudflare account:
 * - no YNAB token and no secret is read (see server.ts), and no request
 *   leaves the Worker: global fetch is replaced by one that refuses;
 * - bodies over 64 KiB are cut off while being read, batches are refused,
 *   and answers are small;
 * - an optional per-client rate limit (the DEMO_RATE_LIMITER binding);
 * - past the free plan's daily request allowance Cloudflare answers with an
 *   error until midnight UTC rather than running more.
 */

export interface DemoEnv {
  /** Optional Workers rate limiting binding, keyed by the client's IP address. */
  DEMO_RATE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

/** Request bodies above this are refused with 413 before anything is parsed. */
export const MAX_REQUEST_BODY_SIZE = 64 * 1024;

/** Every outbound request the Worker could make is refused: the demo has nothing to fetch. */
export async function refuseOutboundFetch(input: RequestInfo | URL): Promise<Response> {
  const href = input instanceof Request ? input.url : String(input);
  throw new Error(`The public demo makes no outbound requests; refused ${href}`);
}
globalThis.fetch = refuseOutboundFetch as typeof fetch;

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

function tooManyRequests(): Response {
  return new Response(JSON.stringify({
    jsonrpc: "2.0",
    id: null,
    error: { code: -32000, message: "Too many requests to the public demo from this address. Wait a minute and try again." },
  }), {
    status: 429,
    headers: { "content-type": "application/json", "retry-after": "60", ...SECURITY_HEADERS },
  });
}

/**
 * Tool errors the MCP SDK gives before a tool runs (malformed input) never
 * pass through the tool, so they lack the sample-data notice the tools add.
 * This adds it to every tool error in the answer, JSON or SSE. (An unknown
 * tool name is a protocol error, not a tool answer, and is left as it is.)
 */
export async function addNoticeToToolErrors(response: Response): Promise<Response> {
  const type = response.headers.get("content-type") ?? "";
  const mapMessage = (message: unknown) =>
    Array.isArray(message) ? message.map((m) => withNoticeOnToolError(m)) : withNoticeOnToolError(message as any);

  let body: string;
  if (type.includes("application/json")) {
    const text = await response.text();
    try {
      body = JSON.stringify(mapMessage(JSON.parse(text)));
    } catch {
      body = text;
    }
  } else if (type.includes("text/event-stream")) {
    const text = await response.text();
    body = text.split("\n").map((line) => {
      if (!line.startsWith("data:")) return line;
      try {
        return `data: ${JSON.stringify(mapMessage(JSON.parse(line.slice(5))))}`;
      } catch {
        return line;
      }
    }).join("\n");
  } else {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

function jsonRpcError(status: number, message: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message } }), {
    status,
    headers: { "content-type": "application/json", ...SECURITY_HEADERS, ...headers },
  });
}

/**
 * Reads a request body, stopping as soon as it passes `limit` bytes, whatever
 * Content-Length says (a chunked body has none). Returns null when it is too big.
 */
export async function readBoundedBody(request: Request, limit = MAX_REQUEST_BODY_SIZE): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** The JSON-RPC message a body holds, if it parses; `undefined` otherwise. */
function parseMessage(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function serveMcp(request: Request): Promise<Response> {
  let forward = request;
  let toolCall = false;
  if (request.method === "POST") {
    // The body is read here, once and bounded, so an oversized or chunked body
    // is cut off before it is buffered, and the SDK gets the bytes we checked.
    const body = await readBoundedBody(request);
    if (body === null) return jsonRpcError(413, "Request body too large for the public demo.");
    const message = parseMessage(body);
    // One message per request: a batch (which MCP dropped in 2025-06-18) would
    // let one rate-limited request run up to a hundred tool calls.
    if (Array.isArray(message)) return jsonRpcError(400, "The public demo takes one JSON-RPC message per request, not a batch.");
    toolCall = (message as { method?: unknown } | undefined)?.method === "tools/call";
    forward = new Request(request, { body });
  }

  // Subscriptions are refused (there is nothing to subscribe to). The tools
  // send nothing before their result, so a modern request gets one JSON body;
  // the SDK answers a 2025-protocol request as a short SSE stream that ends
  // with the answer.
  const handler = createMcpHandler(() => createDemoServer(), {
    maxRequestBodySize: MAX_REQUEST_BODY_SIZE,
    maxSubscriptions: 0,
    keepAliveMs: 0,
  });
  try {
    const response = await handler.fetch(forward);
    // Only a tool call's answer is read and rewritten; any other is passed on as it is.
    return toolCall ? await addNoticeToToolErrors(response) : response;
  } finally {
    await handler.close();
  }
}

/**
 * A browser opening the connector address (say, from a link in a post) asks
 * for a page, and gets the home page instead of MCP's JSON "Method not
 * allowed". An MCP client's GET asks for text/event-stream, and still gets
 * MCP's own answer.
 */
export function isBrowserPageRequest(request: Request): boolean {
  const accept = (request.headers.get("accept") ?? "").toLowerCase();
  return accept.includes("text/html") && !accept.includes("text/event-stream");
}

/**
 * Whether a request at the page address (/) goes to MCP, as at /mcp. People
 * paste the link they clicked, the page address, as the connector URL, so an
 * MCP client's POST, DELETE or OPTIONS there, and its GET for an event stream,
 * get exactly what /mcp gives. Any other GET or HEAD (a browser, a link
 * preview, curl) still gets the page.
 */
export function isMcpRequestAtRoot(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return true;
  const accept = (request.headers.get("accept") ?? "").toLowerCase();
  return accept.includes("text/event-stream");
}

export const demoWorker = {
  async fetch(request: Request, env: DemoEnv): Promise<Response> {
    if (env.DEMO_RATE_LIMITER) {
      const key = request.headers.get("cf-connecting-ip") ?? "unknown";
      const { success } = await env.DEMO_RATE_LIMITER.limit({ key });
      if (!success) return tooManyRequests();
    }

    const url = new URL(request.url);
    const read = request.method === "GET" || request.method === "HEAD";
    if (url.pathname === "/mcp" && !(read && isBrowserPageRequest(request))) return serveMcp(request);
    if (url.pathname === "/" && isMcpRequestAtRoot(request)) return serveMcp(request);
    if ((url.pathname === "/" || url.pathname === "/mcp") && read) {
      return new Response(request.method === "HEAD" ? null : demoHomePage(`${url.origin}/mcp`), {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          // The answer at / and /mcp depends on Accept (page for a browser, MCP for a client).
          vary: "accept",
          ...SECURITY_HEADERS,
        },
      });
    }
    return new Response("Not found. The MCP endpoint is /mcp (the page address, /, works too).", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", ...SECURITY_HEADERS } });
  },
};

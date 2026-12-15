import OAuthProvider from "@cloudflare/workers-oauth-provider";

import { AccessHandler, usesAccess } from "./access.js";
import { GitHubHandler, missingGitHubSettings, parseAllowedLogin } from "./github-handler.js";
import { getErrorMessage } from "../tools/errorUtils.js";
import { runAutobudget } from "./autobudget/run.js";
import { McpApiHandler } from "./mcp.js";
import { runNag } from "./nag.js";
import type { WorkerEnv } from "./env.js";

/**
 * Serves /mcp behind GitHub sign-in. The provider has already checked the
 * token; this also checks that it was granted to the login allowed now, so
 * changing ALLOWED_GITHUB_LOGIN cuts off tokens issued to the previous one.
 */
const GitHubMcpHandler = {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext & { props?: unknown }): Promise<Response> {
    const login = (ctx.props as { login?: unknown } | undefined)?.login;
    const allowed = parseAllowedLogin(env.ALLOWED_GITHUB_LOGIN);
    if (typeof login !== "string" || !allowed || login.toLowerCase() !== allowed.toLowerCase()) {
      return new Response("Forbidden", { status: 403 });
    }
    return McpApiHandler.fetch(request, env);
  },
};

const provider = new OAuthProvider({
  apiRoute: "/mcp",
  apiHandler: GitHubMcpHandler as any,
  defaultHandler: GitHubHandler as any,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/register",
});

export default {
  fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    if (usesAccess(env)) return AccessHandler.fetch(request, env);
    // Fail closed: until every GitHub sign-in setting is usable, only the setup
    // page at `/` answers. /mcp, token, registration and sign-in requests all get
    // a 500, so no grant can be issued, refreshed or used.
    if (missingGitHubSettings(env).length > 0) return GitHubHandler.fetch(request, env as any);
    return provider.fetch(request, env as any, ctx);
  },

  /**
   * Runs hourly. The nag itself only acts in the configured local hour, so the
   * reminder holds its wall-clock time through daylight saving changes. The
   * auto-budget service runs every hour it is switched on.
   */
  async scheduled(_event: ScheduledController, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil((async () => {
      const outcome = await runNag(env);
      console.log("nag:", JSON.stringify(outcome));

      if (outcome.ran && !usesAccess(env)) {
        // Piggyback the OAuth housekeeping on a run that already did work.
        const purged = await provider.purgeExpiredData(env as any);
        console.log("oauth purge:", JSON.stringify(purged));
      }
    })()
      // A failed reminder is logged, like the auto-budget run below, instead of
      // left as an unhandled rejection; the message names a bad setting, never its value.
      .catch((error) => console.error("nag failed:", getErrorMessage(error))));

    ctx.waitUntil(runAutobudget(env)
      // The outcome carries counts and the run's own error text, never amounts or payees.
      .then((outcome) => console.log("autobudget:", JSON.stringify(outcome)))
      .catch((error) => console.error("autobudget failed:", getErrorMessage(error))));
  },
};

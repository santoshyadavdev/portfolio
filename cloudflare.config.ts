import { defineConfig } from "cf/config";

// Cloudflare Worker configuration (replaces wrangler.toml).
// Build with `pnpm build`, deploy with `pnpm deploy` (`cf deploy --prebuilt`).
//
// Runtime secrets (set in the dashboard or with the cf CLI):
// GITHUB_TOKEN, YOUTUBE_API_KEY, TWITTER_BEARER_TOKEN,
// AUTOSEND_API_KEY, AUTOSEND_FROM_EMAIL, CONTACT_EMAIL, TURNSTILE_SECRET_KEY
export default defineConfig({
  worker: {
    name: "portfolio",
    compatibilityDate: "2026-09-01",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
    },
    assets: {
      notFoundHandling: "404-page",
    },
  },
});

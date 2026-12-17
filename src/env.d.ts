/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

// Server secrets are typed through astro:env (see astro.config.mjs).
// Only public, build-time values remain on import.meta.env.
interface ImportMetaEnv {
  readonly PUBLIC_UMAMI_WEBSITE_ID?: string;
  readonly PUBLIC_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Turnstile {
  reset: (widgetId?: string) => void;
  render: (container: string | HTMLElement, options: object) => string;
  getResponse: (widgetId?: string) => string | undefined;
  remove: (widgetId: string) => void;
}

interface Window {
  turnstile?: Turnstile;
  applyTheme?: (mode: string) => void;
}

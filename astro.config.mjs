import { defineConfig, envField, sessionDrivers } from "astro/config";
import icon from "astro-icon";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";
import mdx from "@astrojs/mdx";
import alpinejs from "@astrojs/alpinejs";
import rehypeExternalLinks from "rehype-external-links";
import { remarkReadingTime } from "./remark-plugins/remark-reading-time.mjs";
import cloudflare from "@astrojs/cloudflare";
import expressiveCode from "astro-expressive-code";
import { unified } from "@astrojs/markdown-remark";

export default defineConfig({
  // The site does not use Astro sessions. Without a driver, the Cloudflare
  // adapter adds a SESSION KV binding with no namespace id, which breaks
  // preview uploads (`cf deploy`).
  session: {
    driver: sessionDrivers.null(),
  },
  adapter: cloudflare({
    prerenderEnvironment: "node",
    routes: {
      strategy: "auto",
    },
  }),
  vite: {
    plugins: [
      tailwindcss(),
      {
        name: "node-native-modules",
        enforce: "pre",
        // Only stub native modules in the Worker bundle. OG images are
        // prerendered in Node ("prerender" environment), which needs the real
        // @resvg/resvg-js; stubbing it there produced empty PNGs.
        applyToEnvironment(environment) {
          return environment.name !== "prerender";
        },
        resolveId(id) {
          if (id === "@resvg/resvg-js" || id.startsWith("@resvg/resvg-js-")) {
            return "\0resvg-stub";
          }
        },
        load(id) {
          if (id === "\0resvg-stub") {
            // Provide a no-op stub for the Cloudflare Workers bundle.
            // OG images are pre-rendered at build time in the Node.js context,
            // so the actual @resvg/resvg-js is not needed in the server bundle.
            return `
              class Resvg {
                constructor() {}
                render() { return { asPng: () => new Uint8Array() }; }
              }
              export { Resvg };
              export const renderAsync = async () => {};
              export const render = () => {};
            `;
          }
          if (id.endsWith(".node")) {
            return "module.exports = {};";
          }
        },
      },
    ],
    ssr: {
      external: ["svgo", "@resvg/resvg-js"],
    },
    build: {
      rollupOptions: {
        external: [/\.node$/],
      },
    },
  },
  // Secrets are read at request time from the Worker's environment
  // (wrangler secret put / dashboard), so the build no longer needs them.
  env: {
    schema: {
      YOUTUBE_API_KEY: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      GITHUB_TOKEN: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      TWITTER_BEARER_TOKEN: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      AUTOSEND_API_KEY: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      AUTOSEND_FROM_EMAIL: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      CONTACT_EMAIL: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      TURNSTILE_SECRET_KEY: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
    },
  },
  site: "https://santoshyadav.dev",
  base: "/",
  integrations: [
    sitemap({
      filter: (page) => {
        const externalCanonicalSlugs = [
          "2023-06-24-how-github-is-improving-developer-experience",
          "2023-06-25-angular-11---towards-the-type-safety",
          "2023-06-25-why-and-how-we-migrated-to-nx-from-angular-cli",
          "2023-07-02-angular-10---towards-the-better-future-for-angular",
          "angular-the-framework-of-past-present-and-future",
        ];
        if (
          externalCanonicalSlugs.some((slug) => page.includes(`/blog/${slug}`))
        ) {
          return false;
        }
        if (page.includes("/tag/") || page.includes("/category/")) {
          return false;
        }
        return true;
      },
    }),
    expressiveCode({
      themes: ["github-light", "github-dark"],
      styleOverrides: {
        codeFontFamily: "inherit",
      },
    }),
    mdx({ gfm: true }),
    alpinejs(),
    icon(),
  ],
  markdown: {
    processor: unified({
      remarkPlugins: [remarkReadingTime],
      rehypePlugins: [
        [
          rehypeExternalLinks,
          { target: "_blank", rel: ["noopener", "noreferrer"] },
        ],
      ],
    }),
  },
});

import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";

const withMDX = createMDX();

const nextConfig: NextConfig = {
  serverExternalPackages: ["@takumi-rs/core", "@takumi-rs/wasm"],
  reactStrictMode: true,
  allowedDevOrigins: ["192.168.1.6"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "github.com",
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "raw.githubusercontent.com",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/motivation",
        destination: "/#motivation",
        permanent: false,
      },
      {
        source: "/sponsor",
        destination: "/#sponsors",
        permanent: false,
      },
      // The docs tree was regrouped: middleware moved under routing guides,
      // frameworks/scaffolding/host pass-through moved under /docs/ecosystem,
      // and deployment/testing moved to their own group.
      {
        source: "/docs/guides/hosting/built-in-middleware",
        destination: "/docs/guides/routing/built-in-middleware",
        permanent: true,
      },
      {
        source: "/docs/reference/scaffolding",
        destination: "/docs/ecosystem/scaffolding",
        permanent: true,
      },
      {
        source: "/docs/guides/hosting/host-passthrough-migration",
        destination: "/docs/ecosystem/host-passthrough-migration",
        permanent: true,
      },
      {
        source: "/docs/guides/hosting/deployment",
        destination: "/docs/guides/deployment-and-testing/deployment",
        permanent: true,
      },
      {
        source: "/docs/guides/hosting/testing",
        destination: "/docs/guides/deployment-and-testing/testing",
        permanent: true,
      },
      // Deploy & Test moved again, into the How-To Guides group.
      {
        source: "/docs/deployment-and-testing/:slug",
        destination: "/docs/guides/deployment-and-testing/:slug",
        permanent: true,
      },
      {
        source: "/docs/frameworks/:slug",
        destination: "/docs/ecosystem/frameworks/:slug",
        permanent: true,
      },
      // "How It Works" was split into Architecture and Request Lifecycle.
      {
        source: "/docs/how-it-works/architecture-and-lifecycle",
        destination: "/docs/how-it-works/architecture",
        permanent: true,
      },
      // Reference pages are now named after their package.
      {
        source: "/docs/reference/cli-and-config",
        destination: "/docs/reference/config",
        permanent: true,
      },
      {
        source: "/docs/reference/plugins-and-bundlers",
        destination: "/docs/reference/plugin",
        permanent: true,
      },
      // The How-To Guides were regrouped by pipeline stage.
      {
        source: "/docs/guides/routing/context-and-services",
        destination: "/docs/guides/getting-started/application",
        permanent: true,
      },
      {
        source: "/docs/guides/routing/cascading-layouts",
        destination: "/docs/guides/pipeline/layouts",
        permanent: true,
      },
      {
        source: "/docs/guides/routing/reusable-middleware",
        destination: "/docs/guides/pipeline/middlewares",
        permanent: true,
      },
      {
        source: "/docs/guides/routing/built-in-middleware",
        destination: "/docs/guides/pipeline/built-in-middlewares",
        permanent: true,
      },
      {
        source: "/docs/guides/routing/onion-response-transforms",
        destination: "/docs/guides/responses/onion-transforms",
        permanent: true,
      },
      {
        source: "/docs/guides/routing/extracting-helpers",
        destination: "/docs/guides/data-flow/helper-extraction",
        permanent: true,
      },
      {
        source: "/docs/guides/data/input-validation",
        destination: "/docs/guides/pipeline/validation",
        permanent: true,
      },
      {
        source: "/docs/guides/data/reply-and-streaming",
        destination: "/docs/guides/responses/response",
        permanent: true,
      },
      {
        source: "/docs/guides/data/response-contracts",
        destination: "/docs/guides/responses/response",
        permanent: true,
      },
      {
        source: "/docs/guides/data/error-handling",
        destination: "/docs/guides/responses/error-handling",
        permanent: true,
      },
      {
        source: "/docs/guides/data/typed-client",
        destination: "/docs/guides/client/typed-client",
        permanent: true,
      },
      // File Conventions is a pure lookup spec, so it moved from How It Works
      // (explanation) into Reference where Diátaxis puts it.
      {
        source: "/docs/how-it-works/file-conventions",
        destination: "/docs/reference/file-conventions",
        permanent: true,
      },
      // The old pre-regroup URL, kept so external links survive.
      {
        source: "/docs/routing/file-conventions",
        destination: "/docs/reference/file-conventions",
        permanent: true,
      },
    ];
  },
};

export default withMDX(nextConfig);

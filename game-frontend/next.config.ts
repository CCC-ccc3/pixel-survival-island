import type { NextConfig } from "next";

/**
 * 两种构建模式：
 * - 默认（本地开发 / Node 服务端部署）：保留 App Router 的服务端能力与 API 代理。
 * - STATIC_EXPORT=1（GitHub Pages 在线试玩）：导出纯静态站点。
 *   静态站点没有 Node 进程，Route Handler 不可用，工作流会先删掉 `src/app/api`；
 *   前端会因 `/api/*` 返回 HTML 而自动降级到浏览器本地存档（见 `src/lib/api.ts`）。
 *   部署在仓库子路径下时，用 NEXT_PUBLIC_BASE_PATH 注入前缀（见 `src/lib/asset.ts`）。
 */
const isStaticExport = process.env.STATIC_EXPORT === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH;

const nextConfig: NextConfig = {
  ...(isStaticExport
    ? {
        output: "export" as const,
        images: { unoptimized: true },
        trailingSlash: true,
        ...(basePath ? { basePath, assetPrefix: basePath } : {}),
      }
    : {
        cacheComponents: true,
        partialPrefetching: true,
      }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

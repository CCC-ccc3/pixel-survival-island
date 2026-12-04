/**
 * 静态资源路径前缀。
 *
 * 本地开发 / Node 服务端部署时 basePath 为空，路径保持 `/images/...` 原样。
 * 部署到 GitHub Pages 这类子路径站点时（`/pixel-survival-island/`），
 * 构建期注入 NEXT_PUBLIC_BASE_PATH，`public/` 下的资源才能被正确解析。
 *
 * 注意：`next/image` 在 `output: export` 下不会自动补 basePath，所以
 * 代码里引用 public 资源的路径统一走这个函数。
 */

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export function asset(path: string): string {
  if (!path.startsWith('/') || BASE_PATH === '') return path;
  return `${BASE_PATH.replace(/\/$/, '')}${path}`;
}

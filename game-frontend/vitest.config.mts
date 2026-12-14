import path from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * 单测跑在 node 环境（引擎是纯函数，不需要 DOM）。
 * 这里补上 `@/` 别名，让测试能像源码一样引用模块。
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});

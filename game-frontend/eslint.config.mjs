import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      /**
       * React 19 的 react-hooks 规则把「在 effect 里同步 setState」判为 error。
       * 本项目有几处这样做是必须的，不是疏忽：
       *   - 游戏页 / 结局页 / 主菜单：挂载后从 localStorage 读存档再灌进 state
       *     （服务端没有 localStorage，不能塞进 useState 的惰性初始化，否则 hydration 不一致）
       *   - 分镜组件：系统开启「减少动态效果」时一次性展开全部格
       *   - 剧情弹窗：换页时把打字机进度归零
       * 这些写入都发生在挂载或依赖变化时，不会形成渲染循环。降为 warn 保留提示，
       * 但不让 `npm run lint` 因为这条规则整体失败。
       */
      "react-hooks/set-state-in-effect": "warn",
      /** 编译器对 useMemo 的保守判断，不影响正确性 */
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;

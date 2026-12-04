# game-frontend

像素生存岛前端：Next.js 16（App Router）+ React 19 + TypeScript + Tailwind CSS v4。

完整说明（玩法、后端启动、目录结构、图片替换）见仓库根目录的 [`../README.md`](../README.md)。

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # 引擎单测
npm run build   # 构建 + 类型检查
```

后端未启动时前端自动进入**本地演示模式**（localStorage 存用户与存档），可以完整玩一局。

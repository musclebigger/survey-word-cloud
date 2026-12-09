# Word Rise 前端

技术栈：Vite + React + TypeScript，多页面应用。题目、统计等所有内容都来自后端，前端不预置任何题目。

| 页面 | 入口 | 地址 |
|---|---|---|
| 投屏 | `index.html` → `src/pages/projector` | `/?event=<活动ID>&effect=<效果ID>`，加 `&host=1` 显示全屏按钮 |
| 管理端 | `admin.html` → `src/pages/admin` | `/admin` |
| 参与者 | `guest.html` → `src/pages/guest` | `/join/<活动ID>` |

## 开发

需要 Node 20.19 或更高版本，推荐 Node 22。

```sh
cd frontend
npm install
npm run dev        # http://127.0.0.1:5173，/api 代理到 SURVEY_BACKEND（默认 http://127.0.0.1:8080）
npm run build      # 先做类型检查，再输出到 dist/
npm run preview    # 预览构建产物（端口 4173）
```

开发服务器和预览服务器都支持 `/admin`、`/join/<id>` 这类地址，与生产环境的 Caddy 规则一致。可用 `FRONTEND_HOST`、`FRONTEND_PORT` 修改监听地址和端口。

## 目录

```
src/
├── lib/            API 客户端、类型、useBoards（SSE 加刷新合并）
├── components/     Stage（投屏外壳）、Field（效果宿主）、Brand
├── effects/        投屏效果，每个效果一个目录
│   ├── types.ts    FieldEffect / EffectDefinition 接口
│   ├── registry.ts 效果注册表
│   └── blocks/     默认效果：透视方块
├── pages/          三个页面
└── styles/         全局样式和页面样式
```

## 新增一种投屏效果

1. 新建 `src/effects/<名称>/index.ts`，导出一个 `EffectDefinition`：

   ```ts
   export const myEffect: EffectDefinition = {
     id: 'my-effect',
     name: 'My effect',
     mount(container) {
       // 在 container 里自由使用 DOM、Canvas 或 WebGL
       return {
         render(snapshot) { /* snapshot.keywords 已按票数降序排列 */ },
         destroy() { /* 停止动画，释放资源 */ },
       };
     },
   };
   ```
2. 在 `src/effects/registry.ts` 的 `effects` 数组里加入它。
3. 管理端的 “Effect” 下拉框会自动列出新效果，投屏地址也会带上 `&effect=my-effect`。

效果只负责字段区域内的渲染。题目、票数、词表、状态栏由 `Stage` 统一渲染。发布新一轮题目时，`Field` 会销毁旧效果实例并重新挂载。效果的样式写在自己目录下，并用效果的根类名限定作用范围。

# Word Rise 前端

技术栈：Vite + React + TypeScript，多页面应用。所有内容都来自后端（接口文档见 [backend/README.md](../backend/README.md)），前端不预置任何题目或效果信息。

| 页面 | 入口 | 地址 |
|---|---|---|
| 管理端 | `admin.html` → `src/pages/admin` | `/admin` 活动列表、`/admin/events/:id` 活动下的展示、`/admin/events/:id/boards/new` 新建展示、`/admin/boards/:id` 展示详情 |
| 参与者 | `guest.html` → `src/pages/guest` | `/join/:board`，也就是二维码里的地址 |
| 投屏 | `screen.html` → `src/pages/screen` | `/screen/:board`，需要和管理端在同一浏览器登录 |

访问 `/` 会跳转到 `/admin`。所有页面地址都在 `src/lib/urls.ts` 里生成。服务端的路由规则写在 `vite.config.ts`（开发环境）和 `.github/deploy/Caddyfile`（生产环境），两处要保持一致。

## 开发

需要 Node 20.19 或更高版本，推荐 Node 22。

```sh
cd frontend
npm install
npm run dev        # http://127.0.0.1:5173，/api 代理到 SURVEY_BACKEND（默认 http://127.0.0.1:8080）
npm run build      # 先做类型检查，再输出到 dist/
npm run preview    # 预览构建产物（端口 4173）
```

## 目录

```
src/
├── lib/              API 类型与客户端、urls、useLive（SSE 推送加合并刷新）
├── components/       Stage（投屏外壳）、Field（效果宿主）、Brand
├── effects/          投屏效果的渲染器，每个效果一个目录
│   ├── types.ts      EffectRenderer / FieldEffect / EffectSnapshot 接口
│   ├── registry.ts   效果 id 与渲染器的对应表
│   ├── blocks/       3D 透视方块，用于开放题
│   └── bars/         选项柱状图，用于单选、多选、判断题
├── pages/
│   ├── admin/        路由、会话（登录、效果目录）、各页面、components/
│   ├── guest/        参与者页面，按题型渲染输入
│   └── screen/       投屏页
└── styles/
```

## 效果的职责划分

- **后端**负责效果目录（`backend/src/domain/effect.rs`）：id、名称、说明、支持的题型、最多题数。管理端通过 `GET /api/host/effects` 读取目录，用来渲染效果卡片、限制可选题型和可添加的题数。
- **前端**只负责渲染器（`src/effects/<id>/`）：给定一道题的统计结果（`{submission_count, items:[{key, label, count, share}]}`），在容器里画出来。

### 新增一种效果

1. 在后端 `CATALOG` 中加一个条目，写明 id、名称、支持的题型和最多题数。
2. 在前端新建 `src/effects/<id>/index.ts`：

   ```ts
   export const myEffect: EffectRenderer = {
     id: 'my-effect',            // 与后端目录中的 id 一致
     mount(container) {          // 在容器里自由使用 DOM、Canvas 或 WebGL
       return {
         render(snapshot) { /* snapshot.items 已按票数降序排列 */ },
         destroy() { /* 停止动画，释放资源 */ },
       };
     },
   };
   ```
3. 在 `src/effects/registry.ts` 中注册它。

管理员新建展示时会看到新的效果卡片，并且只能为它添加该效果支持的题型。如果后端目录里有某个效果，但前端还没有对应的渲染器，这张卡片会显示为不可用，投屏页也会给出提示。

效果只负责投屏区域内部的渲染。题目、作答人数、答案列表和状态栏由 `Stage` 统一绘制。题目被替换后，`Field` 会重新挂载效果。效果的样式放在自己的目录里，并用效果的根类名（例如 `.fx-bars`）限定作用范围。

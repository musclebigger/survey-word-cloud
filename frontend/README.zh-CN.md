# Word Rise 前端

[English](README.md) | 简体中文

技术栈：Vite + React + TypeScript，多页面应用。题目和统计都来自后端（接口文档见 [backend/README.md](../backend/README.md)），前端不预置任何题目。效果属于展示层，由前端提供。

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
│   ├── types.ts      EffectDefinition / FieldEffect / EffectSnapshot 接口
│   ├── registry.ts   全部可选效果
│   ├── blocks/       3D 透视方块
│   ├── bars/         排名柱状图
│   ├── bubbles/      气泡池（Canvas，自带简易物理模拟）
│   ├── constellation/ 星座（Canvas，最小生成树连线）
│   └── letterpress/  活字印刷（重复的票会加深墨迹）
├── pages/
│   ├── admin/        路由、会话（登录）、各页面、components/
│   ├── guest/        参与者页面，按题型渲染输入
│   └── screen/       投屏页
└── styles/
```

## 效果

效果决定一道题在投屏上怎么展示。管理员给每道题单独选效果，**效果和题型之间没有任何绑定**：所有题型的统计结果都是同一种结构 `{submission_count, items:[{key, label, count, share}]}`，任何效果都能接收。

效果是自包含的展示插件，名称、说明、渲染器都放在 `src/effects/<id>/` 里。后端只存每道题的 `effect_id`，不知道效果长什么样。管理端的效果卡片会用当前这道题的题型和选项，实时运行真实的渲染器作为预览。

效果需要能适配任意数据：条目数可能是 2 个（判断题），也可能有几十个（开放题）；选择题还会带上 0 票的选项。

### 新增一种效果

1. 新建 `src/effects/<id>/index.ts`：

   ```ts
   export const myEffect: EffectDefinition = {
     id: 'my-effect',            // 存在题目上；只能用小写字母、数字、- 和 _
     name: 'My effect',
     description: '一句话说明',
     mount(container, { still }) { // 在容器里自由使用 DOM、Canvas 或 WebGL；still 为 true 时不播放空闲动画（缩略图）
       return {
         render(snapshot) { /* snapshot.items 已按票数降序排列 */ },
         destroy() { /* 停止动画，释放资源 */ },
       };
     },
   };
   ```
2. 在 `src/effects/registry.ts` 中注册它。后端不需要任何改动。

管理端编辑题目和效果时，改动只保存在草稿里，点 Publish 才会发布为新版本。新版本发布前，参与者和投屏看到的都是旧版本。

如果某道题存的效果 id 在当前前端里已经不存在，投屏页会显示"该效果不可用"，管理端可以给这道题换一个效果。效果只负责投屏区域内部的渲染，题目、作答人数、答案列表和状态栏由 `Stage` 统一绘制。效果的样式放在自己的目录里，并用效果的根类名限定作用范围。

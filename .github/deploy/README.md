# 部署（GitHub Actions CI/CD）

工作流文件是 `.github/workflows/ci-cd.yml`，各步骤的触发条件：

| 触发 | 执行内容 |
|---|---|
| PR / 任意 push | `cargo fmt --check`、`cargo test`、前端 JS 语法检查、compose 校验 |
| push 到 `main` | 先执行上述检查，再构建两个镜像，推送到 GHCR，然后 SSH 到服务器拉取镜像并重启，最后做健康检查 |
| 手动 `workflow_dispatch` | 与 push 到 `main` 相同 |

部署用两个镜像：

| 镜像 | 内容 |
|---|---|
| `ghcr.io/<owner>/word-rise-api` | Rust 后端，SQLite 数据库位于卷 `word-rise_survey_data` 的 `/data/survey.db` |
| `ghcr.io/<owner>/word-rise-web` | Caddy，负责前端静态页、自动 HTTPS，并把 `/api/*` 反向代理到 api |

服务器上只需要 Docker 和 compose 插件。每次部署时，CI 会把 `compose.yaml` 和 `.env` 写入 `DEPLOY_DIR`（默认 `/opt/word-rise`），镜像标签使用 commit SHA。

## 仓库配置

在 Settings → Secrets and variables → Actions 中配置。也可以在 Settings → Environments 中创建 `production` 环境，然后把配置放在该环境里。

**Secrets**

| 名称 | 说明 |
|---|---|
| `SSH_HOST` | 服务器 IP 或域名 |
| `SSH_USER` | 登录用户，例如 `root` |
| `SSH_KEY` | SSH 私钥，推荐使用。也可以改用 `SSH_PASSWORD` |
| `SSH_PORT` | 可选，默认 22 |
| `SURVEY_HOST_PASSWORD` | 管理端密码，至少 12 个字符 |

**Variables**（均可选）

| 名称 | 默认值 | 说明 |
|---|---|---|
| `SURVEY_DOMAIN` | `:80` | 填写域名后启用自动 HTTPS。`:80` 表示只用 HTTP |
| `SURVEY_PUBLIC_URL` | `https://<SURVEY_DOMAIN>` | 只用 HTTP 时必须设置，例如 `http://43.159.58.58` |
| `HTTP_PORT` / `HTTPS_PORT` | `80` / `443` | 端口被其他服务占用时修改 |
| `DEPLOY_DIR` | `/opt/word-rise` | 服务器上的部署目录 |

## 使用

- 管理端：`/admin`。在这里建活动、建展示（选择效果卡片并添加题目）、开始或停止收集、查看统计。
- 每个展示有自己的二维码和参与者地址 `/join/<展示ID>`，以及投屏地址 `/screen/<展示ID>`。投屏页要在登录过管理端的同一浏览器里打开。
- 访问 `/` 会跳转到 `/admin`。

## 本地运行

```sh
cp .github/deploy/.env.example .github/deploy/.env   # 编辑这个文件
docker compose -f .github/deploy/compose.yaml --env-file .github/deploy/.env up -d --build
```

## 运维（在服务器 `DEPLOY_DIR` 目录下执行）

```sh
docker compose logs -f
docker compose down          # 停止服务，数据卷保留。不要加 -v，否则会删除数据库
```

回滚：在 Actions 中对旧的 commit 重新运行工作流。或者在服务器上把 `.env` 里的 `TAG` 改成旧的 SHA，然后执行 `docker compose up -d --no-build`。

备份数据库时使用 SQLite 在线备份：

```sh
docker run --rm -v word-rise_survey_data:/data -v "$PWD":/backup alpine \
  sh -c 'apk add -q sqlite && sqlite3 /data/survey.db ".backup /backup/survey-$(date +%F).db"'
```

## 注意

- 展示详情页的“清空答案”只删除当前版本的答卷，删除后无法恢复。发布新版本不会删除任何答卷。
- 中国大陆服务器使用 80 或 443 端口对外提供网站服务，需要完成 ICP 备案。

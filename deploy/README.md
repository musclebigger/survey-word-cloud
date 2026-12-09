# 部署

部署用两个镜像：

| 镜像 | 内容 |
|---|---|
| `word-rise-api` | Rust 后端，SQLite 存放在卷 `survey_data` 的 `/data/survey.db` |
| `word-rise-web` | Caddy，负责前端静态页、自动 HTTPS，并把 `/api/*` 反向代理到 api |

前端和 API 在同一个域名下，主持人 Cookie 和 SSE 依赖这一点。服务器只需对外开放 web 容器的 80 和 443 端口，api 容器不暴露端口。

## 一、准备配置

```sh
cp deploy/.env.example deploy/.env
# 编辑 deploy/.env
```

- **有域名（推荐）**：设置 `SURVEY_DOMAIN=survey.example.com`。域名的 A 记录指向服务器，并开放 80 和 443 端口。Caddy 会自动申请证书。
- **只有 IP**：设置 `SURVEY_DOMAIN=:80` 和 `SURVEY_PUBLIC_URL=http://<服务器IP>`。这种方式只有 HTTP，适合内网或临时使用。

`SURVEY_HOST_PASSWORD` 至少 12 个字符。

## 二、部署

### 方式 A：在服务器上构建

服务器需要能访问 Docker Hub，并安装 Docker 和 compose 插件。把仓库上传到服务器，然后执行：

```sh
docker compose -f deploy/compose.yaml up -d --build
```

### 方式 B：本机构建，离线上传

适合服务器拉不到镜像的情况。

```sh
# 本机（Git Bash / Linux / macOS）。ARM 服务器改用 linux/arm64
sh deploy/pack.sh linux/amd64
# 得到 deploy/word-rise-latest.tar，把它和 deploy/compose.yaml、deploy/.env 一起上传到服务器同一目录

# 服务器
docker load -i word-rise-latest.tar
docker compose -f compose.yaml up -d --no-build
```

## 三、使用

- 管理端：`https://<域名>/admin`
- 投屏：在管理端点击 “Open projector screen”。投屏需要在同一浏览器中打开，因为它沿用主持人的登录状态。
- 参与者：扫描管理端显示的二维码，地址为 `/join/<活动ID>`。

## 运维

```sh
docker compose -f deploy/compose.yaml logs -f          # 查看日志
docker compose -f deploy/compose.yaml up -d --build    # 更新代码后重新部署，数据卷保留
docker compose -f deploy/compose.yaml down             # 停止服务，数据卷保留。不要加 -v，否则会删除数据库
```

备份数据库时使用 SQLite 在线备份，不要在运行中直接复制 db 文件：

```sh
docker run --rm -v word-rise_survey_data:/data -v "$PWD":/backup alpine \
  sh -c 'apk add -q sqlite && sqlite3 /data/survey.db ".backup /backup/survey-$(date +%F).db"'
```

## 注意

- 中国大陆服务器使用 80 或 443 端口对外提供网站服务，需要完成 ICP 备案。如果暂时没有备案，可以在 `.env` 中改用其他端口（`HTTP_PORT`、`HTTPS_PORT`）。但自动 HTTPS 需要能从公网访问 80 端口，或者 443 端口。
- 管理端的“清空投票”会删除该活动的所有答卷，包括以前各轮的答卷，删除后无法恢复。清空前请先导出 CSV。
- api 镜像由 `backend/deploy/Dockerfile` 构建，`compose.yaml` 会自动引用它。

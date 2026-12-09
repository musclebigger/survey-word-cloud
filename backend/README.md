# 词云后端

需要 Rust stable。Windows 上需安装 MSVC C++ 构建工具。PowerShell 中从本目录启动：

```powershell
$env:SURVEY_HOST_PASSWORD = '<替换为至少 12 个字符的密码>'
cargo run --locked
```

本工作区已在 Windows 编译过。已有构建产物时，设置密码后可直接在本目录运行 `./target/debug/survey-word-cloud.exe`。

默认监听 `127.0.0.1:8080`，SQLite 文件为 `survey.db`。可通过 `SURVEY_BIND`、`SURVEY_DATABASE` 和 `SURVEY_PUBLIC_URL` 配置。公开网址使用 HTTPS 时，服务会设安全 Cookie。同域部署主持人和访客前端可直接复用这些 Cookie。

| 方法 | 路径 | 请求与用途 |
|---|---|---|
| GET | `/healthz` | 存活检查 |
| POST | `/api/host/login` | `{"password":"…"}`，返回主持人 Cookie |
| POST | `/api/host/events` | `{"name":"…"}`，返回活动 ID 和访客网址 |
| POST | `/api/host/events/{event}/questions` | `{"prompt":"…"}`，发布题目并关闭之前的题目 |
| POST | `/api/host/events/{event}/questions/{question}/close` | 停止该题收集 |
| GET | `/api/host/events/{event}/results` | 最新题的统计，可用 `?question_id=…` 查看历史题 |
| GET | `/api/host/events/{event}/updates` | SSE `ready` 和 `changed` 事件，收到后读取统计 |
| POST | `/api/events/{event}/join` | 返回访客 Cookie 和当前题 |
| GET | `/api/events/{event}/question` | 获取当前开放题目 |
| POST | `/api/events/{event}/submissions` | `{"question_id":"…","keywords":["沟通","效率"]}` |

新答卷返回 201，相同关键词重试返回 200，已截止或同一会话重提不同内容返回 409。每个会话每题限一次。访客网址 `/join/{event}` 是预留给后续前端的入口。

```powershell
cargo fmt --all -- --check
cargo test --locked
# 服务启动后，在另一个保留同一密码变量的 PowerShell 中运行
k6 run load/submit-burst.js
```

前后端一起部署请看仓库根目录的 [.github/deploy/README.md](../.github/deploy/README.md)。使用 SQLite 在线备份功能备份持久卷内的数据库，并将备份保存到卷外。

## 双题活动

- 主持人 POST `/api/host/events/{event}/question-set`，请求 `{"prompts":["First question?","Second question?"]}`，原子发布两题。
- 参与者加入后 GET `/api/events/{event}/questions` 获取本组两题和本会话的已提交状态。提交接口仍使用具体题目 ID。
- 主持人 GET `/api/host/events/{event}/boards` 获取同一数据库快照中的两项统计。活动级 SSE 用于通知刷新。
- 主持人 POST `/api/host/events/{event}/question-set/close` 同时关闭收集，仍可查询成绩。
- 主持人 POST `/api/host/events/{event}/submissions/clear` 删除该活动所有轮次的答卷，返回 `{"removed":n}`。题目和开放状态不变，访客可重新作答。

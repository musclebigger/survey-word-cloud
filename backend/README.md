# Word Rise 后端

技术栈：Rust、axum、SQLite（sqlx）。需要 Rust stable，Windows 上还需安装 MSVC C++ 构建工具。

```powershell
$env:SURVEY_HOST_PASSWORD = '<至少 12 个字符的密码>'
cargo run --locked
```

默认监听 `127.0.0.1:8080`，SQLite 文件为 `survey.db`。可通过 `SURVEY_BIND`、`SURVEY_DATABASE`、`SURVEY_PUBLIC_URL` 配置。`SURVEY_PUBLIC_URL` 以 `https://` 开头时，Cookie 会加上 `Secure` 标记。

```powershell
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test --locked
```

部署方法见 [.github/deploy/README.md](../.github/deploy/README.md)。

## 分层

每一层只依赖它下面的层。

| 模块 | 职责 |
|---|---|
| `http` | axum 传输层：路由、提取器（`HostSession`、`Guest`）、状态码、Cookie、SSE |
| `service` | 用例层：校验、事务、变更通知。`App` 是唯一入口 |
| `store` | SQL 持久化，负责数据库行和领域类型之间的转换。函数接收连接参数，由 service 控制事务 |
| `domain` | 实体和业务规则，不做任何 IO：题型、题数上限、答案校验、结果排序 |

错误类型 `error::Error` 只表示错误的类别，与传输协议无关。由 `http::error` 映射成 HTTP 状态码。

## 概念

- **活动（Event）**：容器，下面可以有多个展示。
- **展示（Board）**：一组有序的题目，最多 4 道。每个展示有自己的参与者入口和二维码（`/join/{board}`）、投屏页（`/screen/{board}`），以及状态（`draft` → `open` ⇄ `closed`）。
- **题型**：`open_text`（开放题）、`single_choice`（单选，2 到 10 个选项）、`multiple_choice`（多选）、`true_false`（判断题，自动生成 True 和 False 两个选项）。
- **效果（Effect）**：每道题各自选一个效果，用来决定这道题在投屏上怎么展示，和题型没有任何绑定。效果由前端提供（`frontend/src/effects/`）。后端只把 `effect_id` 当作不透明的标识存下来，只校验格式（小写字母、数字、`-`、`_`，最长 64 个字符），不解读它的含义。所有题型的统计结果都是同一种结构，所以任何效果都能展示任何题型。
- **题目锁定**：展示有答卷后，题目内容（题型、题干、选项）不能再替换，会返回 409 `board_has_answers`，需要先清空答卷。标题和每道题的效果随时可以改，因为它们只影响展示，不改变已经问过的内容。

## 接口

主持人接口需要先登录，登录后会设置 Cookie `host`，路径为 `/api/host`。

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/host/login` | `{password}` → 204 |
| GET | `/api/host/events` | `[{id, name, created_at, board_count}]` |
| POST | `/api/host/events` | `{name}` → 201 Event |
| GET | `/api/host/events/{event}` | Event，附带 `boards: [{…board, question_count, answer_count}]` |
| DELETE | `/api/host/events/{event}` | 删除活动，连同其下所有展示、题目和答卷 → 204 |
| GET | `/api/host/events/{event}/updates` | SSE：该活动下任一展示发生变化时推送 |
| POST | `/api/host/events/{event}/boards` | `{title, questions:[{prompt, type, options?, effect_id}]}` → 201 BoardDetail（状态为 `draft`） |
| GET | `/api/host/boards/{board}` | BoardDetail：`{…board, answer_count, questions:[{id, position, prompt, type, options:[{id, label}], effect_id}]}` |
| PATCH | `/api/host/boards/{board}` | `{title}` |
| PATCH | `/api/host/boards/{board}/questions/{question}` | `{effect_id}`，切换这道题的效果，有答卷时也可以 |
| PUT | `/api/host/boards/{board}/questions` | `{questions:[…]}`，有答卷时返回 409 |
| POST | `/api/host/boards/{board}/open`、`/close` | 开始或停止收集 |
| POST | `/api/host/boards/{board}/answers/clear` | → `{removed}` |
| DELETE | `/api/host/boards/{board}` | → 204 |
| GET | `/api/host/boards/{board}/results` | `[{question_id, submission_count, items:[{key, label, count, share}]}]` |
| GET | `/api/host/boards/{board}/updates` | SSE：先推送 `ready`，之后每次变化推送 `changed`（150ms 内的多次变化合并为一次） |

参与者接口。参与者 Cookie 名为 `guest`，路径为 `/api/boards`，同一浏览器在所有展示中共用一个匿名 id。

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/boards/{board}/join` | 发放匿名 Cookie，返回 GuestBoard |
| GET | `/api/boards/{board}` | `{id, title, status, questions:[{…question, submitted}]}` |
| POST | `/api/boards/{board}/submissions` | 开放题：`{question_id, text}`；选择题：`{question_id, option_ids:[…]}`。新答案返回 201，重复提交相同答案返回 200 |

统计结果 `items` 按票数降序排列：
- **选择题**：列出所有选项，包括 0 票的选项，票数相同时按选项顺序排列。
- **开放题**：按规范化后的文本分组，规范化规则是去掉首尾空白、合并连续空白、转成小写。标签取第一次出现时的原始写法。
- **多选题**：每个选项的占比按"选了该项的人数 ÷ 答题人数"计算，所以各项占比之和可能超过 1。

错误统一返回 `{error: "<code>"}`，状态码对应关系如下：

| 状态码 | 含义 |
|---|---|
| 422 | 校验失败 |
| 404 | 资源不存在 |
| 409 | 与当前状态冲突，例如 `board_not_open`、`already_submitted`、`board_has_answers` |
| 401 | 未登录或未加入 |
| 503 | 数据库繁忙 |

## 迁移

- `0003_boards.sql`：把旧的题组数据无损迁移到新结构。每个旧题组（或单独发布的题目）变成一个展示，题目 id 和答卷保持不变。
- `0004_question_effects.sql`：效果从展示下放到每道题，原来展示上的效果会复制给它的每道题。

这两个迁移的逻辑都由 `tests/migration.rs` 覆盖。

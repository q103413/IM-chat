# HTTP 与 WebSocket 接口

[返回项目首页](../README.md) · [部署与维护](DEPLOY.md) · [浏览器联调示例](../tests/features.mjs)

所有路径都相对于同一个站点。每个 POST 请求必须带 `X-Lumen: 1`，默认使用 JSON，文件上传使用 multipart。登录后由浏览器携带 HttpOnly 的 `lumen` Cookie，服务端会话有效期 7 天。普通 JSON 请求体最多 32 KiB。错误通常返回 `{"error":"原因"}`，常用状态码包括 400 参数错误、401 需登录、403 无权限、409 状态冲突、429 限流和 503 依赖不可用。

## 登录与读取

| 请求 | 输入与响应 |
| --- | --- |
| `GET /health` | 无需登录。返回 `ok`、`node`、`connections`。数据库或 Redis 访问失败返回 503 |
| `POST /api/auth` | `op` 取 `register`、`login`、`demo`、`logout`。注册和登录使用 `handle`、`password`。注册另传 `name`、`avatar`，体验登录可传 `id`。登录成功返回 `id` 并设置 Cookie |
| `GET /api/state?init=1` | 未登录时返回 `login:true` 和体验模式开关 `demo`。登录后返回 `me`、`users`、`rooms`、`online`，其中在线 ID 为字符串。普通 `/api/state` 未登录返回 401 |
| `GET /api/messages` | `room` 限定会话，`q` 搜索正文，`mode=stars` 查本人的收藏，`mode=files` 查附件。只返回本人所在会话的消息，每页最多 60 条。可用 `before`、`after` 或 `id` 指定位置 |
| `GET /api/file/{id}` | 仅会话成员可获取仍然有效的附件，ID 为消息 ID。图片默认内联，添加 `?download=1` 强制下载 |

账号可用 3–24 位字母、数字或下划线，密码为 8–72 字节，昵称 1–16 字，头像编号 0–8。正式账号与体验账号的目录分离。共享体验身份不适合私人聊天或视频。

### 消息分页与定位

默认从最新消息开始，按消息 ID 降序返回。全局搜索、收藏和附件可省略 `room` 或传 `room=0`。翻页时保留原来的搜索词和筛选条件，使用上一页最后一条消息的 ID。下面三个位置参数均为正整数，每次只能传一个，重复或冲突时返回 400。

| 参数 | 结果 |
| --- | --- |
| `before=120` | ID 小于 120 的最近一页，按 ID 降序排列 |
| `after=120` | ID 大于 120 的最近一页，按 ID 升序排列 |
| `room=12&id=120` | 必须指定会话。返回只含该消息的数组，消息不存在或不可见时返回空数组 |

定位原消息时，客户端并行读取 `before=目标ID+1` 和 `after=目标ID` 两页，将前一页反转后拼接。浏览历史不提交已读位置。

## 发送、编辑和会话操作

`POST /api/send` 使用 `room` 和唯一的 `client` 字符串，可用 `reply` 引用同一个会话内未撤回的消息。文字正文最多 4,000 字。以下请求分别发送文字和特效。

```json
{"room":12,"client":"sample-request-1","body":"周六早上九点见。"}
```

```json
{"room":12,"client":"sample-request-2","effect":"fireworks"}
```

- 上传文件时将相同字段放入 multipart 表单，文件字段为 `file`，单文件上限 10 MiB。支持 JPEG、PNG、WebP、GIF 作为图片展示。
- 特效允许 `fireworks`、`hearts`、`stars`。后端生成中文正文，类型为 `effect`，每账号每 10 秒最多 6 次。客户端只对当前可见会话的新消息自动播放，历史记录可手动重播。
- 首次成功返回完整消息，重试要复用原请求的 `client`。同一发送者的重复标识只返回 `id` 和 `duplicate:true`。消息写入成功后才推送 `new` 事件，所有发送合计每账号每秒限 45 次。

`POST /api/action` 使用以下 `op`。创建会话返回 `room`，其余操作成功通常返回 `ok:true`。

| op | 其他字段 | 说明 |
| --- | --- | --- |
| `direct` | `users:[对方ID]` | 创建或复用双人会话 |
| `group` | `users`、`text` | 成员 ID 数组及群名，含创建者最多 100 人 |
| `profile` | `text`、`avatar` | 修改正式账号昵称和头像 |
| `pin`、`mute` | `room`、`value` | 布尔值，控制本人的置顶和免打扰 |
| `notice` | `room`、`text` | 仅群主可更新，最多 500 字 |
| `seen` | `room`、`id` | 更新已读位置 |
| `star`、`react` | `room`、`id`、`value` | 添加或取消收藏、表情回应，回应需传 `emoji` |
| `edit`、`remove` | `room`、`id` | 发送者编辑文字或撤回，编辑需传 `text` |

## WebSocket

登录后从同源打开 `/ws`，HTTPS 页面使用 WSS。首条 `ready` 事件包含 `uid`、`node`、`link`。其中 `link` 绑定当前连接，通话控制需要原值，重连后重新获取。不要写入日志、URL 或共享给其他浏览器。

- 客户端可发送 `{"type":"typing","room":12}`。服务端校验会话成员并限制发送频率。
- `new` 带 `room` 和 `message`。收到 `seen` 更新读游标。`update` 带 `room`、`id`、`uid` 和 `op`，可按消息 ID 读取最新状态并同步引用。`rooms` 和 `directory` 通知客户端刷新会话与联系人。重连或收到 `resync` 后刷新会话和当前消息。
- 每条连接有 128 帧发送队列。队列满时服务端断开慢连接。客户端应重连并用历史接口恢复。在线事件使用 Redis Pub/Sub，不提供离线事件重放。

## 视频通话

`GET /api/calls?room=12` 返回本人最近最多 20 条记录，可省略会话筛选。字段为 `id`、`room`、`caller`、`callee`、`status`、`started`、`connected`、`ended`。时间为数据库时间，尚未发生的时间为 null。

每一步通过 `POST /api/call` 提交当前连接的 `link` 和 `op`。除邀请外都要提供通话 `id`。对端通过 WebSocket 收到 `type=call`、`op` 和 `id`。

1. 主叫发送 `invite` 和私聊 `room`，成功返回通话 `id`。从群里发起时先为所选成员创建或复用私聊。对方不在线或任一方忙线返回 409。
2. 被叫收到邀请后可通过 `hangup` 拒接，或授权媒体后发送 `accept`。首次接听的窗口获得通话，其他窗口收到 `taken`。
3. 主叫发送 `offer`，被叫发送 `answer`，均附带包含视频轨道的 `sdp` 字符串。客户端先收集本地 ICE 候选再发送完整描述。协商事件定向投递给双方选定的连接。
4. 双方建立 WebRTC 连接后各发送 `connected`，此后约每 9 秒发送 `heartbeat`。任一方发送 `hangup` 可结束。浏览器负责停止媒体轨道并关闭连接。
5. 响铃约 40 秒未接听变为 `missed`。接听后任一方超过约 35 秒未续期变为 `lost`，后台每 2 秒清理。其他终态包括 `declined`、`cancelled`、`ended`。通话结束时清空临时连接标识。数据库不保存 SDP 或音视频流。

## AI 助手

`GET /api/assistant` 返回 `enabled`、`model` 和最近 30 轮 `history`，按新到旧排列。开关只代表已配置模型地址。正式账号按用户隔离，体验账号按登录会话隔离。清空当前范围的记录使用 `POST /api/assistant` 并提交 `{"op":"clear"}`。

| 生成操作 | 输入 | 上下文 |
| --- | --- | --- |
| `ask` | `text` 为 1–600 字的问题 | 最近两轮助手问答的节选 |
| `summary` | `room` | 总结本人所在会话的最近文字 |
| `reply` | `room` | 根据聊天拟一条回复，客户端自行决定是否采用 |

总结和拟回复最多读取 24 条文字，单条取前 160 字，合计截取约 1,200 字。附件、特效和已撤回消息不会作为聊天摘录传入。每个账号每分钟最多发起 14 次生成，单个应用进程只有一个推理位置。模型调用上限 115 秒，单轮最多生成 384 个 token。

生成请求使用 `POST /api/assistant`，成功响应为 UTF-8 的 `application/x-ndjson`。按换行拆分 JSON，跨网络分块时保留未完成行。示例流如下。

```jsonl
{"text":"周六"}
{"text":"九点见！"}
{"done":true}
```

流开始前的失败按 HTTP 状态处理。流中错误返回 `{"error":"原因"}`。收到 `done` 才表示本轮已完成并写入助手历史。可取消请求以停止生成。模型不会调用聊天发送接口。

## 监控指标

已登录用户可访问 `GET /api/metrics`。返回聚合指标和服务采样，无聊天正文、成员名单或凭据。

| 字段 | 统计口径 |
| --- | --- |
| `now`、`samples[].at` | Unix 秒，应用按 Redis 时间同步偏差 |
| `online`、`calls`、`day` | 近 55 秒心跳去重账号、进行中的视频通话、过去 24 小时消息行数。消息总量缓存 6 秒 |
| `node`、`links` | 应用节点名称与当前 WebSocket 连接数 |
| `sent`、`push`、`ai`、`effects` | 每个采样周期内的新增消息、成功写入 WebSocket 的事件帧、完成的 AI 回答和特效消息 |
| `cpu`、`memory` | 应用宿主机的 CPU、内存使用率，单位为百分比，负值表示缺少采样 |
| `db`、`cache`、`model` | PostgreSQL 探测和 Redis 时间查询耗时，单位为毫秒。模型字段为配置名称、空串或 `offline` |

应用每 2 秒采样，Redis 保留约 5 分钟。大屏每 2 秒刷新，超过 7 秒未上报的节点标为超时，超出采样窗口后不再展示。曲线按每 2 秒的计数折算为每秒速率。推送包含聊天和状态事件，实际送达与延迟以[独立压测客户端](../tests/load.mjs)收到的数据为准。

# 微光 · Lumen IM

中文即时通讯 Web 应用。React 负责桌面和移动端交互，Go 处理会话、消息和 WebSocket 长连接。PostgreSQL 保存消息与附件，Redis 维护会话、在线状态和跨节点推送。

![微光群聊、会话列表与共享文件](docs/desktop.png)

[查看手机界面](docs/mobile.png) · [三节点部署](#三节点部署) · [测试与容量](#测试与容量)

## 开始聊天

首次访问默认显示星夜山湖。点击侧栏太阳或月亮切换昼夜，聊天顶部的星光按钮控制极光、流星、消息入场和发送粒子。浏览器会记住选择，系统开启减少动态效果时会暂停动效。

首次启用体验模式时，点击左上角的「体验账号」，可以切换身份、注册或登录。体验身份由所有访问者共享，适合演示。发送私人内容请注册独立账号。注册用户只会看到正式用户目录，体验用户在单独的目录中。

- 点击加号选择联系人。选一位发起私聊，选多位并填写群名即可建群。群主可以编辑群公告。
- 在聊天框里按 Enter 发送，Shift + Enter 换行。支持图片预览、粘贴或拖入文件、表情、@ 文本、输入提示和本机草稿。单个附件上限 10 MiB。
- 悬停消息或点更多按钮，可以引用、回应、收藏或复制。发送者可以编辑文字和撤回消息。
- 会话支持未读筛选、已读回执、置顶和免打扰。Ctrl + K 搜索会话与消息，右上角搜索当前聊天。历史记录向前分页，每页 60 条。
- 支持浅色、深色、移动端单栏和桌面群详情。字体、图标、头像与示例图片由本地服务提供。

## 单机运行

需要 Node.js 22.12 或更新版、Go 1.24 或更新版、独立的 PostgreSQL 16 数据库和 Redis 7 实例。准备一个有建表权限的数据库用户。运行时无需 Node.js，前端在构建时嵌入 Go 可执行文件。

以下为 Bash 示例。请先用实际的本地连接信息配置环境变量。

```bash
npm ci
npm run build
go test ./...
go build -o build/lumen .

export LISTEN=127.0.0.1:9080
export NODE=local
export DATABASE_URL='postgres://USER:PASSWORD@127.0.0.1:5432/lumen?sslmode=disable'
export REDIS_ADDR=127.0.0.1:6379
export REDIS_PASSWORD='YOUR_LOCAL_REDIS_PASSWORD'
export DEMO=1
./build/lumen
```

打开 [本机网页](http://127.0.0.1:9080)，访问 [健康检查](http://127.0.0.1:9080/health) 可查看节点、依赖状态和连接数。首次启动自动建表。仅当用户表为空且 `DEMO=1` 时写入示例账号和聊天，关闭体验登录请设置 `DEMO=0` 并重启所有节点。

开发前端可另开终端执行 `npm run dev`，Vite 在 5187 端口代理 API 和 WebSocket。可用 `URL_BASE` 指定后端。前端修改后需重新运行 `npm run build` 和 `go build` 才会更新嵌入资源。

## 三节点部署

| 节点 | 服务 | 默认端口 |
| --- | --- | --- |
| 1 | Nginx 入口、Go 应用 A | 9080、9081 |
| 2 | Go 应用 B、Redis | 9081、6379 |
| 3 | PostgreSQL 16 | 5432 |

客户端通过 Nginx 的最少连接策略访问两个应用实例。发消息走 HTTP，服务端校验成员资格，按会话顺序写入 PostgreSQL。发送者和客户端消息 ID 组成唯一键，重复提交返回原消息 ID。事务提交后，Redis Pub/Sub 把事件送到应用节点，每个节点只向本机对应成员的连接推送。发送队列有上限，慢连接断开后可以重连并从数据库重新加载。在线事件采用尽力投递，历史记录以数据库为准。

`ops/` 是适用于同一个私有 /24 子网中三台专用 Ubuntu 24.04 amd64 主机的部署模板。先准备好 SSH 及主机密钥校验，并配置可执行部署的 ops 用户。样例使用非交互式 sudo。主机 1 预装 Nginx，主机 3 预装 PostgreSQL 16，主机 2 使用 Ubuntu 签名软件包独立运行 Redis。请先确认端口、服务名和数据目录未被占用。脚本会替换默认 Nginx 站点的启用链接，修改 Nginx 连接上限，配置 PostgreSQL 监听地址及访问规则并重启服务。

```bash
cp ops/lab.example.py ops/lab.py
export LUMEN_HOSTS='10.20.0.11,10.20.0.12,10.20.0.13'
npm ci
npm run build
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -o build/lumen .
python3 ops/deploy.py db redis edge app
```

后续仅更新应用可执行 `python3 ops/deploy.py app`。此操作同时重启两台应用，现有连接会重连。使用 systemd 查看 `lumen`、`lumen-redis`、`nginx`、`postgresql@16-main` 的运行情况。密码由首台服务器生成并保存在受限的 `/etc/lumen.keys`。独立备份数据库、Redis 数据和凭据，不要提交本机配置。

## 测试与容量

在隔离测试库上运行以下命令。测试脚本会注册带随机前缀的独立账号并写入测试消息。请勿对线上或他人环境运行。测试使用已启用体验模式的全新数据库，浏览器测试需安装 Chrome。

```bash
export URL_BASE=http://127.0.0.1:9080
npm test
npm run test:ui
node tests/layout.mjs
SOCKETS=5000 ROUNDS=80 PACE_MS=350 npm run load
```

指定 `NODE_A`、`NODE_B` 为两个内部 HTTP 地址可强制执行跨节点测试。测试覆盖账号隔离、私聊、群聊、重复发送、已读、离线恢复、无权限访问、附件、撤回、搜索、登录注销和浏览器交互。

实测环境为同一台宿主机上的三台 VMware 虚拟机，每台 2 vCPU、4 GiB 内存。压测客户端运行在宿主机，经过 Nginx。40 个账号组成 20 个双人会话，每个账号复用会话建立 125 条连接。每轮每个会话发送一条文字消息，包含发送者的所有连接均接收推送。

| 最终部署版单轮测试 | 观测结果 |
| --- | ---: |
| WebSocket 成功连接 | 5,000 / 5,000 |
| 两节点分布 | 2,500 + 2,500 |
| 发送阶段耗时 | 40.833 秒 |
| 成功写入消息 | 1,600 / 1,600 |
| 收到的去重推送 | 400,000 / 400,000 |
| 每秒送达推送 | 9,796 |
| 请求发起至收到推送的 P50 / P95 / P99 | 95 / 167 / 199 毫秒 |

该测试使用多连接模拟，消息写入量和推送次数分别统计。未覆盖 5,000 个独立用户同时登录、长时间运行、大文件流量或节点故障，不能用它推算生产容量上限。

## 使用边界

默认部署使用内网 HTTP，适合本地实验。正式上线前应启用 HTTPS/WSS 和 `SECURE_COOKIE=1`，禁用共享体验账号，限制应用与数据库端口，按实际负载规划备份、监控和故障切换。入口、Redis 和 PostgreSQL 各为单实例。消息和附件保存在数据库内，未实现端到端加密。大规模附件和海量历史检索需要单独做存储及索引规划。

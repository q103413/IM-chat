# 部署与维护

[返回项目首页](../README.md) · [接口说明](API.md)

单机开发可按 [README 的本机步骤](../README.md#单机运行)准备 PostgreSQL 和 Redis。本页说明三台 Ubuntu 24.04 amd64 主机上的实验部署，以及 Windows 宿主机访问视频的方式。

## 网络与进程

| 位置 | 服务 | 访问范围 |
| --- | --- | --- |
| 浏览器所在电脑 | 可选回环代理 `127.0.0.1:9080` | 本机浏览器 |
| 一号机 | Nginx 9080、Go 9081、可选推理服务 18081 | 网关面向实验子网，应用面向网关，推理仅监听回环 |
| 二号机 | Go 9081、Redis 6379 | 应用面向网关，Redis 供两个应用节点使用 |
| 三号机 | PostgreSQL 16 端口 5432 | 为两台应用主机配置数据库用户的 hostssl 规则 |

浏览器从同一入口访问页面、HTTP API 和 WebSocket。Nginx 在两个 Go 节点之间按最少连接分配普通请求。助手固定转发到一号机，避免二号机直连一号机上的模型端口。视频流直接在两个浏览器间传输，网关只负责通话控制和信令。

## 首次部署

1. 在同一私有 /24 子网准备三台专用虚拟机，确认 IP、端口、数据目录和 systemd 服务名可用。需要一号机有 Nginx，三号机有 PostgreSQL 16 主集群。二号机脚本下载并解包 Ubuntu 软件包，使用独立的 `lumen-redis` 服务、数据目录和配置文件。
2. 管理电脑需安装 Node.js 22.12+、Go 1.24+、Python 3、OpenSSH 和 SCP。部署示例使用 `ops` 用户，要求验证过的 SSH 主机密钥、非交互式登录和可执行 `sudo -n`。将 [lab.example.py](../ops/lab.example.py) 复制成被 Git 忽略的 `ops/lab.py`，已有本地配置的环境请保留原文件。
3. 先备份配置。模板会调整 Nginx 连接上限、移除指向默认站点的启用链接，写入 PostgreSQL 监听及访问规则，重启数据库并安装应用服务。不要直接套用到承担其他业务的主机。
4. 在仓库根目录执行以下 Bash 命令。示例地址请换成实际主机，顺序为一号、二号、三号机。

```bash
export LUMEN_HOSTS='10.20.0.11,10.20.0.12,10.20.0.13'
npm ci
npm run build
go test ./...
go vet ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -o build/lumen .
python3 ops/deploy.py db redis edge app
curl -fsS http://10.20.0.11:9080/health
```

Windows PowerShell 可用下面的方式交叉编译。先完成前端构建，编译前确保 `build/site` 存在。

```powershell
$env:LUMEN_HOSTS = '10.20.0.11,10.20.0.12,10.20.0.13'
npm.cmd ci
npm.cmd run build
go test ./...
go vet ./...
go build -o build/lumen-local.exe ./ops/loopback
$env:GOOS = 'linux'
$env:GOARCH = 'amd64'
$env:CGO_ENABLED = '0'
go build -trimpath -o build/lumen .
Remove-Item Env:GOOS, Env:GOARCH, Env:CGO_ENABLED
python ops/deploy.py db redis edge app
```

密码首次在一号机生成并保存到 `/etc/lumen.keys`。应用读取各自的 `/etc/lumen.env`，部署脚本的 `app` 阶段会重新生成该文件。请将长期定制项写入受保护的 systemd 覆盖配置或本地部署配置，避免提交数据库连接串、模型密钥和个人 SSH 信息。

## 运行配置

| 环境变量 | 作用 |
| --- | --- |
| `LISTEN`、`NODE` | HTTP 监听地址和节点名。每个节点需要不同的名称，大屏按名称归并数据 |
| `DATABASE_URL` | PostgreSQL 连接串，用户需要建表、索引和读写权限 |
| `REDIS_ADDR`、`REDIS_PASSWORD` | 两个应用实例共享一个 Redis 服务。不同实验环境使用独立实例，隔离 `lm:` 键和发布订阅通道 |
| `DEMO` | 模板设为 `1`。只在用户表为空时填充示例数据。关闭体验入口需将两台应用都设为 `0` |
| `SECURE_COOKIE` | HTTPS 环境设为 `1`，本机 HTTP 实验环境使用默认值 |
| `LUMEN_AI_URL` | 兼容模型服务的 API 根地址，包含 `/v1`。留空关闭该节点推理 |
| `LUMEN_MODEL` | 默认 `qwen2.5-1.5b-instruct`，按实际服务的模型标识设置 |
| `LUMEN_AI_KEY` | 模型服务需要认证时，由后端作为 Bearer 凭据发送 |

## 本地 AI 助手

部署模板在一号机使用 `http://127.0.0.1:18081/v1`。模型权重和推理服务独立管理。已有 llama.cpp 和兼容的 GGUF 权重时，可以按如下方式在一号机启动单路推理，并在另一终端验证。将模型路径替换为实际文件。如果已有服务在该端口运行，只需验证接口。

```bash
llama-server -m /opt/models/qwen2.5-1.5b-instruct.gguf \
  --alias qwen2.5-1.5b-instruct --host 127.0.0.1 --port 18081 -c 4096
curl -fsS http://127.0.0.1:18081/v1/models
```

后端检查 `GET /models`，并向 `POST /chat/completions` 请求 SSE 流。模型应返回 `choices[0].delta.content` 和结束标志 `[DONE]`。Nginx 的助手路径关闭缓冲并使用 125 秒读超时。单节点同一时刻只执行一次推理，忙时返回 429。模型服务不可用时，普通聊天与视频仍可独立运行。

前端只访问自己的 Go 后端。提问会带上最近两轮助手历史，只有点击总结或拟回复才会新读取会话文字。请只配置可信服务，并为助手记录安排清理和备份策略。更换为外部模型服务会将对应输入发往该服务。

## 视频通话入口

单机直接打开 [本机网页](http://127.0.0.1:9080)。应用在虚拟机内且网关是 HTTP 时，可在**浏览器所在电脑**运行同仓库的回环代理。示例网关地址请替换为一号机的实际 IP。

```bash
go run ./ops/loopback http://10.20.0.11:9080
```

Windows 也可直接运行已编译的代理。

```powershell
.\build\lumen-local.exe http://10.20.0.11:9080
```

代理只监听 `127.0.0.1:9080`。若此端口已有本机单机版占用，请直接使用单机版或停止冲突的实例。打开 [本机入口](http://127.0.0.1:9080) 后重新登录，回环地址和虚拟机 IP 分开保存登录状态与本机草稿。使用 Vite 调试时，将 `URL_BASE` 直接指向网关或单机应用，避免将开发服务器的 Host 转发给只接受回环域名的代理。

接听测试请使用两个不同账号，在两个浏览器配置文件或设备上保持在线。双方需要可用的摄像头和麦克风。当前 WebRTC 使用本地 ICE 候选，适用于设备可直连的网络。手机访问电脑的内网 IP 时请部署受信任的 HTTPS/WSS 入口。代理只解决本机网页的媒体权限，无法解决网络隔离、跨 NAT 或防火墙阻断，也不会加密到 HTTP 网关的链路。

## 更新、检查与恢复

- 更新前备份数据库、Redis 数据、`/etc/lumen.keys`、各主机配置和已验证的二进制文件。先重新构建前端与 Linux 程序，旧版首次升级要执行 `python3 ops/deploy.py app edge`。仅更新应用可执行 `python3 ops/deploy.py app`。两个应用会同时重启，安排在没有进行中通话的时间。
- 启动时应用自动执行 [schema.sql](../schema.sql)。本版新增 `video_calls`、`assistant_turns` 和查询索引，保留已有账号、会话和附件。不要重新初始化数据库。回退时先恢复原二进制和网关配置，再验证健康检查和聊天。新增表可保留。
- 三号机检查 `systemctl status postgresql@16-main`。二号机检查 `systemctl status lumen-redis lumen`。一号机检查 `systemctl status nginx lumen` 和模型服务。手动启动时先启动数据库与 Redis，再启动应用和入口。查看应用日志可用 `journalctl -u lumen -n 80 --no-pager`。
- 分别访问两台应用的 `/health` 和网关的 `/health`，再登录打开大屏确认两台节点都在采样。健康检查仅包含数据库和 Redis，模型状态需要单独验证。CPU 和内存来自应用宿主机的 Linux `/proc`，其他平台可能显示无数据。
- 若 AI 显示未配置，检查是否绕过了网关，或未部署最新 [Nginx 配置](../ops/lumen.conf)。若收不到来电，确认 WebSocket 完成握手、对方在线且使用不同账号。断线时服务器会在心跳到期后释放通话。
- 上线前请部署 HTTPS/WSS、设置安全 Cookie、关闭共享登录、收紧数据库和应用端口访问，并根据需要对监控入口与 API 增加管理权限。当前实验环境允许所有已登录用户查看聚合指标。

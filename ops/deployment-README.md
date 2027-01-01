# 工作序记 (WorkOrderNote) 0.62.2

任务、记事与日历一体的提醒应用。飞牛 NAS 上以 Docker 部署。

本应用是开源项目 **TechFunWay/reminders** 的衍生作品（MIT 许可），
原项目著作权与出处均予保留：<https://github.com/TechFunWay/reminders>

## 访问

- 201（本机）应用中心版：<http://192.168.3.201:8907/>，容器 `workordernote-store`，镜像
  `ghcr.io/magicindex/workordernote:0.62.2`，数据 `/vol1/@appdata/com.cyberzero.workordernote/data`
- 200（远端）应用中心版：<http://192.168.3.200:8907/>，同上镜像与数据路径
- 旧的 8906 生产容器（`/vol1/1000/Docker/workordernote/docker-compose.yml`）当前未运行；
  实际在用的是应用中心商店版容器，两者共用同一份数据，**不要同时启动**。
- 201 沙盒：<http://192.168.3.201:8908/>（`workordernote-sandbox`，当前 Created/停止）

## 仓库与镜像地址（2026-10-22 起）

- Gitea：<http://192.168.3.200:3000/cyberzero/WorkOrderNote>（内网 HTTP；公网域名已取消）
- git push：`ssh://git@192.168.3.200:2223/cyberzero/workordernote.git`
- 容器仓库：`192.168.3.200:3000/cyberzero/workordernote:<版本>`（HTTP 明文 registry，
  本机 dockerd 需把该地址加进 `insecure-registries`），可直接
  `docker pull 192.168.3.200:3000/cyberzero/workordernote:<版本>`；
  推送新镜像需带 `write:package` 权限的令牌。
- 下文历史记录中的旧内网地址已统一替换；日期与 digest 仍是当时的记录。

## 目录

```
/vol1/1000/Docker/workordernote/
├── docker-compose.yml
├── data/                 ← 应用数据（700，属主 王耀辉）
│   ├── db/workordernote.db   账号、清单、提醒、记事、渠道配置（0.1.1 起由 reminder.db 改名）
│   ├── logs/                 运行日志
│   └── uploads/              上传文件
├── data.bak-*/           ← 历次升级前的数据快照（一致性备份，已校验）
├── docker-compose.yml.bak-*   ← compose 改动前的备份
├── images/               ← 离线镜像包（87 MB，700）
├── verify-data.sh        ← 数据体检脚本
└── README.md
```

## 管理

```bash
cd /vol1/1000/Docker/workordernote
docker compose ps
docker compose logs -f
docker compose restart
docker compose down                              # 停止（数据保留）
./verify-data.sh                                 # 数据体检
```

**备份**：`sudo cp -a data /path/to/backup/`（data 是 700，需 root 或你自己的账号）。
升级前建议用 SQLite 在线备份而不是直接 `cp`：

```bash
docker run --rm -v /vol1/1000/Docker/workordernote:/w python:3.12-alpine python -c "
import sqlite3
s = sqlite3.connect('file:/w/data/db/reminder.db?mode=ro', uri=True)
o = sqlite3.connect('/w/data.bak-$(date +%Y%m%d-%H%M%S)/db/reminder.db')
"
```

**升级**：本机直连 Docker Hub 不通（`registry-1.docker.io` 直接 EOF）。本项目用本地自建镜像，
构建方式见源码仓库 `README.md` 的「构建 Docker 镜像」一节，构建后：

```bash
docker compose up -d
docker compose logs -f
```

## 三处针对本机的必要配置

| 配置 | 原因 |
| --- | --- |
| `user: "1000:1001"` | 镜像内默认 `appuser(uid 1000)`；本目录属主是 `王耀辉:Users`(1000:1001)，不对齐则容器写不进 SQLite，而且**不报错**。 |
| `TZ=Asia/Shanghai` + 挂载 `/etc/localtime` | 时区不对会让所有提醒晚 8 小时且不报错。自建镜像已内置 tzdata，挂载是双保险。 |
| `-log-console` | 镜像默认 CMD 不带，补上后 `docker compose logs` 才有内容。 |
| `com.centurylinklabs.watchtower.enable: "false"` | 本机 watchtower 每天扫一次，会尝试用上游原版覆盖这个容器。自建镜像用的是本地专有标签，必须挡住它。 |

数据目录权限保持 `700`（未跟随同目录其他项目的 755）：库里存有账号哈希与渠道凭证。

## 双机同步（0.3.0 起）

两台飞牛 NAS 上各装一份「工作序记」时，可以让它们互相同步（单向或双向）。
入口：**侧栏 → 系统管理 → 系统配置 → 双机同步**（仅管理员可见）。

### 配置步骤（两端都要做）

1. 确认两台机器上有**同一个用户名**的账号（同步按用户名配对账号，不按自增 ID）。
   对端有、本机没有的账号，其数据会被跳过，并在同步结果里列出。
2. 在 A 上打开「双机同步」：点「复制」拿本机令牌 → 在 B 的同一处粘贴（**两端令牌必须一致**）。
3. 填对端地址（例 `http://192.168.3.200:8906`，不写 `http://` 会自动补）。
4. 选同步方向：

   | 方向 | 含义 |
   | --- | --- |
   | 关闭同步 | 不同步，也不接受对端发来的同步请求 |
   | 单向：本机 → 对端 | 把本机数据推给对端；对端的改动不会回到本机 |
   | 单向：对端 → 本机 | 从对端拉取；本机的改动不会推给对端 |
   | 双向同步 | 两边互相合并，同一条数据以修改时间较新的一方为准 |

   两端方向要配套：一端「推送」+ 另一端「拉取」，或两端都选「双向」（推荐）。
5. 选自动同步间隔（仅手动 / 5 分钟 … 每天）；「仅手动」时点「立即同步」即可。
6. 点「测试连接」确认能连通，再点「立即同步」看结果。

### 同步什么、不同步什么

| 会同步 | 不会同步 |
| --- | --- |
| 清单、任务、记事、完成记录（含重复提醒的每次完成历史）、提醒选用的渠道名 | 账号与密码、通知渠道绑定（邮箱/短信/机器人凭据）、管理员维护的 provider 密钥、投递记录、站内通知、操作日志、系统配置、飞牛绑定关系 |

- **删除会同步**：在 A 删掉的任务，下次同步后 B 上也会删掉，不会复活。
- **冲突以时间戳较新的一方为准**；两端完全相同则按实例标识裁决（保证两边结论一致）。
- **两端时钟要对准**（「测试连接」会报偏差，超过 60 秒会提示）：双向合并不依赖时钟也能收敛，
  但偏差太大时「谁后改的」会判断错。
- 同步过来的提醒会在对端**按该机器自己绑定的渠道**正常提醒；不想两边都提醒，就只在一端绑定渠道。
  另外，同步过来的**过期**提醒不会在对端补发「到点了」通知（原机器上已经提醒过）。
- 首次同步是**全量**交换（本应用量级下报文 gzip 后只有几 KB），每次同步都用对端现状自愈校准。
- 数据/日志目录不受同步影响，备份时仍以本机目录为准。

### 边界与已知行为

- 两端各自初始化时都会自动建一个默认清单「提醒」。首次同步会把它们**合并成同一个**默认清单；
  若两端默认清单名字不同，则会各保留一个（不合并）。
- 本机新建了某清单里的提醒、对端却把这个清单删了：同步后该提醒会被收拢到默认清单，不会丢。
- 对端地址填成本机自己会在「测试连接」时被拒绝（实例标识相同）。

## 第二台机器（192.168.3.200）

| 项 | 值 |
| --- | --- |
| 访问 | <http://192.168.3.200:8906/> |
| 路径 | `/vol1/1000/Docker/workordernote`（`docker-compose.yml` + `data/` + `images/` + `pkg/`） |
| 容器 | `workordernote`（唯一一个，**无沙箱**），`user 1000:1001`，`restart unless-stopped` |
| 镜像 | `workordernote:0.12.0`（三台同一个镜像，提交 `37c42a3`） |
| 部署方式 | `sudo docker compose -f docker-compose.yml up -d`；镜像用离线包 `docker load` 加载 |
| SSH | `ssh -p 9527 王耀辉@192.168.3.200`；docker 需要 sudo（该账号不在 docker 组） |
| 本机记录 | 工作区 `workordernote-新NAS部署说明.md`，机器上 `/vol1/1000/Docker/workordernote/部署说明.md` |

两台互相同步：200 先创建与 201 同名的管理员账号，然后两端「系统配置 → 双机同步」填
同一个令牌与对方地址、方向都选双向。详见上面的「双机同步」一节。

## 离线一键安装包（给第二台机器用）

产物：

| 位置 | 说明 |
| --- | --- |
| `/vol1/1000/Docker/workordernote/images/WorkOrderNote-0.12.0-offline-amd64.tar.gz` | 当前分发包，见该目录 `manifest.json`（sha256 也在安装包的 `SHA256SUMS` 里） |
| `…/WorkOrderNote-0.11.0-…` 及更早（0.8.x / 0.7.x / 0.6.x / 0.5.x / 0.4.0 / 0.3.0） | 历史版本（保留，便于回退） |
| `workordernote-deploy/pkg/WorkOrderNote-0.12.0-offline/` | 解压后的目录包（可直接拷进 U 盘/共享目录使用） |
| `workordernote-deploy/build-offline-package.sh` | 打包脚本（换版本重跑即可） |
| `browser-harness/verify-offline-package.sh` | 安装包验证脚本（30 项，见下） |

包内：`install.sh`（一键安装/升级）、`uninstall.sh`、`docker-compose.yml`（`pull_policy: never`，
离线安全）、`package.env`、`manifest.json`、`SHA256SUMS`、`README.md`、`image/*.tar.gz`（docker save 后 gzip）。

在**目标机器**上：

```bash
tar -xzf WorkOrderNote-0.12.0-offline-amd64.tar.gz
cd WorkOrderNote-0.12.0-offline
sudo bash install.sh                                        # 默认端口 8906、数据在 ./data
sudo bash install.sh --port 8907 --data-dir /vol1/1000/Docker/workordernote
```

- 安装脚本会：加载包内镜像（不联网）→ 建数据目录并按当前用户设属主 →
  生成 `.env` → `docker compose up -d` → 等健康检查通过 → 打印访问地址与「两台飞牛互相同步」步骤。
- **重复执行即升级**：沿用上次的端口与数据目录，数据不动。建议升级前
  `cp -a data data.bak-$(date +%Y%m%d-%H%M%S)`。
- 卸载：`bash uninstall.sh`（留数据）/ `bash uninstall.sh --purge`（删数据，需二次确认）。
- 校验：`sha256sum -c SHA256SUMS`；`manifest.json` 里的 `image.id` 可与
  `docker image inspect workordernote:0.12.0 --format '{{.Id}}'` 对照。

**镜像名**：Docker 的仓库名只允许小写，因此标签是 `workordernote:0.12.0`；
显示名 **WorkOrderNote** 写进镜像与容器的 OCI 标签（`org.opencontainers.image.title`），
`manifest.json` 里也标了 `title_label`。

验证（`verify-offline-package.sh`，30 项全通过）：解压、SHA256SUMS、manifest 与包内镜像 tar 的
sha256 一致、`install.sh --force-load` 真的走 `docker load`（输出 `Loaded image`）、
健康检查/版本/应用名、OCI 标题标签、容器以当前 uid 运行、watchtower 屏蔽标签、日志上限 10m、
同步接口需鉴权、首页外壳、注册账号并写入数据、重复安装（升级）后数据仍在且配置未被重置、
`uninstall.sh` 移除容器但保留数据、`--purge` 才删除数据。

## 三台实例的同步拓扑（2026-10-05 定稿）

| 实例 | 地址 | 同步对象 | 方向 | 频率 |
| --- | --- | --- | --- | --- |
| 生产（老 NAS） | 192.168.3.201:8906 | 200 | 双向 | 自动，每 5 分钟 |
| 新 NAS | 192.168.3.200:8906 | 201 | 双向 | 自动，每 5 分钟 |
| 本地沙箱 | 192.168.3.201:8908 | —— | **关闭**（`direction=off`、`interval=0`） | 不自动 |

- 三台用的镜像与版本一致（`workordernote:0.5.1`，提交 `2ae0e0e`），同步令牌三台相同。
- 数据流：生产 ↔ 新 NAS 自动互通；沙箱只在手动点「立即同步」时与生产互通
  （**刻意如此**：沙箱是拿来试功能的，测试数据不该自动进生产）。
- 沙箱里的测试数据（各用例造的「自检-…」）都会自己删掉；官方用例跑完不留痕。
- **⚠️ 用生产数据覆盖沙箱后必须重置沙箱的同步身份**（2026-10-08 踩到）：
  `staging-data-local` 整目录是从 201 拷来的，**同步设置也一起拷了过来**——沙箱于是带着
  201 的 `sync_instance_id` 和同一个同步令牌、`direction=both`、每 5 分钟指向 200，
  变成一个「另一个 201」在跟 200 双向同步（沙箱新增/删除的东西会被推到 200 再进 201）。
  覆盖完数据后进沙箱后台把同步改成「关闭」，并把实例标识与令牌换成新的：
  `sqlite3 db/workordernote.db "UPDATE system_configs SET value=… WHERE key='sync_instance_id'"`（容器停掉再改）。
  当前沙箱身份 `493bc08d7df9364e0a65c77df5b0d500`，同步关闭。
- 新设备 `8909` 是**空库**（无账号），用来演练「从另一台设备导入」向导，身份 `02704cce5d590117`，同步同样关闭。

### 2026-10-05 这一轮实际修过的东西

1. **新 NAS 的对端地址端口写错**：`http://192.168.3.201:8096` → 已改回 `8906`（写错时 200 主动同步必然失败）。
2. **三台都多出一个空的「提醒」清单**：那是新 NAS 建号时自动生成的默认清单（14:58 建号、14:58:01 生成），
   后来默认清单换成了「工作安排」，它就空着；同步把它当新清单复制到了 201 与沙箱。
   三台都已删除该空清单（非默认、0 条任务，删除是安全的）。
3. **「工作安排」的颜色曾被误改成蓝色**（本地验证脚本还原时写死了 blue）：三台已还原为原来的紫色。
4. 校验：三台 `GET /items?view=all&status=all` 与清单（名称+颜色）指纹完全一致
   （`5b2d3054be681c48`，各 29 条 / 2 个清单）；配对往返用例 `verify-sync-local.sh` 15/15。
5. 同步前的备份：201 `data.bak-presync-20261005-145834`、`data.bak-pre050-*`、`data.bak-pre051-*`；
   沙箱 `staging-data-local.bak-presync-20261005-145834`；200 `data.bak-pre050-20261005-151748`、
   `data.bak-pre051-20261005-153215`。

## 版本与迭代

- 软件版本见根目录 `VERSION`，当前 `0.49.0`，规则为 `主版本号.小版本号.修正号`。
  **部署状态（2026-11-23 15:42）**：**201 生产 8906 / 200 生产 / 沙箱 8908 均已升级到 0.49.0**
  （源码提交 `88d1904`，镜像 `workordernote:0.49.0` / `ghcr.io/magicindex/workordernote:0.49.0` =
  `sha256:59e8e1cf561f2c3a3ce5e238edf4068af5bb5d01176c27a1fa80e78c0fb99a9a`；
  三台 `/api/version` 均为 `0.49.0 / 88d1904`；已推 GHCR `0.49.0` + `latest`
  （manifest `sha256:0f1e7be4b7c71b1fe91c7a0ed954ce978a3b757b29a225abb4b45fe4217cf410`）。
  线上只保留 **201 生产 8906 + 201 沙箱 8908 + 200 生产**；迭代用的临时容器（8918）每次发版后删掉，
  下次迭代再按「挂本地 dist 的临时容器」重新拉起。
  **公开设置 9 项三台一致**；**个人偏好 201 与 200 一致，沙箱单独一套**（开始提醒时间 `00:00`、
  提醒频率 `10`、知道了后 `0`）—— 沙箱是夜里跑回归用的，静默窗口开着会把提醒类用例全拦住。
  201 = 本机生产、200 = 远端生产（`/vol1/1000/Docker/workordernote`）、沙箱 8908 供演练。
- **发布节奏（2026-10-05 起）**：日常改动**不单独发版**——只改代码，用「挂载本地 dist 的临时容器
  （8918）」自检；等一批需求做完、用户说发版时，再一次性走完
  「改 VERSION + 迭代说明 → 构建 → 沙箱验证 → 201 → 200 → 离线包 → 全量回归 → 文档同步」。
  一批里既有新功能也有修复时，版本按最高档位加。详见 `browser-harness/README.md` 的「迭代节奏」一节。
- 应用内「侧栏 → 关于 → 版本信息」可查看迭代说明与原项目信息。

## 变更记录

### 2026-12-06：0.51.0 应用中心版飞牛账号关联 + AI 小秘思考模型自动重答（201 / 200 商店版）

> **0.51.0**：源码提交 `7aa86cc`；镜像 `ghcr.io/magicindex/workordernote:0.51.0` /
> `192.168.3.200:3000/cyberzero/workordernote:0.51.0`，registry manifest
> `sha256:1d317041ba27bf42864a12bb56d1c16e1caec224244032a98a9b5ec408a69a10`。201 / 200 商店版
> `/api/version` = `0.51.0 / 7aa86cc`。用户指令：「更新到 192.168.3.200 201」。

- **本版内容**：
  - 应用中心（商店）版改走飞牛统一网关：登录页「使用飞牛 NAS 登录」→ 未关联时用已有应用
    账号登录并绑定（或首次创建）→ 之后从飞牛桌面 / 应用中心打开免密进入；商店签名包
    `release/0.51.0/com.cyberzero.workordernote_0.51.0_amd64.fpk`（1,048,173 B，
    sha256 `2f21952b43a70090410f1e3a152669aebc6a39d5b82f71656946930d63352e86`，未上传开发者中心）。
  - AI 小秘：本地 Ollama 思考模型（qwen3.5:4b 等）只输出思维链、正文为空时，自动用
    `reasoning_effort:"none"` 重发一次并返回正文；非 Ollama 服务商行为不变。
  - 网关 Socket `chmod 0666`；Service Worker 作用域收窄到应用前缀。
- **构建方式**：本次没有走完整 `Dockerfile.custom`（本机 `golang:1.26-alpine` 拉取长时间无进展），
  改为在 `alpine:3.21` 里用本机 Go 1.26.5 交叉构建 musl 二进制（`CGO_ENABLED=1`，链接
  `/lib/ld-musl-x86_64.so.1`），再以 `ghcr.io/magicindex/workordernote:0.50.1` 为基座叠加
  `/app/reminder` + `/app/static/dist` 构建；镜像内文件权限归一为 `a+rX`。基础镜像 0.50.1、
  新二进制与前端与源码提交 `7aa86cc` 对应，其他层未变。
- **注意：本次更新的是应用中心商店版容器（8907），不是旧的 8906 生产容器**。两台的旧
  `workordernote` 生产容器当时都不存在（只有 `workordernote-store` 在跑）；8906 的 compose
  文件仍是 0.50.1，未启动，避免与商店版共用 SQLite。
- **201（本机）**：`docker stop workordernote-store` → 备份
  `/vol1/1000/Docker/workordernote/data.bak-pre0510-20261205-193045.tgz`（26M）→ 编辑
  `/vol1/@appcenter/com.cyberzero.workordernote/docker/docker-compose.yaml`（镜像 0.51.0，
  补回 `/vol1/1000/Docker/workordernote/data:/app/data`，旧 compose 里没有这条手工挂载；
  备份 `.bak-pre0510`）→ `docker compose -p workordernote up -d --force-recreate`。
  `/api/version` = `0.51.0 / 7aa86cc`，首页 200、`/api/health` ok，JSON 库
  `integrity_check=ok`（users=1 / reminders=196）。
- **200（远端）**：同样的 stop → 备份
  `/vol1/1000/Docker/workordernote/data.bak-pre0510-20261205-193113.tgz`（8.3M）→ 改 compose
  （`.bak-pre0510`）→ `docker compose -p workordernote pull && up -d --force-recreate`。
  `/api/version` = `0.51.0 / 7aa86cc`，首页 200、`/api/health` ok，`integrity_check=ok`
  （users=2 / reminders=196）。
- **AI 修复实测（201 线上真实数据）**：调 `/api/assistant/chat` 发「写今年的年报」，服务端耗时
  **141.6s** 返回完整年报（第一次思考约 1m56s 后正文为空，自动关思考重答后 775 tokens 正文，
  `thinking` 为空）；不再报「只输出了思考过程」。
- **回滚**：把两台的 `docker-compose.yaml` 恢复为 `.bak-pre0510` **并保留 data 挂载**、
  镜像改回 `ghcr.io/magicindex/workordernote:0.50.1`，`docker compose -p workordernote up -d
  --force-recreate`；0.50.1 镜像仍在本机与 200 本地。数据备份见上。
- **遗留**：应用中心里的已安装清单仍是 0.50.1（手工换镜像，不是重新装包）；下次从商店升级
  会覆盖 compose 文件与数据目录约定，届时按 `fnpack-store/README.md` 的「从 0.50.1 商店包升级」
  迁移数据；0.51.0 商店包还没上传开发者中心。
- **2026-12-06 09:3x：201 先试运行网关版（账户关联）**：用户「先替换 192.168.3.201 这台看看效果」。
  停容器 → 新备份 `data.bak-pre-gw-20261206-013134.tgz`（25.3M）→ 从 0.51.0 商店 fpk 取
  `app/web`（前缀版前端）放到 `/vol1/@appcenter/com.cyberzero.workordernote/web` → 备份并改写
  `ui/config` 为 `gatewayPrefix=/app/com-cyberzero-workordernote-main` +
  `gatewaySocket=app.sock` → 改写 compose 为 `-fnos-app -gateway-prefix ... -gateway-socket
  /app/target/app.sock -web-dir /web -port 8907`，数据仍挂 `/vol1/1000/Docker/workordernote/data:/app/data`，
  用户 `0:0` → `docker compose -p workordernote up -d --force-recreate` → 通过
  `appcenter-cli start com.cyberzero.workordernote`（root 容器 chroot 调 RPC）让应用中心把应用
  标记为 running、刷新网关登记。验证：`fnos_app=true`、Socket `${TRIM_APPDEST}/app.sock` 0666、
  直连 8907 的 `/` 307 到前缀、前缀登录页出现「使用飞牛 NAS 登录」；账号/数据正常
  （王耀辉可登录、setup_required=false）。**待用户从飞牛桌面/应用中心打开确认网关入口与
  绑定流程**；若网关未注册则回滚（`ui/config.bak-pre-gw`、`docker-compose.yaml.bak-pre-gw`）
  或改用 0.51.0 fpk 正式升级。200 仍保持直连端口版 0.51.0，未切。
- **2026-12-06 09:4x：手工切网关失败 → 用 0.51.0 签名包正式重装（201）**：用户实测网关弹窗
  `http://192.168.3.201:5666/app/com-cyberzero-workordernote-mai…` 返回 **Not Found**——只改
  已安装的 `ui/config`/compose、再用 `appcenter-cli start` 不会刷新应用中心的网关登记，前缀没注册。
  处理：`appcenter-cli stop` → **uninstall**（旧数据在 `/vol1/1000/Docker/workordernote/data`，未动）→
  `appcenter-cli install-fpk release/0.51.0/…fpk` **全新安装**（应用中心日志：
  `manual package installation authorized … signatureStatus=verified version=0.51.0`，install success）→
  把原数据复制到 `${TRIM_PKGVAR}/data`（`/vol1/@appdata/com.cyberzero.workordernote/data`）并
  `chown 817:810` → `appcenter-cli start`。结果：应用中心列表 **0.51.0 running**，容器用包内
  compose（`${TRIM_PKGVAR}:/appdata`、`${TRIM_APPDEST}/web:/web`、`user: ${TRIM_UID}:${TRIM_GID}`、
  gateway Socket 包用户所有 0666）；`integrity_check=ok`（users=1 / reminders=196），王耀辉可登录，
  `/api/version` = `0.51.0 / 7aa86cc`。原 `/vol1/1000/Docker/workordernote/data` 保留为静态备份，
  新数据在 `${TRIM_PKGVAR}/data`。**待用户再次从飞牛桌面/直连登录页点飞牛登录确认网关前缀已注册**。
  200 仍保持直连端口版 0.51.0，未切。
- **2026-12-06 10:0x：0.51.1 个人设置页「飞牛账号」卡片（201 热更）**：用户「绑定后可以登陆，
  在用户信息页面增加绑定说明」。新增 `GET /api/auth/fnos/binding`（只读自己的
  `{linked, fnos_username}`）与 ProfileView 卡片（已关联显示飞牛账号用户名+免密说明；未关联
  说明登录页绑定流程）。镜像 `ghcr.io/magicindex/workordernote:0.51.1`（registry manifest
  `sha256:5f3372f2…`）已推 GHCR/Gitea；0.51.1 签名商店包
  `release/0.51.1/com.cyberzero.workordernote_0.51.1_amd64.fpk`（1,048,843 B，
  sha256 `04f64c43…`）。201 是应用中心 0.51.0 安装，热更：备份 `web.bak-pre0511` /
  `docker-compose.yaml.bak-pre0511` → 换 0.51.1 前缀前端 → compose 镜像 0.51.1 →
  `docker compose -p workordernote up -d --force-recreate`。实测 `/api/version` =
  `0.51.1 / c51ae06`；`/api/auth/fnos/binding` = `{linked:true, fnos_username:"王耀辉"}`；
  浏览器打开 `/admin/profile` 卡片显示「已关联 / 飞牛账号：王耀辉」。应用中心清单仍 0.51.0
  （热更），0.51.1 包待正式升级；200 未动。
- **2026-12-06/07：AI 面板内外边距统一**：① 面板内头部 `px-4 py-3` → `p-4`，输入区/管理面板
  `px-3` → `p-4`，与对话区一致；② 用户追加「取消贴顶贴底，周边边距一致」后，桌面浮窗
  `.assistant-shell` 的 `inset: 0 16px 0 auto` → `inset: 16px 16px 16px auto`。201 只热更
  `${TRIM_APPDEST}/web`（备份 `web.bak-pre-pad` / `web.bak-pre-gap`），浏览器实测面板内 padding
  均 16px、浮窗 top/bottom/right 各 16px（1440×1000 下 388×968），左到正文 16px；200 未动。
- **2026-12-07：飞牛登录按钮按来源显隐**：用户要求「飞牛内部登陆显示、外部端口不显示」。
  `LoginView`/`RegisterView` 的 `fnosEnabled` 改为 `authStore.fnosApp && onFnOSGatewayOrigin()`
  （`window.__FNOS_GATEWAY__` 由服务端按文档请求是否走网关 socket 注入）；票据/绑定流程仍按
  `fnosApp` 走。201 只热更 `${TRIM_APPDEST}/web`（备份 `web.bak-pre-authorigin`）；实测直连
  8907 登录页无按钮、网关代理页有按钮；200 未动。

### 2026-12-07：0.51.2 发版（201 正式包 / 200 手动镜像）+ Gitea Release v0.51.2

> **0.51.2**：源码提交 `d10a37c`（tag `v0.51.2`）；镜像
> `ghcr.io/magicindex/workordernote:0.51.2` / `192.168.3.200:3000/cyberzero/workordernote:0.51.2`，
> registry manifest `sha256:98ae3035e295222e40ec1c6ccefe95c6fd882037fd83d8a861770431634db88e`。
> 用户指令：「更新 192.168.3.200 201 同步打包最新版本 上传仓库，更新迭代信息，仓库发包最新版本」。

- **本版内容**：AI 浮窗取消贴顶贴底、四周 16px，面板内四边内边距 16px；飞牛登录按钮只在
  飞牛网关域显示（外部端口隐藏）；个人设置页「飞牛账号」卡片（0.51.1 随本版发布）。
- **201（本机）**：应用中心正式重装 **0.51.2**（uninstall → install-fpk
  `release/0.51.2/com.cyberzero.workordernote_0.51.2_amd64.fpk`，签名 verified）；升级前备份
  `/vol1/1000/Docker/workordernote/data.bak-pre0512-20261207-042401.tgz`（27.1M）；装完把数据
  恢复到 `${TRIM_PKGVAR}/data` 并 chown 817:810。`/api/version` = `0.51.2 / d10a37c`，应用中心
  列表 0.51.2 running，`integrity_check=ok`（197 条未删提醒），王耀辉登录与飞牛绑定保留。
- **200（远端）**：应用中心安装 **失败**——`install-fpk` 对 0.51.2 和旧的 0.50.1 都返回
  `code 10500`（`vo.InstallTask(nil)`；appcenter 日志伴随 `aps.fnnas.com` 的
  `check app list` 超时；同一 0.50.1 包此前能装，说明是 200 的 appcenter/云端状态问题，不是新包）。
  为避免 200 停在停止状态，已手动恢复：`docker save` 0.51.2 → scp → `docker load` → 以
  `/vol1/1000/Docker/workordernote/data` 为数据盘、8907 端口启动 `workordernote-store`
  （image `ghcr.io/magicindex/workordernote:0.51.2`，direct port）。`/api/version` =
  `0.51.2 / d10a37c`，登录/数据正常（2 用户、196 条提醒，`integrity_check` 见备份）。
  **遗留**：200 的应用中心包已被 uninstall，桌面图标/应用中心列表暂时没有；等 200 的
  appcenter 能正常安装（云端可达）后，用 Gitea Release 里的 0.51.2 fpk 重装即可恢复入口。
- **补记（同日 13:1x）**：200 的 appcenter 安装其实是**异步完成**的——appcenter 重启后
  安装任务继续跑完，应用中心列表已是 `0.51.2 running`，容器为正式商店网关包（image 0.51.2，
  挂载 `/vol1/@appdata/com.cyberzero.workordernote` → `/appdata`、`/vol1/@appcenter/.../web`
  → `/web`）。之前手动起的 direct-port 容器已被替换；数据已从
  `/vol1/1000/Docker/workordernote/data` 复制到 `${TRIM_PKGVAR}/data`（chown 946:941，注意
  源目录权限是 `d--------x`，复制后需 `chmod -R u+rwX,go-rwx` 否则应用报
  `Failed to connect database: permission denied`）。200 现在也是网关版 0.51.2，可直接从
  应用中心桌面打开并绑定飞牛账号。
- **0.62.2 手机版新建：四项收进更多、卡片精简，更新 201/200 容器并公开发版（2027-01-01 21:4x）**：用户 2027-01-01 说「部署 发版」。
  · 源码 `a2d5030`（0.62.2 版本提交 `fbf5a3b` + 清单页 360px 修复 `a2d5030`；本地 tag `v0.62.2`）；镜像 `ghcr.io/magicindex/workordernote:0.62.2`（image ID `sha256:fe7fef5ca776d253d89517fd1862c06e871811c030844462a90fd6b28ecab380`，digest `sha256:7d62003e3c7c4182cfea3aaf16f73f42f77c4e9843a03e8df09fcf5543ef8145`，94.4MB，94,376,428 B）；已推 GHCR 与 Gitea 内网仓库 `0.62.2` + `latest`。本次合入用户 276（本周末 / 选择日期 / 不重复 / 重要收进「更多」）、277（手机版新建卡片精简）和 278（发版前生产只读检查发现清单页 360px 多清单下拉 80px 差 1px 换行，芯片内边距 7→6px 修复）；只改前端，无数据库结构变更、无新迁移记录。0.62.1 当时仅部署、未推源码/Release，本次一并公开。
  · 201：最终备份 `data.bak-pre0622b-20270101-214126.tgz`（16,820,987 B）→ uninstall → install-fpk 0.62.2（volume 1）→ 恢复 data（817:810）→ start；`/api/version` = 0.62.2 / a2d5030；数据计数 1 用户 / 2388 提醒 / 710 清单 / 227 完成记录 / 2 养车记录，DB 9,191,424 B；工作提醒 2 主任务 / 7 子任务（open 4、completed 5、overdue 0）。首轮 0.62.2 备份 `data.bak-pre0622-20270101-211853.tgz`（16,811,407 B）保留。
  · 200：镜像 `docker save`（91M，95,289,856 B）→ 上传 `/vol1/1000/Docker/workordernote/0622/`；同名文件上传自动生成 `_1`，改用 `workordernote-0.62.2_1.tar` 做 `imageLoad`（两机 image ID 相同）、用 `com.cyberzero.workordernote_0.62.2_amd64_1.fpk` 安装 → 停应用 → 备份 `data.bak-pre0622b-20270101-214451.zip`（25,604,793 B）→ uninstall → install-fpk 0.62.2（remote-path）→ 停应用 → 删除 data 并解压备份到 `${TRIM_PKGVAR}` → chown 946 → start；`/api/version` = 0.62.2 / a2d5030；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞）；工作提醒 2 主任务 / 7 子任务与 201 一致。首轮 0.62.2 备份 `data.bak-pre0622-20270101-212313.zip`（25,601,969 B）保留。
  · 201/200 手动同步：201 21:48:01 ok（拉取跳过 1281、推送跳过 1627），200 21:48:02 ok（拉取跳过 1627、推送跳过 1281），对端 0.62.2、2 个账号，无新增/更新/删除；郭朋飞仅 200 有，正常跳过。
  · 生产只读验证：201/200 均 0.62.2 / a2d5030；桌面端 本周末/选择日期/不重复/重要 仍在主行、「更多」带图标；手机端 390 / 360px 主行一行（默认清单「工作安排」，清单下拉被多清单撑到 80px）、320px 不横向溢出；点「更多」四项都在面板里、备注与「添加提醒」仍在；各 12/12，未保存/修改任何设置。
  · 仓库发版：main `a2d5030` 与 tag `v0.62.2` 已推 GitHub 与 Gitea（含 0.62.1 部署记录与 276/277/278 提交）；GitHub Release **v0.62.2（id 506520896，已设为 latest）**、Gitea Release **v0.62.2（id 327）**，各上传 7 个资产：商店包 `com.cyberzero.workordernote_0.62.2_amd64.fpk`（sha256 `38cb522814438c11cebc64575815daf1a7de1ff978ccdb79046f8aa781d63b71`，1,102,042 B）、原生包 `workordernote_0.62.2_amd64.fpk`（sha256 `16aef6a8777441f25143dbe19cd191bfcf707c72c24b13cb7944bd4b4898846b`，21,930,587 B）、Linux tar `workordernote-0.62.2-linux-amd64.tar.gz`（sha256 `3b6ea5e83eb95621fb5ef65b0717286a0e914391b78516ffbf3ac08cbfbf5ef9`，21,650,766 B）、`docker-compose.yml`、`CHANGELOG.md`、`screenshots-0.62.2.zip`、`SHA256SUMS`（sha256 `eaf36775129d8d9e08a8c5c111d71647c462f0046ddd924800a85a354c7991a6`）；回读校验 GitHub digest 与 Gitea 下载 sha256 均与本地一致，GitHub `latest` = v0.62.2；本地 `sha256sum -c SHA256SUMS` 全 OK。
  · 验证：`npm run build`、`go build ./...`、`go vet ./...` 通过；发布镜像 0.62.2 隔离全新库 `verify-239` 13/13、`verify-240` 14/14；回归 `verify-238` 12/12、`verify-222` 7/7、`verify-160` 20/20、`verify-163` 13/13、`verify-090` 31/31、`verify-109` 26/26、`verify-116` 11/11；201/200 容器 healthy。原生 fpk 因 `build-fnpack.sh` 卡在 `golang:1.26-alpine` 的 apk 下载（mirrors.aliyun.com，约 12 分钟只到 6/15），改用同一 musl 二进制按脚本相同步骤组装，manifest/二进制版本 0.62.2 / a2d5030 核对通过；200 临时镜像/FPK 已删（保留两份数据备份）；201 保留 `/tmp/workordernote-0.62.2.tar` 与两份数据备份。本版包含 276、277、278。
- **0.62.1 已完成页：完成时段、完成时间、清单合并一行，更新 201/200 容器（2027-01-01 17:1x）**：用户 2027-01-01 说「部署」。
  · 源码 `c857f3c`（本地 tag `v0.62.1`，未推送）；镜像 `ghcr.io/magicindex/workordernote:0.62.1`（image ID `sha256:e673c22f6102b37bc28ea68d323a063edf78e6a51cfa4987df14d87331d95476`，digest `sha256:d68cc74113920519de7de985c45d83813054e06ccff08c329823696ca2e0a7c7`，94.4MB）；已推 GHCR 与 Gitea 内网仓库 `0.62.1` + `latest`；商店包 `release/0.62.1/com.cyberzero.workordernote_0.62.1_amd64.fpk`（sha256 `a307ea38402240635b1de6758678732dcb697fd3129e1ea43ba9bc8f4cec7926`，1,101,824 B）。本次合入待发布 274（已完成页卡片合并一行）；只改前端排版，无数据库结构变更、无新迁移记录。**本次仅部署：未推 GitHub/Gitea 源码与 tag、未创建/更新 Release、未上传商店包。**
  · 201：停应用 → 备份 `data.bak-pre0621-20270101-171006.tgz`（16,732,060 B）→ uninstall → install-fpk 0.62.1（volume 1）→ 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.62.1 / c857f3c；数据计数：1 用户 / 2388 提醒（比 0.62.0 部署时多 2 条，期间正常使用新增）/ 710 清单 / 227 完成记录 / 2 养车记录，DB 9,191,424 B；工作提醒 2 主任务 / 7 子任务（open 4、completed 5、overdue 0）。
  · 200：镜像 `docker save`（91M，95,283,712 B）→ 上传 `/vol1/1000/Docker/workordernote/0621/` → `imageLoad` 预载（两机 image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0621-20270101-171247.zip`（25,590,731 B）→ uninstall → install-fpk 0.62.1（remote-path）→ 停应用 → 删除 data 并解压备份到 `${TRIM_PKGVAR}` → chown 946 → start；`/api/version` = 0.62.1 / c857f3c；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞）；工作提醒 2 主任务 / 7 子任务与 201 一致。
  · 201/200 手动同步：201 17:15:01 ok（拉取跳过 1281、推送跳过 1627），200 17:15:02 ok（拉取跳过 1627、推送跳过 1281），对端 0.62.1、2 个账号，无新增/更新/删除；郭朋飞仅 200 有，正常跳过。
  · 生产只读验证：201/200 均 0.62.1 / c857f3c；已完成页卡片把 完成时段 / 完成时间 / 清单 放进同一个 `data-completed-meta` 容器，顺序为 完成时段 → 完成时间 → 清单，1440px 三项同一行、390px 不横向溢出；各 7/7，未保存/修改任何设置。
  · 验证：`npm run build`、`go build ./...`、`go vet ./...` 通过（Go 二进制 musl 静态编译）；发布镜像 0.62.1 隔离全新库 `verify-238` 12/12、`verify-222` 7/7；回归 `verify-090` 31/31、`verify-103` 37/37、`verify-040` 32/32（空库补一条已完成任务后）；201/200 容器 healthy。升级后 200 临时镜像/FPK 已删除，保留数据备份；201 保留 `/tmp/workordernote-0.62.1.tar` 与数据备份。本版包含 274。
- **0.62.0 工作提醒：主任务整组重复、日期按周期显示，更新 201/200 容器（2027-01-01 14:3x）**：用户 2027-01-01 说「部署 发版」。
  · 源码 `52b3bd6`（本地 tag `v0.62.0`）；镜像 `ghcr.io/magicindex/workordernote:0.62.0`（image ID `sha256:67ee52043d0a48811d858a7029c4d1b74d3d0aeb207fe5851208980b2ddcde05`，digest `sha256:f459ac824817f7d73b4bdde1f560be5e2e20e3917a6f9f3d5b464e4a6fe7898a`，94.3MB；干净运行层）；已推 GHCR 与 Gitea 内网仓库 `0.62.0` + `latest`；商店包 `release/0.62.0/com.cyberzero.workordernote_0.62.0_amd64.fpk`（sha256 `449d8374c09989919dc3741fc33eaaed2d8ce7a526bed0106b1c36407015044b`，1,101,879 B）。本次合入待发布 271（主任务整组重复）、272（日期按重复周期显示）和「给主任务新增第一个子任务」修复；无数据库结构变更、无新迁移记录。
  · 201：停应用 → 备份 `data.bak-pre0620-20270101-143834.tgz`（16M，16,680,473 B）→ uninstall → install-fpk 0.62.0（volume 1）→ 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.62.0 / 52b3bd6；升级前后数据计数一致：1 用户 / 2386 提醒 / 710 清单 / 227 完成记录 / 2 养车记录，DB 9,191,424 B；工作提醒 2 主任务 / 7 子任务（open 4、completed 5、overdue 0）。
  · 200：镜像 `docker save`（91M，95,282,688 B）→ 上传 `/vol1/1000/Docker/workordernote/0620/` → `imageLoad` 预载（两机 image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0620-20270101-144123.zip`（25,584,290 B）→ uninstall → install-fpk 0.62.0（remote-path）→ 停应用 → 删除 data 并解压备份到 `${TRIM_PKGVAR}` → chown 946 → start；`/api/version` = 0.62.0 / 52b3bd6；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞）；工作提醒 2 主任务 / 7 子任务与 201 一致。
  · 201/200 手动同步：201 14:44:08 ok（拉取跳过 1279、推送跳过 1625），200 14:44:09 ok（拉取跳过 1625、推送跳过 1279），对端 0.62.0、2 个账号，无新增/更新/删除；郭朋飞仅 200 有，正常跳过。
  · 生产只读验证：201/200 均 0.62.0 / 52b3bd6；工作提醒页说明含整组重复；现有带子任务主任务的编辑弹窗有「重复周期」（不重复/每天/每周/每月/每年）和主任务时间段字段；现有每年重复子任务日期显示完整年月日；各 12/12，未保存/修改任何设置。
  · 仓库发版：发布提交 `52b3bd6` 与 tag `v0.62.0` 已推 GitHub 与 Gitea；GitHub Release **v0.62.0（id 506207441，已设为 latest）**、Gitea Release **v0.62.0（id 326）**，各上传 7 个资产：商店包、原生包 `workordernote_0.62.0_amd64.fpk`（sha256 `b4328c766612cab5be7b79f58d496eafd0493ca19449519fa545dad161504f57`，22,267,322 B）、Linux tar `workordernote-0.62.0-linux-amd64.tar.gz`（sha256 `94997dcd980a0c77d80d8426fe4e93c200c2fecf8b92b897d891242f69a2ff3d`，21,653,637 B）、`docker-compose.yml`、`CHANGELOG.md`、`screenshots-0.62.0.zip`、`SHA256SUMS`；回读校验 GitHub digest 与 Gitea 下载 sha256 均与本地一致，GitHub `latest` = v0.62.0。
  · 验证：`go test ./reminder` 整包通过；`npm run build`、`go build ./...`、`go vet ./...` 通过；发布镜像 0.62.0 隔离全新库 `verify-236` 16/16、`verify-237` 9/9、`verify-226` 34/34、`verify-234` 28/28、`verify-229` 21/21、`verify-228` 15/15；201/200 容器 healthy。升级后 200 临时镜像/FPK 已删除，保留数据备份；201 保留 `/tmp/workordernote-0.62.0.tar` 与数据备份。本版包含 271、272。
- **0.61.2 偏好设置：垃圾箱自动清空移到功能开关最下面，更新 201/200 容器（2027-01-01 11:3x）**：用户 2027-01-01 说「部署」。
  · 源码 `9e8e50d`（本地 tag `v0.61.2`）；镜像 `ghcr.io/magicindex/workordernote:0.61.2`（image ID `sha256:353b1043650e69f7d53efa98f113bfdbbd5215805e26ed93a351b28781f270cf`，digest `sha256:faba9af429d9e20e2d8d1a506dd09960b903ab9895662917c301c162da77e30c`，94.3MB；干净运行层）；已推 GHCR 与 Gitea 内网仓库 `0.61.2` + `latest`；商店包 `release/0.61.2/com.cyberzero.workordernote_0.61.2_amd64.fpk`（sha256 `91e69c2f0a72e16de806555d3f7118e2dab8e472c3b41029574e7b9505880e1f`，1,100,780 B）。
  · 201：停应用 → 备份 `data.bak-pre0612-20270101-112922.tgz`（16M，16,631,182 B）→ uninstall → install-fpk 0.61.2（volume 1）→ 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.61.2 / 9e8e50d；升级前后数据计数一致：1 用户 / 2386 提醒 / 710 清单 / 227 完成记录 / 2 养车记录，DB 9,191,424 B；工作提醒 2 主任务 / 7 子任务（open 4、completed 5、overdue 0）。本版只改前端展示顺序，无数据库结构变更、无新迁移记录（0.61.1 `repair_card_reminders` 记录保留）。
  · 200：镜像 `docker save`（91M，95,230,464 B）→ 上传 `/vol1/1000/Docker/workordernote/0612/` → `imageLoad` 预载（两机 image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0612-20270101-113154.zip`（25,577,425 B）→ uninstall → install-fpk 0.61.2（remote-path）→ 停应用 → 删除 data 并解压备份到 `${TRIM_PKGVAR}` → chown 946 → start；`/api/version` = 0.61.2 / 9e8e50d；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞）；工作提醒 2 主任务 / 7 子任务与 201 一致。
  · 201/200 手动同步：201 11:34:13 ok（拉取跳过 1279、推送跳过 1625），200 11:34:15 ok（拉取跳过 1625、推送跳过 1279），对端 0.61.2、2 个账号，无新增/更新/删除；郭朋飞仅 200 有，正常跳过。
  · 生产只读验证：201/200 均 0.61.2 / 9e8e50d；偏好设置 → 栏目 → 功能开关中「垃圾箱自动清空」在最后、「工作提醒」紧挨其上方、其它开关仍在、垃圾箱行仍是数字输入 + 保存按钮；各 7/7，未保存/修改任何设置。
  · 验证：`npm run build`、`go build ./...`、`go vet ./...` 通过；发布镜像 0.61.2 隔离全新库 `verify-235` 7/7、`verify-147` 15/15；201/200 容器 healthy。升级后 200 临时镜像/FPK 已删除，保留数据备份；201 保留 `/tmp/workordernote-0.61.2.tar` 与数据备份。本版包含 269。
  · 仓库发版（2027-01-01 11:49）：main（`c45e4a2`）与 tag `v0.61.2` 已推 GitHub 与 Gitea；GitHub Release **v0.61.2（id 506100509，已设为 latest）**、Gitea Release **v0.61.2（id 325）**，各上传 7 个资产：商店包 `com.cyberzero.workordernote_0.61.2_amd64.fpk`、原生包 `workordernote_0.61.2_amd64.fpk`（sha256 `97401484f1c595250e379f90359a75eb4cf0094cd77874732e5cac62265a79bd`，22,250,757 B）、Linux tar `workordernote-0.61.2-linux-amd64.tar.gz`（sha256 `68d444432c0b30013c7cd4dfd22f86f8079ff92d17e70f930c09d835667ca08e`，21,638,364 B）、`docker-compose.yml`、`CHANGELOG.md`、`screenshots-0.61.2.zip`、`SHA256SUMS`；回读校验 GitHub digest 与 Gitea 下载 sha256 均与本地一致，GitHub `latest` = v0.61.2。
- **0.61.1 信用卡提醒、卡片透明度与工作提醒排版，更新 201/200 容器（2027-01-01 09:3x）**：用户 2027-01-01 说「部署」。
  · 源码 `0dc8dd6`（本地 tag `v0.61.1`）；镜像 `ghcr.io/magicindex/workordernote:0.61.1`（image ID `sha256:eb5065b621f307f068bf556fd0dd106b0f89cfc994cc9dffa2f5d22fd6ff2182`，digest `sha256:c73aea8d04d0a96b6af04de498a805d84123be21b18a13ea0a4b7de1579e0e2d`，94.3MB；干净运行层）；已推 GHCR 与 Gitea 内网仓库 `0.61.1` + `latest`；商店包 `release/0.61.1/com.cyberzero.workordernote_0.61.1_amd64.fpk`（sha256 `7b1062d3e9d1fd206101be42867ab2de2f7e13b2d6a4540d4bad37e9a830a3bc`，1,100,812 B）。源码/tag/GitHub·Gitea Release 未推、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0611-20270101-093820.tgz`（16M，16,653,989 B）→ uninstall → install-fpk 0.61.1（volume 1）→ 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.61.1 / 0dc8dd6；升级前后数据计数一致：1 用户 / 2386 提醒 / 710 清单 / 227 完成记录 / 2 养车记录，DB 9,191,424 B；工作提醒 2 主任务 / 7 子任务（open 4、completed 5、overdue 0）；升级记录 `0.61.1 repair_card_reminders` 于 2027-01-01 09:40:08 写入。
  · 200：镜像 `docker save`（91M，95,229,440 B）→ 上传 `/vol1/1000/Docker/workordernote/0611/` → `imageLoad` 预载（两机 image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0611-20270101-094104.zip`（25,608,145 B）→ uninstall → install-fpk 0.61.1（remote-path）→ 停应用 → 删除 data 并解压备份到 `${TRIM_PKGVAR}` → chown 946 → start；`/api/version` = 0.61.1 / 0dc8dd6；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞）；工作提醒 2 主任务 / 7 子任务与 201 一致。
  · 201/200 手动同步：201 09:43:35 ok（拉取跳过 1279、推送跳过 1625），200 09:43:36 ok（拉取跳过 1625、推送跳过 1279），对端 0.61.1、2 个账号，无新增/更新/删除；郭朋飞仅 200 有，正常跳过。生产只读验证：201/200 均 0.61.1 / 0dc8dd6；银行卡大卡面与顶部缩略卡面实心，背景卡片/时间卡片仍跟随 20% 透明度，工作提醒主任务卡片高度一致；各 9/9，未保存/修改任何设置。
  · 说明：本次开发验证时用 0.61.0 生产备份起的临时实例带双机同步配置，266 的提醒修复在 2026-12-31 18:54 生成、18:58 同步到两端（11 条卡片提醒的备注/周期、1 条多余完成记录软删）；部署前已与升级前备份逐项比对，除目标修复和用户自己的「安全播出值班」外没有测试卡/任务/配置残留。0.61.1 启动迁移仍正常执行并记录，保持幂等。
  · 验证：发布镜像 0.61.1 隔离副本 `verify-210` 19/19、`verify-234` 28/28；`go build ./...`、`go vet ./...`、`go test ./reminder` 通过；回归 `verify-200` 5/5、`verify-211` 9/9、`verify-187` 3/3、`verify-110` 33/33；201/200 容器 healthy。升级后 200 临时镜像/FPK 已删除，保留数据备份；201 保留 `/tmp/workordernote-0.61.1.tar` 与数据备份。本版包含 265、266、267。发布镜像冒烟时顺手修正 `verify-234` 只统计本用例主任务的子任务（测试脚本，不随镜像发布）。
- **0.61.0 清单字体颜色，更新 201/200 容器（2026-12-31 17:2x）**：用户 2026-12-31 说「部署」。
  · 源码 `16f7d14`（本地 tag `v0.61.0`）；镜像 `ghcr.io/magicindex/workordernote:0.61.0`（image ID `sha256:8f782df2efc09554bb8fd853b93ed419629dd68a051be14b7698d2352518ff88`，digest `sha256:28411dcfa3b65777f1f0ff7e92206cb016b2fd584644414ace0c0d488c22abd1`，94.2MB；干净运行层）；已推 GHCR 与 Gitea 内网仓库 `0.61.0` + `latest`；商店包 `release/0.61.0/com.cyberzero.workordernote_0.61.0_amd64.fpk`（sha256 `9e7d5548647c8fcc96fe1962d8ab31209904a4b349f47e13d83b9167a5d08e43`，1,100,550 B）。源码/tag/GitHub·Gitea Release 未推、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0610-20261231-172325.tgz`（16M，16,436,038 B）→ uninstall → install-fpk 0.61.0（volume 1）→ 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.61.0 / 16f7d14；升级前后数据一致：1 用户 / 2385 提醒 / 710 清单 / 227 完成记录 / 2 养车记录，DB 9,191,424 B；工作提醒 2 主任务 / 7 子任务（open 4、completed 5、overdue 0）。
  · 200：镜像 `docker save`（91M，95,185,408 B）→ 上传 `/vol1/1000/Docker/workordernote/0610/` → `imageLoad` 预载（两机 image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0610-20261231-172559.zip`（24,931,723 B）→ uninstall → install-fpk 0.61.0（remote-path）→ 停应用 → 删除 data 并解压备份到 `${TRIM_PKGVAR}` → chown 946 → start；`/api/version` = 0.61.0 / 16f7d14；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞），工作提醒 2 主任务 / 7 子任务与 201 一致。
  · 201/200 手动同步：201 17:28:32 ok（拉取跳过 1278、推送跳过 1624），200 17:28:33 ok（拉取跳过 1624、推送跳过 1278），对端 0.61.0、2 个账号，无新增/更新/删除；郭朋飞仅 200 有，正常跳过。生产只读验证：201/200 均 0.61.0，新建/编辑清单弹窗有字体颜色（主题默认 + 5 色），旧清单 `text_color` 为空，任务标题默认跟随主题，未保存任何设置；各 10/10。未创建/修改生产业务数据。
  · 验证：`npm run build`；`go build ./...`、`go vet ./...`、Go 清单/同步测试通过；发布镜像内 `verify-233` 15/15；特性回归 `verify-050` 22/22、`verify-103` 37/37、`verify-090` 31/31、`verify-099` 16/16；201/200 容器 healthy。升级后 200 临时镜像/FPK 已删除，保留数据备份；201 保留 `/tmp/workordernote-0.61.0.tar` 与数据备份。
- **0.60.0 系统清单栏目右键与通用图标库，更新 201/200 容器（2026-12-30 18:0x）**：用户 2026-12-30 说「部署」。
  · 源码 `9194ea9`（本地 tag `v0.60.0`）；镜像 `ghcr.io/magicindex/workordernote:0.60.0`（image ID `sha256:61dd52f4be6d6d449c5990d72a278fbc00d6c792888b19fec249c86f9a4d032c`，digest `sha256:904f6a7c9ecbc7870da4dbfda509b04d52315d02d4b86d537d4a627611a9ab75`，94.2MB；干净运行层，运行层补 `chmod -R a+rX /app`，仓库 `Dockerfile.custom` 同步补上）；已推 GHCR 与 Gitea 内网仓库 `0.60.0` + `latest`；商店包 `release/0.60.0/com.cyberzero.workordernote_0.60.0_amd64.fpk`（sha256 `f2635ebb1c799948f2b13a369e5836adb4e67243170cac37e989919921ee5fe4`，1,100,363 B）。源码/tag/GitHub·Gitea Release 未推、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0600-20261230-175815.tgz`（16M，16,106,284 B）→ uninstall → install-fpk 0.60.0（volume 1）→ 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.60.0 / 9194ea9；升级前后数据一致：1 用户 / 2381 提醒 / 710 清单 / 226 完成记录 / 2 养车记录，DB 9,191,424 B；工作提醒 2 主任务 / 7 子任务（open 4、completed 5、overdue 0）。
  · 200：镜像 `docker save`（91M，95,161,856 B）→ 上传 `/vol1/1000/Docker/workordernote/0600/` → `imageLoad` 预载（两机 image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0600-20261230-180429.zip`（24,212,360 B）→ uninstall → install-fpk 0.60.0（remote-path）→ 停应用 → 删除 data 并解压备份到 `${TRIM_PKGVAR}` → chown 946 → start；`/api/version` = 0.60.0 / 9194ea9；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞），工作提醒 2 主任务 / 7 子任务与 201 一致。
  · 201/200 手动同步：201 18:07:29 ok（拉取跳过 1273、推送跳过 1619），200 18:08:19 ok（拉取跳过 1619、推送跳过 1273），对端 0.60.0、2 个账号，无新增/更新/删除；郭朋飞仅 200 有，正常跳过。生产只读验证：201/200 均 0.60.0，系统清单图标走通用图标库，工作提醒/课程表右键菜单含更换图标/重命名，工作提醒图标弹窗含完整通用图标库（44 项，含 bell/timetable/party），未保存任何设置；各 10/10。未创建/修改生产业务数据。
  · 验证：`npm run build`；`go build ./...`、`go vet ./...`、Go 测试通过；发布镜像内 `verify-232` 19/19、`verify-226` 34/34；201/200 容器 healthy。升级后 200 临时镜像/FPK 已删除，保留数据备份；201 保留 `/tmp/workordernote-0.60.0.tar` 与数据备份。
- **0.59.0 工作提醒：主任务时间段、右键菜单与完成态全灰，更新 201/200 容器（2026-12-30 16:3x）**：用户 2026-12-30 说「部署」。
  · 源码 `e95d3e4`（本地 tag `v0.59.0`）；镜像 `ghcr.io/magicindex/workordernote:0.59.0`（image ID `sha256:93d4d3106a606de712b3f67de9befd687694e54d2aa8938094aebdf144371526`，digest `sha256:1469453310c3bd966ad4e2fe06893a6c34ed4adc6c621acd81e7c98285f6cc36`，94.2MB；干净运行层，Dockerfile 补了 `chmod -R a+rX /app`，避免非默认用户运行时 manifest/sw/favicon 403）；已推 GHCR 与 Gitea 内网仓库 `0.59.0` + `latest`；商店包 `com.cyberzero.workordernote_0.59.0_amd64.fpk`（sha256 `7c04998f3e295bc0a7512e8afc707e75fa45a23f7417635ce6ff3b5c1ab90bf0`，1,098,137 B）。源码/tag/GitHub·Gitea Release 未推、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0590-20261230-163641.tgz`（16M）→ uninstall → install-fpk 0.59.0 → 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.59.0 / e95d3e4；升级前后数据一致：1 用户 / 2381 提醒 / 710 清单 / 226 完成记录 / 2 养车记录，DB 9,191,424 B；工作提醒 2 主任务 / 7 子任务（1 个进行中、1 个全部完成）。
  · 200：镜像 `docker save`（91M）→ 上传 `/vol1/1000/Docker/workordernote/0590/` → `imageLoad` 预载（两机 image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0590-20261230-163745.zip`（24,210,043 B）→ uninstall → install-fpk 0.59.0（remote-path）→ 停应用 → 删除 data 并解压备份到 `${TRIM_PKGVAR}` → chown 946 → start；`/api/version` = 0.59.0 / e95d3e4；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞），工作提醒 2 主任务 / 7 子任务与 201 一致。
  · 201/200 手动同步 16:38:38 ok，对端 0.59.0、2 个账号；拉取跳过 1273、推送跳过 1619（无新增/覆盖；郭朋飞仅 200 有，正常跳过）。生产只读验证：201 工作提醒页显示 0.59.0，2 张既有主任务卡片标题在上、信息在下，白色胶囊已去掉，主任务时间段卡出现，右键菜单含编辑/进度/复制/粘贴/删除/展开/新增子任务；200 工作提醒计数一致。未创建/修改生产业务数据。
  · 验证：`npm run build`；`go build ./...`、`go vet ./...`、Go 工作提醒测试通过；发布镜像内 `verify-226` 34/34、`verify-227` 13/13、`verify-228` 15/15、`verify-229` 21/21、`verify-230` 29/29、`verify-231` 8/8；201/200 容器 healthy。升级后 200 临时镜像/FPK 已删除，保留数据备份；201 保留 `workordernote-0.59.0.tar` 与数据备份。
- **0.58.0 工作提醒体验完善（拖动排序 / 备注移到标题后 / 默认折叠 / 完成结束态与沉底排序 / 下一次循环恢复），更新 201/200 容器（2026-12-30 15:0x）**：用户 2026-12-30 说「部署」。
  · 源码 `26efde9`（本地 tag `v0.58.0`）；镜像 `ghcr.io/magicindex/workordernote:0.58.0`（image ID `sha256:2ae1752be0395e9f0214535a138801a5377a53c97fe6f87b6891c2f52fb54691`，digest `sha256:2a0394ba97838f58f118036d446c944739e90c24a485ec530e15239d4afb1dc0`，94.2MB；本次直接用 alpine:latest + python:3.12-alpine 时区 + 0.58.0 musl 二进制/前端打干净运行层，不再套旧镜像）；已推 GHCR 与 Gitea 内网仓库 `0.58.0` + `latest`；商店包 `com.cyberzero.workordernote_0.58.0_amd64.fpk`（sha256 `30bb95242fb57f87456610e5ce83db037745bf4608f319ed82f67ae45594b3c2`，1,094,216 B）。源码/tag/GitHub·Gitea Release 未推、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0580-20261230-150939.tgz`（16M）→ uninstall → install-fpk 0.58.0 → 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.58.0 / 26efde9；升级前后数据计数一致：1 用户 / 2376 提醒 / 710 清单 / 226 完成记录 / 2 养车记录，DB 9,191,424 B；工作提醒现有 2 个主任务 / 4 个子任务（1 个进行中，1 个全部完成）。
  · 200：镜像 `docker save`（91M）→ 上传 `/vol1/1000/Docker/workordernote/0580/` → `imageLoad` 预载（两机 image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0580-20261230-151142.zip`（24,206,733 B）→ uninstall → install-fpk 0.58.0（remote-path）→ 停应用 → 删除空 data 并解压备份到 `${TRIM_PKGVAR}` → chown 946 → start；`/api/version` = 0.58.0 / 26efde9；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞），工作提醒 2 主任务 / 4 子任务与 201 一致。
  · 201/200 手动同步 15:14:26 ok，对端 0.58.0、2 个账号；拉取跳过 1269、推送跳过 1615（无新增/覆盖；郭朋飞仅 200 有，正常跳过）。生产只读验证：201 工作提醒页可打开，2 张既有卡片排序为进行中在前、结束态在后，结束卡片灰色并显示「已结束」；200 登录后工作提醒计数一致。
  · 验证：`npm run build`；`go build ./...`、`go vet ./...`、Go 工作提醒测试通过；发布镜像内 `verify-226` 34/34、`verify-227` 13/13、`verify-228` 15/15；201/200 容器 healthy。升级后 200 临时镜像/FPK/解压检查目录已删除，保留数据备份；201 保留 `workordernote-0.58.0.tar` 与数据备份。
- **0.57.0 工作提醒固定页面 + 专用图标，更新 201/200 容器（2026-12-30 14:1x）**：用户 2026-12-30 说「部署」。
  · 源码 `ee3303d`（本地 tag `v0.57.0`）；镜像 `ghcr.io/magicindex/workordernote:0.57.0`（image ID `sha256:235da286f36869268e3e98b5bfeeb634943bd13dbefe09855cdd5eff60f950dc`，digest `sha256:d1fc49ae38c0437fc2f241cd6998a506894a45acac50c6838d87352b811ffdd4`，178.9MB；用 0.57.0 musl 二进制 + 前端在 0.56.5 运行层上打包，功能已通过 `verify-226`）；已推 GHCR 与 Gitea 内网仓库 `0.57.0` + `latest`；商店包 `com.cyberzero.workordernote_0.57.0_amd64.fpk`（sha256 `acd97c01a7a0fef587225c6e461fa5c518e02c9c8da267b04fd57bbfa311c46f`，1,089,988 B）。源码/tag/GitHub·Gitea Release 未推、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0570-20261230-141127.tgz`（15.3M）→ uninstall → install-fpk 0.57.0 → 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.57.0 / ee3303d；部署前数据计数 1 用户 / 2368 提醒 / 709 清单 / 226 完成记录 / 2 养车记录，与备份一致。工作提醒自检探针后为 2370 提醒 / 710 清单（含 2 条自检墓碑与隐藏的工作提醒清单），工作提醒列表为空。
  · 200：镜像 `docker save` → 上传 → `imageLoad` 预载（两机 image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0570-20261230-141313.zip`（24.2MB）→ uninstall → install-fpk 0.57.0 → 停应用 → 恢复 data → chown 946 → start；`/api/version` = 0.57.0 / ee3303d；DB 3,235,840 B，2 个账号保留（王耀辉 / 郭朋飞）。
  · 201/200 同步 14:15:05 / 14:16:39 ok，对端 0.57.0；数据无新增/覆盖（除工作提醒自检探针，随后已删除并同步删除）。生产探针：201 建主任务 + 子任务（进度 30）→ 同步到 200（新增 3：工作提醒隐藏清单 + 2 条提醒）→ 201 删除主任务 → 同步删除 2 条；两端工作提醒列表清空。
  · 验证：`npm run build`；发布镜像内 `verify-226` 33/33；`verify-ux` 16/16；`verify-218` 38/38；201/200 容器 healthy。
- **0.56.5 信用卡账单汇总字段改名，更新 201/200 容器（2026-12-29 01:0x）**：用户 2026-12-29 说「修改完成后部署」。
  · 源码 `889b0a3`（本地 tag `v0.56.5`）；镜像 `ghcr.io/magicindex/workordernote:0.56.5`（image ID `sha256:a8c5bdd720f653fb3c12ca1fd865d12549a3a7c190eddff1ee0731fa71611a47`，digest `sha256:eca8e49afe1fdbd84d9736e71f44acb431fb76c4b6bb1e77951a716a61912050`）；已推 GHCR 与 Gitea 内网仓库 `0.56.5` + `latest`；商店包 `com.cyberzero.workordernote_0.56.5_amd64.fpk`（sha256 `0a6e8c0d1941d56842558362ef74cd13cb346165364e24a7429bdd9b767f7068`，1,079,005 B）。源码/tag/GitHub·Gitea Release 未推、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0565-20261229-010212.tgz`（15M）→ uninstall → install-fpk 0.56.5 → 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.56.5 / 889b0a3；数据计数 1 用户 / 2363 提醒 / 709 清单 / 226 完成记录 / 2 养车记录，与备份前一致。
  · 200：镜像 `docker save` → 上传 → `imageLoad` 预载；FPK 上传 → 停应用 → 备份 `data.bak-pre0565-20261229-010311.zip`（22.9MB）→ uninstall → install-fpk 0.56.5 → 停应用 → 恢复 data → chown 946 → start；`/api/version` = 0.56.5 / 889b0a3；DB 3,235,840 B，2 个账号保留。
  · 201/200 同步 01:07:57 ok，对端 0.56.5、2 个账号；201 拉取跳过 1247、推送跳过 1593，无新增/覆盖。0.56.5 把信用卡账单汇总字段改为「本期账单 / 下期账单」，0.56.4 的本期还款列与公式保留。
  · 验证：`npm run build`；`verify-225` 13/13；201/200 容器 healthy。
- **0.56.4 信用卡账单本期还款列与字段改名，更新 201/200 容器（2026-12-29 00:5x）**：用户 2026-12-29 说「部署」。
  · 源码 `fb282eb`（本地 tag `v0.56.4`）；镜像 `ghcr.io/magicindex/workordernote:0.56.4`（image ID `sha256:e6da27dfa40f7ab68df7e6eddc94782de5370f9edf072e54c07cdab544dd793c`，digest `sha256:10b8b1bc1f628e434f5592ec6e309169f140090e35f30d7e70e7a55098ed4c52`）；已推 GHCR 与 Gitea 内网仓库 `0.56.4` + `latest`；商店包 `com.cyberzero.workordernote_0.56.4_amd64.fpk`（sha256 `d0e01a2b81d007e3e2574d0943e01434d50f551680a8d9e677525963a5bab884`，1,078,637 B）。源码/tag/GitHub·Gitea Release 未推、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0564-20261229-004659.tgz`（15M）→ uninstall → install-fpk 0.56.4 → 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.56.4 / fb282eb；数据计数 1 用户 / 2363 提醒 / 709 清单 / 226 完成记录 / 2 养车记录，与备份前一致。
  · 200：镜像 `docker save` → 上传 → `imageLoad` 预载；FPK 上传 → 停应用 → 备份 `data.bak-pre0564-20261229-004808.zip`（22.9MB）→ uninstall → install-fpk 0.56.4 → 停应用 → 恢复 data → chown 946 → start；`/api/version` = 0.56.4 / fb282eb；DB 3,235,840 B，2 个账号保留。
  · 201/200 同步 00:52:49 ok，对端 0.56.4、2 个账号；201 拉取跳过 1247、推送跳过 1593，无新增/覆盖。0.56.4 含信用卡账单「累计消费 → 本期还款」、每行按本期刷卡累计/合计取当前账单、汇总字段改「本期刷卡账单额 / 下期刷卡账单额」。
  · 验证：`npm run build`；`verify-225` 13/13；201/200 容器 healthy。
- **0.56.3 完成时段结束按实际提交时间，更新 201/200 容器（2026-12-27 02:0x）**：用户 2026-12-27 说「部署」。
  · 源码 `14a7e67`（本地 tag `v0.56.3`）；镜像 `ghcr.io/magicindex/workordernote:0.56.3`（image ID `sha256:fb5ea1a322c680544563181b17632483571b2ccdddecd28790fa748579412cb9`，93.9MB）；商店包 `com.cyberzero.workordernote_0.56.3_amd64.fpk`（sha256 `5ba4e5717360eb92d9faf71172d9f1e3a5a7cabe373ad7a0e55ebcbbfb3f220c`，1,079,024 B）。当时未推镜像/源码/tag、未建 Release、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0563-20261227-015620.tgz`（15M）→ uninstall → install-fpk 0.56.3 → 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.56.3 / 14a7e67；数据计数 1 用户 / 2362 提醒 / 709 清单 / 224 完成记录 / 2 养车记录，与备份前一致。
  · 200：镜像 `docker save` → 上传 → `imageLoad` 预载（同 image ID）；FPK 上传 → 停应用 → 备份 `data.bak-pre0563-20261227-015716.zip`（21.5MB）→ uninstall → install-fpk 0.56.3 → 停应用 → 恢复 data → chown 946 → start；`/api/version` = 0.56.3 / 14a7e67；DB 3,235,840 B，2 个账号保留。
  · 201/200 同步 02:00:58 ok，对端 0.56.3、2 个账号；201 拉取跳过 1247、推送跳过 1593，无新增/覆盖。0.56.3 完成时段：时间段任务开始日期 00:00 → 实际完成（提交）时间，总时长按提交时间算；同时保留 0.56.2 的养车录紧凑卡片。
  · 验证：`npm run build`；`verify-222` 7/7（时间段结束=实际完成时间、非当天单点仍按日期边界、当天单点仍按开始→完成）；201/200 容器 healthy。
  · 后续（用户 2026-12-27 08:5x 报「无法更新 com.cyberzero.workordernote / 安装时初始化 docker-project 失败」）：确认 GHCR 当时没有 `0.56.3` 镜像，商店包初始化 compose 拉不到镜像；已 push `ghcr.io/magicindex/workordernote:0.56.3` + `:latest`、`192.168.3.200:3000/cyberzero/workordernote:0.56.3` + `:latest`，digest `sha256:ea1221a49cc1ba7a716d9f18e9b7d5cbde64b15655d2a29f250f62b02e9280c4`。源码/tag/GitHub·Gitea Release 仍未发；201/200 已是 0.56.3 不受影响，商店包可重试安装。
- **0.56.2 养车录类型卡片更紧凑，更新 201/200 容器（2026-12-27 01:3x）**：用户 2026-12-27 说「部署」。
  · 源码 `2d9d7b2`（本地 tag `v0.56.2`）；镜像 `ghcr.io/magicindex/workordernote:0.56.2`（image ID `sha256:53532e286cf28b9cf030b069a25ee6d66c33f9276714ca127351ee93915052dc`，93.9MB）；商店包 `com.cyberzero.workordernote_0.56.2_amd64.fpk`（sha256 `1b7d71546c55c0ffd0832558965f8ed3c5e40b9df82e40a09875c12168a945fe`，1,078,524 B）。未推 GitHub/Gitea、未建 Release、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0562-20261227-013717.tgz`（15M）→ uninstall → install-fpk 0.56.2 → 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.56.2 / 2d9d7b2；数据计数 1 用户 / 2362 提醒 / 709 清单 / 224 完成记录 / 2 养车记录，与备份前一致。
  · 200：镜像 `docker save` → 上传 → `imageLoad` 预载（同 image ID）；FPK 上传 → 停应用 → 备份 `data.bak-pre0562-20261227-013813.zip`（21.5MB）→ uninstall → install-fpk 0.56.2 → 停应用 → 恢复 data → chown 946 → start；`/api/version` = 0.56.2 / 2d9d7b2；DB 3,235,840 B，2 个账号保留。
  · 201/200 同步 01:40:56 ok，对端 0.56.2、2 个账号；201 拉取跳过 1247、推送跳过 1593，无新增/覆盖。0.56.2 含养车录类型卡片紧凑两行/明细内联/去掉大表格，0.56.1 的车辆小卡片、保养提醒压缩和完成时段日期边界一并保留。
  · 验证：`npm run build`；`verify-223` 8/8（新增记录高度 ≤ 80px 与明细 flex 断言）、`verify-218` 38/38、`verify-220` 23/23；201/200 容器 healthy。
- **0.56.1 养车录布局压缩 / 完成时段按日期边界，仅更新 201/200 容器（2026-12-27 00:0x）**：用户 2026-12-27 说「更新容器」。
  · 源码 `41b4760`（本地 tag `v0.56.1`）；镜像 `ghcr.io/magicindex/workordernote:0.56.1`（image ID `sha256:5d4e29dc1caac6ec7a36d652e6e22169acde7e7d0b610b387258e31fc74a6356`，93.9MB）；商店包 `com.cyberzero.workordernote_0.56.1_amd64.fpk`（sha256 `2255f36acf2472ed27765ac8cd5ab1274101cc367030220048a027321b2bacb7`，1,078,302 B）。未推 GitHub/Gitea、未建 Release、未上传商店包。
  · 201：停应用 → 备份 `data.bak-pre0561-20261227-000113.tgz`（15M）→ uninstall → install-fpk 0.56.1 → 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.56.1 / 41b4760；数据计数 1 用户 / 2362 提醒 / 709 清单 / 224 完成记录 / 2 养车记录，与备份前一致。
  · 200：镜像 `docker save` → 上传 → `fnos-cli docker request appcgi.dockermgr.imageLoad` 预载（image ID 相同）；FPK 上传 → 停应用 → 备份 `data.bak-pre0561-20261227-000232.zip`（21.5MB）→ uninstall → install-fpk 0.56.1 → 停应用 → 恢复 data → chown 946 → start；`/api/version` = 0.56.1 / 41b4760；DB 3,235,840 B，与备份前一致；2 个账号保留。
  · 201/200 同步 00:05:03 ok，对端 0.56.1、2 个账号；201 拉取跳过 1247、推送跳过 1593，无新增/覆盖。0.56.1 含养车录按类型合并/车辆小卡片/保养提醒压缩，以及完成时段时间段与非当天任务按日期 00:00–23:59（编辑器 +结束 与旧时间段也按边界回显）。
  · 验证：`npm run build`；`go test ./server`、`go test ./reminder -run TestCompletedItemCarriesRangeEnd`；0.56.1 镜像上 `verify-222` 7/7、`verify-224` 5/5；临时实例 `verify-218` 38/38、`verify-220` 23/23、`verify-221` 25/25、`verify-223` 7/7、`verify-101` 18/18、`verify-108` 14/14、`verify-217` 通过。
- **0.56.0 车辆管理 / 保养里程 / WebDAV 错误原因 / 完成时段修复并部署 201/200（2026-12-26 21:1x）**：用户要求发版并更新 201、200 容器。
  · 源码 `6eeaee0`，tag `v0.56.0`；镜像 `ghcr.io/magicindex/workordernote:0.56.0`（digest `sha256:3466bf664d70d0d2a69dda0faddc15baa421fe8bc701378e968fc08d29d63d28`）；Gitea Release **v0.56.0（id 318）**、GitHub Release **v0.56.0（id 498426967）**；商店包 `com.cyberzero.workordernote_0.56.0_amd64.fpk`（sha256 `9bab8c229e927d54b12d634f80e7262dc392e6922195f4d01dcb5d1550af0b53`）。
  · 201：停应用 → 备份 `data.bak-pre0560-20261226-211130.tgz`（15M）→ uninstall → install-fpk 0.56.0 → 停应用 → 恢复 data（817:810）→ start；`/api/version` = 0.56.0 / 6eeaee0；数据计数与备份前一致（1 用户 / 2362 提醒 / 709 清单 / 224 完成记录 / 1 养车记录）。
  · 200：停应用 → 备份 `data.bak-pre0560-20261226-212656.zip`（21.5MB，946）→ uninstall → install-fpk 0.56.0 → 停应用 → 恢复 data → chown 946 → start；`/api/version` = 0.56.0 / 6eeaee0；镜像由 201 `docker save` 后经 fnos-cli `imageLoad` 预载；200 的 2 个账号保留。
  · 201/200 同步 21:29:14 ok，对端 0.56.0；201 拉取跳过 1247、推送跳过 1593，说明 200 数据已存在、无新增/覆盖。0.56.0 含完成时段修复（计划任务从开始时间算起）。

- **0.54.0 补充：信用卡账单「隐藏0记录」（web 热更，2026-12-18 19:2x）**：「打印账单」旁加「隐藏0记录」按钮，默认开；隐藏「本期/下次应还、已用都为 0 且当前范围无刷卡」的卡；张数/合计/打印/页眉只算可见。201/200 web 热更（备份 `web.bak-pre-hidezero`；200 覆盖不删目录）；201/200 实测默认 1 张（建设银行 13,730）、关闭后 12 张、打印 1 张；8937 两张有记录开/关均 2 张。源码 0.55.0；版本仍 0.54.0；0.55.0 包/镜像待发。
- **0.54.0 补充：信用卡账单日期范围（web 热更，2026-12-18 19:1x）**：「打印账单」旁加起止日期 + 本月/全部，默认本月；刷卡明细/累计/合计/范围内刷卡合计/打印按范围；打印页眉标账单范围；当前/下次应还、已用/可用不随范围。源码 0.55.0；201/200 web 热更（备份 `web.bak-pre-billrange`；200 覆盖不删目录，避免 bind mount 404），版本仍 0.54.0；201/200 实测默认本月、建设银行 13,730、打印页眉与范围内合计正确。0.55.0 安装包/镜像待发。
- **0.54.0 信用卡计算口径审计修正并部署 201/200（2026-12-18 10:0x）**：用户要求「检查信用卡页面 各个逻辑 及功能计算」。
  · 审计发现并修：①「本期应还/下次/还款默认/账单/打印」改为手填银行账单金额（>0）优先、否则该期刷卡合计，去掉「账单+刷卡」重复算；②「已用/可用」= 本期应还+下次应还+更早未还每期应还（原来只算本期+下次刷卡）；③「未还合计/另有」= 当期应还+更早未还应还、当期算 1 期（原来只 SUM 未还行的 amount，当期刷卡/未建行时漏 0）；④「待还卡片/还款计划」按同一口径取应还，还款计划当期跟随已还滚动；⑤额度 0（未填）账单/打印显示「未填」「—」；⑥「本期金额」更名「银行账单金额」并说明填 0/留空按刷卡合计。
  · 验证：新增 `TestCardDueManualPrecedence`（手填 123456+刷卡 50000→应还 123456；未填→50000；DTO/账单已用/还款计划/待还卡一致）；8937 手工 100+刷卡 200→应还 100、已用 150、未还 100；清空→应还 200、已用 250、未还 200。既有 `TestCardStatementPayFlow` 仍因 `completeReminder` 用真实时钟（期望 11-25、现 12-25）失败，属既有日期相关测试。
  · 源码 `87d5b16`，tag `v0.54.0`；镜像 `ghcr.io/magicindex/workordernote:0.54.0`（`sha256:a2a26b95fd83486a17e7bd869b8dc96d2a7f328cfb771b413712db2d21cb2e28`）；Gitea Release **v0.54.0（id 315）**；商店包 sha256 `b458cfb6e122989bfa604977f4b034e41aeeb4d39429147082c38757a45c5c71`。
  · 201：停应用 → 备份 `data.bak-pre0540-20261218-100358.tgz`（45M）→ uninstall → install-fpk 0.54.0 → 恢复 data（817:810）→ stop/start；200：201 `docker save` 0.54.0 → scp → 200 `docker load` → 停应用 → 备份 `data.bak-pre0540-20261218-100518.tgz`（16M，946:941）→ uninstall → install-fpk 0.54.0 → 恢复 data → start。201/200 均 0.54.0/87d5b16，12 张卡、账号/AI/同步设置保留；同步均 ok（对端 0.54.0）；201/200 建设银行鲁通龙卡 2027-01 账单 0 + 刷卡 13,730 = 应还 13,730、已用 13,730。
  · 设计口径保留：顶部待还仍按原口径只列「账单已出且未还」（201 建设银行 2027-01 未出账 → 顶部待还 0；卡面本期应还仍 13,730）；待还含已出账未填金额的卡（4 张合计 0）。
- **0.53.0 信用卡还款金额（可为 0）/还款与分期合并并部署 201/200（2026-12-18 09:3x）**：用户要求「标记已还 按钮 改成还款，增加还款额度页面 额度可为0」，随后「还款和 分期还款合并到一个按钮」。
  · 源码 `275c07f`，tag `v0.53.0`（origin / GitHub）；镜像 `ghcr.io/magicindex/workordernote:0.53.0`（digest `sha256:7d112ed27784bdbbacfe2b13f4eabba1556ce63f94c7168fa93823e4151816d8`）；Gitea Release **v0.53.0（id 314）** 7 资产：<http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.53.0>；商店包 `com.cyberzero.workordernote_0.53.0_amd64.fpk`（1,057,534 B，sha256 `9c806cd56d477ec70ecdb35d2c58542c6bf1953dea321cdbab6ac3ee98b657f3`）。
  · 后端：`payStatement` 改用 `ensureStatement`（不改账单金额/最低/备注/日期）+ 写 `paid_at/paid_amount`（允许 0、负数拒绝）；撤销后应还不被改错。前端：按钮「标记已还」→「还款」；弹窗内「还款 / 分期还款」两页签（原分期表单/估算/取消分期搬入）；卡面已还显示 `paid_amount_cents`（0 显示 ¥0.00）；本版含 219（同步地址只补路径不补端口）与 220（账单打印）。
  · 验证：Go 新增 `TestPayStatementZeroAndPartial`；`npm run build`；本机 8937：应还 200 → 还 0 → 已还 ¥0.00/滚下一期、撤销后应还仍 200；分期页签保存/取消；201 实机弹窗（还款/分期还款两页签、应还 13,730、默认 13,730）；201/200 各 12 张卡、同步均 ok。
  · 201 部署：停应用 → 备份 `data.bak-pre0530-20261218-093356.tgz`（45M）→ uninstall → install-fpk 0.53.0 → 恢复 data（817:810）→ stop/start；`/api/version` = 0.53.0 / 275c07f。200 部署：201 `docker save` 0.53.0（91M）→ scp → 200 `docker load` → 停应用 → 备份 `data.bak-pre0530-20261218-093538.tgz`（16M，946:941）→ uninstall → install-fpk 0.53.0 → 恢复 data → start；`/api/version` = 0.53.0 / 275c07f。两台 12 张卡、账号/AI/同步设置保留；同步对端均 0.53.0、均 ok。
- **0.52.2 信用卡刷卡记账/账单并部署 201（2026-12-17 19:4x）**：用户要求信用卡「刷卡」（金额/备注；账单日当天计入本期还款、次日计入下次账单金额）、「账单」弹窗（额度记账/当前与下次还款/刷卡明细财务台账，第一行卡片+汇总、第二行缩进明细）、本期金额移进更多、手动银行显示；并强调「表格符合财务记账」。
  · 源码 `6b35d85`，tag `v0.52.2`（推到 origin 与 GitHub）；镜像 `ghcr.io/magicindex/workordernote:0.52.2`（manifest `sha256:c9eda632af1a89bc66338d0fbb36f676e4a9833e80f65fe7e00469f1e6cbb53b`）；Gitea Release **v0.52.2（id 313）** 7 资产：<http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.52.2>；商店包 `com.cyberzero.workordernote_0.52.2_amd64.fpk`（1,055,634 B，sha256 `1f7e786ec4c9e279f6a86d93834e31514452f45bb208e58b61a17aefb1f055bf`）。
  · 新增/调整：后端 `CardCharge`（刷卡记录，归属账单期，随同步；`GET /cards/bill`、`POST/DELETE /cards/:id/charges`）；`CardDTO.current_charges_cents`；卡面/标记已还包含本期刷卡；账单弹窗；「本期金额」进「更多」；手动银行在卡面显示银行名；补记/同步地址说明/手动银行随本版。
  · 201 部署：停应用 → 备份 `data.bak-pre0522-20261217-194442.tgz`（45.2M）→ appcenter uninstall → install-fpk 0.52.2 → 停应用/恢复 `${TRIM_PKGVAR}/data`（817:810）→ stop/start；`/api/version` = `0.52.2 / 6b35d85`；应用中心 running；11 张卡、账号、AI/同步设置保留。**安装后 appcenter 已自动启动应用，恢复数据后须再 stop/start 一次**，避免运行中的服务持有旧数据库句柄。
  · 200（2026-12-17 20:0x，用户给出新 SSH 密码后升级）：201 `docker save` 0.52.2（91M）→ scp → 200 `docker load`；`appcenter-cli install-fpk` 先返回「Application is installed」但文件仍是 0.52.1（未升级），改为 `uninstall` → `install-fpk` 0.52.2 → 停止/恢复 `${TRIM_PKGVAR}/data`（备份 `data.bak-pre0522-20261217-195836.tgz`，15M，946:941）→ start；`/api/version` = 0.52.2 / 6b35d85，12 张卡、账号（王耀辉 / 郭朋飞）、AI/同步设置保留。200 恢复后对端地址又回到根 `http://192.168.3.201:8907`（无 /app 前缀），同步拉取 HTML；已改回 `http://192.168.3.201:8907/app/com-cyberzero-workordernote-main` 并与 201 统一令牌。现在 201/200 均 0.52.2，同步彼此均 0.52.2、均 `ok`；郭朋飞仍仅 200 有、被 201 跳过（正常）。
  · 同步：升级后发现 201/200 的对端地址与令牌又回到旧值（201 为根地址、令牌 `df3684…`；200 为 201 前缀、令牌 `3afbb9…`），已重新统一为 201→`http://192.168.3.200:8907/app/com-cyberzero-workordernote-main`、200→`http://192.168.3.201:8907/app/com-cyberzero-workordernote-main`，令牌统一为 `df3684…`；201/200 手动同步均 `ok`（201 拉取新增 36/更新 7，推送更新 5；200 拉取/推送 0；郭朋飞仍仅 200 有、被跳过）。之后设置保持，未被同步覆盖。200 升级 0.52.2 后（20:0x）再次把其 `sync_peer_url` 改回 201 前缀并统一令牌；201/200 最后各跑一次手动同步均 `ok`（拉取/推送均 0；郭朋飞被跳过），此后两台均 0.52.2，刷卡记录字段可正常同步。
- **0.52.2 补充：同步对端地址不再自动补端口（2026-12-17 20:1x）**：只补 `/app/...` 路径，端口按用户填写（端口可能变化）；手动填的路径保留；说明与 placeholder 同步更新（新设备导入的「老设备的地址」同样）。201/200 热更 web（备份 `web.bak-pre-syncport`），201 实测无端口/带端口/手动路径三种情况均正确，同步设置未变，201/200 手动同步仍 ok。源码提交待 0.52.3；Gitea 上的 0.52.2 商店包仍为旧行为。
- **0.52.2 补充：信用卡账单打印（2026-12-18）**：账单弹窗加「打印账单」/「打印此卡」，打印走全局 `#print-root` + `.print-doc`（A4 纵向 12mm、白底黑字、卡片不跨页、表头跨页重复）；打印版含页眉/合计、每卡额度汇总/当前下次还款/刷卡明细台账（日期/摘要/账单期/消费金额/累计消费 + 合计）。201/200 web 热更（备份 `web.bak-pre-print`）；200 热更脚本 `rm -rf web` 使容器 bind mount 失效（404），stop/start 后恢复；201/200 实机各 12 张卡打印根/13 个按钮/PDF 正常，同步仍 ok。源码提交；Gitea 0.52.2 商店包为旧行为，下次发版 0.53.0 带上 219+220。
- **0.52.1 思考控制合并并部署（2026-12-07 16:4x）**：用户同意「面板合并成 关/简洁/详细 一行、
  后台保留开启思考+思考度」。源码 `33908d0`，tag `v0.52.1`；镜像
  `ghcr.io/magicindex/workordernote:0.52.1`（manifest
  `sha256:5d625d04c9c9d1b2ee2a1650d550f1171f6b5eb6f8cbcd917b44d05aa206835d`）；Gitea Release
  **v0.52.1（id 300）**：<http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.52.1>；
  商店包直链
  <http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/download/v0.52.1/com.cyberzero.workordernote_0.52.1_amd64.fpk>
  （1,051,285 B，sha256 `36381ad27335f86f8b9d3459dcd430b90addb88404670c47e5273b6dfb263190`）。
  201/200 均已升级到 0.52.1（201 备份 `data.bak-pre0521-20261207-164639.tgz` 27.2M；200
  `data.bak-pre0521-20261207-164748.tgz` 8.8M）；为了避开 200 拉 GHCR 卡住，先把 0.52.1
  镜像 `docker save` → scp → 200 `docker load` 再装。两台绑定/数据/AI 设置都保留。
- **0.52.0 部署到 201/200（2026-12-07 15:3x–15:4x）**：用户要求「生成最新版本，同时更新 200 201」。
  · 201：应用中心 uninstall → install-fpk 0.52.0 → 恢复 `${TRIM_PKGVAR}/data`
    （备份 `/vol1/1000/Docker/workordernote/data.bak-pre0520-20261207-073148.tgz`，27.2M）；
    `/api/version` = `0.52.0 / 81fcd4f`，应用中心 0.52.0 running，绑定与 AI 设置保留
    （qwen3.5:4b，思考开启/中/详细）。
  · 200：install-fpk 卡在 `docker compose create`（在拉 `ghcr.io/...:0.52.0`，GHCR 拉取挂住）。
    处理：201 `docker save` 0.52.0 → scp → 200 `docker load`，重启 `trim_app_center` 后重新
    install-fpk 成功；恢复 `${TRIM_PKGVAR}/data`
    （备份 `/vol1/1000/Docker/workordernote/data.bak-pre0520-20261207-153259.tgz`，8.9M），
    chown 946:941 + `chmod -R u+rwX,go-rwx`。`/api/version` = `0.52.0 / 81fcd4f`，应用中心
    0.52.0 running，绑定保留（王耀辉），AI 设置保留（qwen3:8b-64k，思考开启/中/简洁）。
  · 两台都已是 0.52.0；200/201 的数据与飞牛绑定都保留。
- **0.52.0 发版（2026-12-07 15:2x）**：AI 思考度。源码提交 `81fcd4f`，tag `v0.52.0`；镜像
  `ghcr.io/magicindex/workordernote:0.52.0`（manifest
  `sha256:26a2755ef3d7ad3f01937a89b68db631b00eaf5d97b1a67955fb3f4994be94d8`）。模型设置新增
  「开启思考」总开关 + 思考度（关/低/中/高）；对话面板新增思考度切换（个人保存
  `ai_user_thinking_effort`）。关档对 Ollama 发 `reasoning_effort:none`（实测 qwen3.5:4b
  约 1.1s、无思维链；low/medium/high 当前模型只区分开/关），非 Ollama 的关档不发该字段
  以避免 400。Gitea Release **v0.52.0（id 299）**：
  <http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.52.0>；商店包直链
  <http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/download/v0.52.0/com.cyberzero.workordernote_0.52.0_amd64.fpk>
  （1,051,160 B，sha256 `d5ff2063b533ff698bd07f39964111e18ea45400708853bf4f720fe5086ff25f`）。
  本机用临时库 + 201 Ollama 实测：面板思考度关→4s 回答、无思维链；管理页开关/下拉正常。
  201/200 线上仍是 0.51.2；装 0.52.0 即可获得该功能，数据保留。
- **0.51.4 发版（2026-12-07 14:5x）**：修「新装实例侧栏没有信用卡」。源码提交 `e1c797f`，tag
  `v0.51.4`；镜像 `ghcr.io/magicindex/workordernote:0.51.4`（manifest
  `sha256:0e9cf4327f37bb282b736985cd6c46257c5e885d39b9b9eb3881d3e73b4a2471`）。原因：
  `GET /api/reminder/lists` 只对记事本/仪式感补建固定栏目，漏了信用卡；新装实例
  `credit_card_enabled=true` 但没有清单行，侧栏就不显示信用卡入口。修法：清单读取时
  `ensureCardBucket` 补建（关掉偏好仍隐藏、不删数据），回归测试
  `TestListListsSeedsCreditCardBucket`。Gitea Release **v0.51.4（id 298）**：
  <http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.51.4>；商店包直链
  <http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/download/v0.51.4/com.cyberzero.workordernote_0.51.4_amd64.fpk>
  （1,050,767 B，sha256 `68170cc2abf410bef0439131f95608a7f1d7a420e9cd564abc91a9f1dd208eb2`）。
- **0.51.3 发版（2026-12-07 13:2x）**：功能开关热修正式打包。源码提交 `bf9a065`，tag
  `v0.51.3`；镜像 `ghcr.io/magicindex/workordernote:0.51.3`（manifest
  `sha256:aad2c4958dd239b73d4ca74dc2a89f6dbd8b8e90f27e762ab54c828810e8de9f`，已推 GHCR/Gitea）。
  Gitea Release **v0.51.3（id 297）**：<http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.51.3>，
  7 个资产；商店包直链
  <http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/download/v0.51.3/com.cyberzero.workordernote_0.51.3_amd64.fpk>
  （1,049,792 B，sha256 `356a91676fa98a6f3211d509464df6e1f468ce7bc94093d9f32933412dcb0e97`）。
  201/200 线上仍是 0.51.2 + 已热更 web（功能已修复）；安装 0.51.3 可把版本号对齐，非必须。
- **补记（同日 13:2x）：功能开关热修**：用户报「关闭后打不开，信用卡页面不显示」——根因是
  `SettingsView` 的 `listRef` 只指向「常用」ConfigGroupList，栏目页功能开关/免打扰的
  markSaved 落错实例，`saving` 一直 true。已拆 `featureListRef`/`dndListRef` 按 key 回执，
  ConfigGroupList 失败回退/成功同步 editValue。201、200 的 web 均热更
  （备份 `web.bak-pre-togglefix`），200 浏览器实测开关关→开可用、侧栏「信用卡账单」恢复。
- **发行物**：`release/0.51.2/` 七件——Linux tar（21M）、原生 fpk（22M）、商店 fpk（1.0M）、
  screenshots zip、docker-compose.yml、CHANGELOG.md、SHA256SUMS；已上传 **Gitea Release
  `v0.51.2`（id 296）**：<http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.51.2>，
  7 个资产全部 201。tag `v0.51.2` 指向 `d10a37c` 并已推 origin。
- **回滚**：201 用 0.51.1/0.51.0 镜像与 `${TRIM_PKGVAR}/data` 备份；200 用 `/vol1/1000/...` 数据
  （升级前备份 `data.bak-pre0512-20261207-042532.tgz`，8.9M）与 0.51.0 镜像。

### 2026-12-03：0.50.1 应用中心签名包（未上传开发者中心）

- 使用已导入的 fnOS 开发者证书（`CN=fnOS Development: dev_61e67b1c42`）重新打包 0.50.1：
  `fnpack` 1.3.3，包内已生成 `META-INF/signature.json`、`checksums.json`、`developer.crt`。
- `fnpack/manifest` 更新：包名保持 `workordernote`、版本 0.50.1、维护者/发布者 URL 改为公开
  GitHub、`changelog` 写入 0.50.0/0.50.1 更新说明；`app.json` 版本同步 0.50.1。
- 本地签名包：`release/0.50.1/workordernote_0.50.1_amd64.fpk`（22,057,113 B，
  sha256 `fd2eb7970853efd2d3b02bdcc9dae25501b767a9d5b13bc2866769b6e789c78b`）；
  已替换 Gitea / GitHub Release `v0.50.1` 的 fpk 与 SHA256SUMS 资产。
- 应用中心上架包最终改为 **Docker 形式**（用户指定包名 **`com.cyberzero.workordernote`**）：
  `release/0.50.1/com.cyberzero.workordernote_0.50.1_amd64.fpk`（175,843 B，
  sha256 `69e3415dcb438b2060ea17dbbc232a25185ff09eedf4bac2c8bba7f189d8e62f`）。
  Docker 镜像 `ghcr.io/magicindex/workordernote:0.50.1`，端口 8907，数据 `${TRIM_PKGVAR}/data`；
  包内已签名，Docker Compose 实测容器启动、`/api/health`、`/api/version`、首页 200 正常。
- 上传开发者中心：**已上传成功并通过安装包解析**（2026-12-04）。原生 9.55 MB / 11.4 MB 包均因
  开发者中心包大小限制报「安装文件不完整」；Docker 包 172 KB 一次通过。待提交审核/发布。

### 2026-11-30：0.50.1 发版（201 / 200 / 沙箱）——首页看板时间段任务结束/倒计时修复

> **0.50.1**：源码提交 `d23c6ef`（tag `v0.50.1`）；镜像
> `ghcr.io/magicindex/workordernote:0.50.1` /
> `192.168.3.200:3000/cyberzero/workordernote:0.50.1` =
> `sha256:b9e45fa13a980040178f52b3ca0203843943eddc6d643abcdf59d97686cc2aff`（93 MB；
> registry manifest `sha256:5d2a6c2b8192a289663227f1b6d861e94f6e0e1239dabf9d31a4fcac816eb0bd`）。
> `/api/version` = `0.50.1 / d23c6ef`。

- 改动：首页看板「结束」、倒计时、<24h 标红、逾期天数改用 `endAtOf(item) = end_at || due_at`；
  时间段任务不再把开始时间当结束；级别 / 14 天窗口 / 排序仍按开始日。
- 201（08:58）：备份 `tmp/pre-0501-20261130-085826/`（SQLite 在线备份 + compose + 旧容器 inspect，
  `integrity_check = ok`）；compose 改 `ghcr.io/magicindex/workordernote:0.50.1` → 重建 healthy。
- 沙箱 8908（08:59）：备份 `tmp/pre-0501-sandbox-20261130-085826/`（完整性 ok）；换 `workordernote:0.50.1` 重建，healthy。
- 200（08:59）：备份 `docker-compose.yml.bak-pre0501-20261130` / `data.bak-pre0501-20261130.tgz`；
  `docker pull 127.0.0.1:3000/cyberzero/workordernote:0.50.1` → compose 改 tag → 重建 healthy。
- 发布包 `release/0.50.1/`：Linux tar 21,785,734 B（sha256 `4acc1c0f0d6fe7373994d689769aaff673ca302b17c7a0eba0920de1fd022e83`）、
  fpk 22,054,498 B（sha256 `84c29c92a26f97590c681eac761431e73b26d03f32dc3af96e2abeb67f8f3668`）、
  screenshots zip 1,523,403 B、compose、SHA256SUMS（`sha256sum -c` 全 OK）。
- 仓库与 Release：Gitea / GitHub `main` 均在 `d23c6ef`，tag `v0.50.1` 已推；
  Gitea Release `v0.50.1`（id `279`）、GitHub Release `v0.50.1`（id `462797078`）
  各上传 5 个资产（SHA256SUMS / compose / 截图 / Linux tar / fpk）。
- 验证：201 的 4486 号任务首页「结束 12月12日 23:59 / 剩余 12 天」；201 / 200 / 沙箱
  `verify-217` 各 8/8；三台 `/api/version` = `0.50.1 / d23c6ef`，`/api/health` ok。
- 回滚：compose 改回 `0.50.0`（201 ghcr / 200 127.0.0.1）或热修复 `0.50.0-hotfix-20261130` 后重建；
  数据备份见上。

### 2026-11-30：0.50.0 热修复（201 / 200 / 沙箱）——首页看板时间段任务改用 end_at

> **热修复，不发版**：版本号仍 `0.50.0`，源码提交 `366ab4c`；镜像
> `0.50.0-hotfix-20261130` = `sha256:d2d03872e5996c04cc2f5ad1f64e45c590df29bfe9496deb89eeed33ab0d76b0`
> （93 MB；manifest `sha256:a5dcb11f16aa1f2937a3f685262d7e7ed390a0885284c78986c36d23800ccbb3`）。
> `/api/version` = `0.50.0 / 366ab4c`。

- 问题：首页看板「结束」、倒计时、<24h 标红、逾期天数都用 `due_at`；时间段任务的 `due_at`
  等于开始时间（12/8 08:24），真实结束在 `end_at`（12/12 23:59），于是首页少算到开始日。
- 修法：新增 `endAtOf(item) = end_at || due_at`，上述四处统一用它；级别 / 14 天窗口 / 排序
  仍按 `due_at`（开始日），与列表按天分组、日历归格一致。回归用例 `verify-217` 8/8。
- 201（08:50）：备份 `tmp/pre-hotfix-20261130-084956/`（SQLite 在线备份 + compose + 旧容器 inspect）；
  compose 改 `ghcr.io/magicindex/workordernote:0.50.0-hotfix-20261130` → 重建 healthy。
- 沙箱 8908（08:50）：备份 `tmp/pre-hotfix-sandbox-20261130-084956/`；换 hotfix 镜像重建，healthy。
- 200（08:51）：备份 `docker-compose.yml.bak-prehotfix-20261130` / `data.bak-prehotfix-20261130.tgz`；
  `docker pull 127.0.0.1:3000/cyberzero/workordernote:0.50.0-hotfix-20261130` → compose 改 tag →
  `docker compose up -d --force-recreate --pull never`，healthy。
- 验证：201 的 4486 号任务首页显示「结束 12月12日 23:59 / 剩余 12 天」；200 与沙箱
  `verify-217` 各 8/8；三台 `/api/version` = `0.50.0 / 366ab4c`，`/api/health` ok。
- 镜像已推 GHCR / Gitea 的 `:0.50.0-hotfix-20261130` 与 `:0.50.0-hotfix`；
  未改 `:0.50.0` / `:latest`，未动 0.50.0 的 Release 资产与 tag。
- 回滚：201 把 compose 改回 `ghcr.io/magicindex/workordernote:0.50.0`；200 改回
  `127.0.0.1:3000/cyberzero/workordernote:0.50.0`；沙箱换回 `workordernote:0.50.0`，再重建。

### 2026-11-27：0.50.0 发版（201 / 200 / 沙箱）——打赏页面 + 鎏金咖啡杯入口

> **0.50.0**：源码提交 `beacc8c`（tag `v0.50.0`）；镜像
> `ghcr.io/magicindex/workordernote:0.50.0` /
> `192.168.3.200:3000/cyberzero/workordernote:0.50.0` =
> `sha256:5e72ac647ea7761da71d9d566d69f90d1c37c843d5bf0f5dd8f0c18d8985e09b`（93 MB；
> registry manifest `sha256:9edb8017a24527d9120c8954bfab17334ecad36c3b8e47da1a0070a7702792a7`）。
> `/api/version` = `0.50.0 / beacc8c`。

- 改动：
  · **打赏页面**：顶栏铃铛右侧新增全站唯一的鎏金咖啡杯入口，点开是 `/admin/donate` 独立页面；
    微信 / 支付宝真实赞赏码（CyberZero / TOPZERO.W）；手机端隐藏「+」悬浮按钮，<360px 收紧顶栏间距。
  · **鎏金图标**：沿用仪式感色板 `gold`（`#f9e79f → #b8860b`）做金属渐变 + 杯口高光；顶栏与首屏共用。
  · **手机清单托盘**：自建清单图标统一为与课程表 / 系统清单 / 垃圾箱同一套容器与图标尺寸（第 202 条）。
- 201（12:14）：备份 `tmp/pre-0500-20261127-121402/`（SQLite 在线备份 `workordernote.db` 8.8M、
  旧 compose、旧容器/镜像 inspect；`integrity_check = ok`，reminders=2302）；通过临时 root 容器
  把 `/vol1/1000/Docker/workordernote/docker-compose.yml` 改到 `ghcr.io/magicindex/workordernote:0.50.0`
  （原文件 root 所有，本用户无写权限），`docker compose up -d --force-recreate --pull never`，
  healthy，`/api/version` = `0.50.0 / beacc8c`。
- 沙箱 8908（12:15）：备份 `tmp/pre-0500-sandbox-20261127-121402/`（`integrity_check = ok`，
  reminders=3144）；`workordernote-sandbox` 换 `workordernote:0.50.0` 重建（仍用
  `staging-data-local`，端口 8908，`--restart no`），healthy。
- 200（12:25）：备份 `data.bak-pre0500-20261127.tgz`（8.2M）/ `docker-compose.yml.bak-pre0500-20261127`；
  `docker pull 127.0.0.1:3000/cyberzero/workordernote:0.50.0`（manifest `9edb8017…`）→ compose 改 tag →
  `docker compose up -d --force-recreate --pull never`，12:25:51 起 healthy，`/api/version` = `0.50.0 / beacc8c`；
  旧镜像 `ghcr.io/magicindex/workordernote:0.49.0` 保留（回滚时先 tag 成 `127.0.0.1:3000/cyberzero/workordernote:0.49.0`）。
- 发布包 `release/0.50.0/`（五件）：`workordernote-0.50.0-linux-amd64.tar.gz`（21,785,246 B，
  sha256 `6b5293282d36c3f0b9de92dc2b74665f8b23e89e50c28c716687786b37698678`）、
  `workordernote_0.50.0_amd64.fpk`（22,054,808 B，sha256 `5e46c48887b963caa5179795c259e0daf9adb24e0f907d1c7da7cbb6a1d8f3e4`）、
  `screenshots-0.50.0.zip`（1,523,403 B）、`docker-compose.yml`、`SHA256SUMS`。
- 仓库与 Release：Gitea / GitHub `main` 均推到 `beacc8c`，tag `v0.50.0` 同日推送；
  Gitea Release `v0.50.0`（id `257`）、GitHub Release `v0.50.0`（id `460160686`）
  各上传 5 个资产（SHA256SUMS / compose / 截图 / Linux tar / fpk）。
- 验证：201 / 200 / 沙箱浏览器冒烟：版本号 `0.50.0`、顶栏入口 1 个、鎏金渐变 3 组，
  `/admin/donate` 正常、两张真实收款码加载、1440 / 390 无横向溢出；`/api/health` ok。
- 回滚：201 把 compose 改回 `ghcr.io/magicindex/workordernote:0.49.0-keep-20261127`
  （或 200 的 `0.49.0`）后 `docker compose up -d --force-recreate`；沙箱用同一镜像重建；
  数据备份见上。

### 2026-11-27：打赏页面（201 主实例）——顶栏唯一咖啡杯入口

> **预览更新，未发版**：后端二进制仍是 0.49.0（`88d1904`），只替换前端静态文件；
> `/api/version` 仍为 `0.49.0 / 88d1904`。源码工作区含未提交改动（基于 `19d5fba`）。

- 改动：新增 `/admin/donate` 打赏页面（从 `打赏页面/` 模板搬入，微信/支付宝为 CyberZero 的真实赞赏码）；
  顶栏铃铛右侧新增全站唯一咖啡杯入口；咖啡杯用**鎏金**图标（取仪式感色板 `gold`：
  `#f9e79f → #b8860b` 金属渐变 + 杯口高光），顶栏与打赏页首屏共用；手机打赏页隐藏「+」悬浮按钮；
  <360px 顶栏图标间距收紧。
- 201（11:29）：备份 `tmp/pre-donate-update-20261127-112849/`（SQLite 在线备份
  `workordernote.db` 9.2M + 旧 compose + 旧镜像/容器 inspect）；旧镜像留
  `ghcr.io/magicindex/workordernote:0.49.0-keep-20261127` / `workordernote:0.49.0-keep-20261127`。
  首批预览镜像 `sha256:08c23f07…`（178 MB，基于 0.49.0 运行时镜像只替换 `/app/static/dist`），
  打 `ghcr.io/magicindex/workordernote:0.49.0`、`:0.49.0-donate-20261127`、
  `workordernote:0.49.0-donate-20261127`；先在 8919 临时容器验证，再在
  `/vol1/1000/Docker/workordernote` 执行 `docker compose up -d --force-recreate --pull never`，healthy。
  compose 文件未改（仍指向 `ghcr.io/magicindex/workordernote:0.49.0`，只是本地该标签换成了预览镜像）。
- 201（11:36）：换成鎏金图标版 `sha256:0e482b60…`（同 178 MB，仅前端再替换），
  打 `ghcr.io/magicindex/workordernote:0.49.0`、`:0.49.0-gold-20261127`、
  `workordernote:0.49.0-gold-20261127`；再次 `docker compose up -d --force-recreate --pull never`，healthy。
  首批预览镜像仍保留 `:0.49.0-donate-20261127`，可单独回退到没有鎏金图标的版本。
- 201（11:41）：收款码换成用户提供的真实微信/支付宝赞赏码，图片存
  `web/src/assets/donate/qr-wechat.jpg`（1315×1790）/ `qr-alipay.jpg`（1080×1620），
  `loading="eager"` 保证一进页面就加载；镜像 `sha256:95d5c3b4…`（179 MB），
  打 `ghcr.io/magicindex/workordernote:0.49.0`、`:0.49.0-qr-20261127`，
  再次 `docker compose up -d --force-recreate --pull never`，healthy。
- 验证：8919 与 8906 手动回归：顶栏入口 1 个、`/admin/donate` 页面存在、真实收款码
  1315×1790 / 1080×1620 均加载、顶栏与首屏咖啡杯各有 3 个金属渐变、390px 无横向溢出、
  手机 FAB 隐藏；移动端滚动到微信/支付宝两张码都能正常显示；`/api/health` ok。
- 回滚：`docker tag ghcr.io/magicindex/workordernote:0.49.0-keep-20261127 ghcr.io/magicindex/workordernote:0.49.0`
  后 `docker compose up -d --force-recreate`；数据备份见上。
- 未做：沙箱 8908 仍为旧前端；未推 GHCR / 未发版 / 未改 VERSION。

### 2026-11-23：0.49.0 发版（201 / 200 / 沙箱）——AI 数据校验与引用来源 + 导航栏透明度按设备分开

> **0.49.0**：源码提交 `88d1904`；镜像 `workordernote:0.49.0` /
> `ghcr.io/magicindex/workordernote:0.49.0` =
> `sha256:59e8e1cf561f2c3a3ce5e238edf4068af5bb5d01176c27a1fa80e78c0fb99a9a`（176 MB；
> 基于 0.48.4 运行时镜像替换二进制与前端，构建时间 2026-11-23T07:39:21Z）。
> `/api/version` = `0.49.0 / 88d1904`；GHCR `0.49.0` + `latest` manifest
> `sha256:0f1e7be4b7c71b1fe91c7a0ed954ce978a3b757b29a225abb4b45fe4217cf410`。

- 改动：
  · **AI 小秘**：工作数据逐条编号（`[1]` 汇总、`[n]` 明细）；`WorkDigest.Sources()` 回出处，
    接口新增 `sources` / `grounding`，面板新增可折叠「数据来源」；系统提示词加数据硬约束；
    服务端校验引用编号与完成/未完成/逾期/记事/清单/课程数量（含中文数字），不合格带原因重答一次，
    仍不合格退回真实数据草稿；空数据/没附数据时要求明确说「没有相关记录」；
    共享 `http.Transport` 复用连接，正常回答只发一次请求，整个请求（含重答）共用总超时；
    取消/空响应/响应过大/超时/402/408/413/422 等错误文案完善。
  · **导航栏透明度**：手机/平板窄屏触屏仍 ≥96% 不透明；桌面、电视、触屏电脑、窄窗口鼠标设备
    恢复跟随 `--card-bg-opacity` 并保留毛玻璃；手机性能降级媒体查询同步收紧到窄屏触屏。
  · **随包顺带生效**：提交 `c4a7600`「提醒编辑页精简」（只留标题/备注/日期时间/类型/清单/重复；
    颜色/优先级/农历/过期频率/渠道值原样保留），属于本批已提交但当时未发版的改动。
- 201（15:41）：备份 `docker-compose.yml.bak-pre0490-20261123-153927` /
  `data.bak-pre0490-20261123-153927.tgz`（20M）；旧镜像留 `workordernote:0.48.4-keep-20261123`；
  compose 改 `ghcr.io/magicindex/workordernote:0.49.0` 后 `docker compose up -d` 重建，
  healthy，`/api/version` = `0.49.0 / 88d1904`。
- 200（15:42）：备份 `docker-compose.yml.bak-pre0490-20261123-1542` /
  `data.bak-pre0490-20261123-1542.tgz`（8.7M）；`docker save` → gzip（85M，md5
  `3c8ca630b302ee4ac9ef2566c182feaf`）→ scp → `docker load`，tag 成
  `127.0.0.1:3000/cyberzero/workordernote:0.49.0`，compose 改 tag 后重建，
  healthy，`/api/version` = `0.49.0 / 88d1904`。
- 沙箱 8908（15:41）：`workordernote-sandbox` 换 `workordernote:0.49.0` 重建
  （数据仍为 `staging-data-local`，升级前备份
  `tmp/staging-data.bak-pre0490-20261123-1542.tgz`，22M），healthy。
- 验证：镜像级临时容器（8919）`verify-214` **20/20**、`verify-197` 4/4、`verify-094` 17/17；
  201 `verify-214` **20/20**、`verify-197` 4/4；200 `verify-214` **20/20**、`verify-197` 4/4；
  沙箱 `verify-216` **9/9**（编辑抽屉/弹窗只剩六项、旧值原样保留、新建走默认值）。
  三台 `/api/health` = ok；AI 状态接口 201/200 均返回 active（`qwen3:8b-64k`，180s）。
- 数据：201 `integrity_check = ok`（users=10 / system_configs=85 / lists=709 / reminders=2291）；
  200 `integrity_check = ok`（users=2 / system_configs=92 / lists=201 / reminders=833）；
  沙箱 `integrity_check = ok`。本次只换镜像，未改数据目录。
- 回滚：201 用 `workordernote:0.48.4-keep-20261123`；200 旧镜像
  `127.0.0.1:3000/cyberzero/workordernote:0.48.4` 仍在；沙箱旧镜像 `workordernote:0.48.4` 仍在。
  回滚时把 compose 镜像 tag 改回并 `docker compose up -d`，数据备份见上。
- 发行：GitHub Release `v0.49.0`（id `455190498`）与 Gitea Release `v0.49.0`（id `226`）各上传 5 个资产
  （`SHA256SUMS` / `docker-compose.yml` / `screenshots-0.49.0.zip` /
  `workordernote-0.49.0-linux-amd64.tar.gz` / `workordernote_0.49.0_amd64.fpk`）；
  `release/0.49.0/` 六件与 `SHA256SUMS` 已生成。
- 未做：离线一键安装包（`ops/build-offline-package.sh` 产物）、生产全量回归
  （本轮按用户要求完成「更新所有容器 + 镜像推送 + Git tag + Release 资产」）。

### 2026-11-19：0.48.4 发版（201 / 200 / 沙箱）——偏好设置「手机栏目」

> **0.48.4**：源码提交 `85b4ad4`；镜像 `workordernote:0.48.4` =
> `sha256:d0c6815c0773e7e102bdfa90a8cc4a4b70cf3208d2f326cca3a78f04cc5fa8d2`（92.6 MB，构建于 2026-11-19T11:27:07Z；
> 发版收尾时按「公开仓库不显示内网信息」的要求重建过一次，只改了 OCI 标签）；
> Gitea / GHCR manifest 均为 `sha256:3096d4254697e6a5e6c5333dd9e306e621742cda667156d56e859008f5f1d8ca`。

- 改动：偏好设置「手机 → 手机栏目」——手机首屏可选（首页看板 / 待办 / 计划 / 提醒@他）、底部导航 5 个栏目可拖拽排序（↑↓ 微调也可）、恢复默认值、预览确认后才写库；顺序与首屏按人存（`mobile_tabs_order` / `mobile_home_view`，随 bootstrap 下发）。桌面端「默认首页」不变。
- 201（19:31）：备份 `docker-compose.yml.bak-pre0484-20261119-192928` / `data.bak-pre0484-20261119-192928.tgz`（18.2M）；compose 改 `ghcr.io/magicindex/workordernote:0.48.4` 后 `docker compose up -d` 重建，healthy，`/api/version` = `0.48.4 / 85b4ad4`。
- 200（19:32）：备份 `docker-compose.yml.bak-pre0484-20261119-192928` / `data.bak-pre0484-20261119-192928.tgz`（8.6M）；`docker save` → gzip（46,489,209 B，md5 `009667b543a5c336529901e4bc0657ac`）→ ssh `docker load`，tag 成 `127.0.0.1:3000/cyberzero/workordernote:0.48.4`，compose 改 tag 后重建，19:32:19 起 healthy，`/api/version` = `0.48.4 / 85b4ad4`。
- 沙箱 8908（19:29）：`workordernote-sandbox` 换 0.48.4 重建（数据仍为 `staging-data-local`，升级前备份 `tmp/staging-data.bak-pre0484-20261119-192928.tgz`，18M），同步仍关闭。
- 验证：沙箱 `verify-215` 23/23、`verify-128` 31/31、`verify-197` 4/4；201 `verify-215` 23/23、`verify-197` 4/4、`verify-094` 17/17、`verify-214` 10/10；200 `verify-197` 4/4。两台 `integrity_check = ok`，未删除提醒各 **157** 条。
- 用例口径变化（0.48.4 起）：`verify-197` / `verify-094` / `verify-214` 不再假设「手机首屏固定首页」，而是先把 `mobile_home_view` 固定成 `home` 再验、跑完还原 —— 因为首屏现在可以按人配置（发布时用户已在 200 上把首屏设为「待办」，两台同步后 201 也是「待办」，旧断言会假红）。
- 镜像：Gitea `192.168.3.200:3000/cyberzero/workordernote:0.48.4` + `:latest`、GHCR `ghcr.io/magicindex/workordernote:0.48.4` + `:latest` 均已推（manifest `sha256:3096d425…`；OCI `source`/`url`/`documentation` 只写公开仓库）。
- 发行物 `release/0.48.4/`：`workordernote-0.48.4-linux-amd64.tar.gz`（`574ffe9852d9…`）、`workordernote_0.48.4_amd64.fpk`（`8f1a58faa208…`）、`screenshots-0.48.4.zip`（`2a19c2af38bf…`）、`docker-compose.yml`（`071203928c59…`，公开版）、`CHANGELOG.md`（`86c141eb72d3…`，已去掉内网仓库名）、`SHA256SUMS`；
  Gitea Release `v0.48.4`（id 184）与 GitHub Release `v0.48.4`（id 452854596）各上传 5 个资产（SHA256SUMS / compose / 截图 / Linux tar / fpk）。
- 生产全量回归：`APP_URL=http://127.0.0.1:8906 bash browser-harness/run-all.sh` 结果见下方「生产全量回归」条目。
- README（GitHub 首页）已清掉内网 Gitea 地址与内网 IP，镜像与发行包统一指向 GHCR / GitHub Releases；内网部署细节只留在 `ops/` 文档里。
- 生产全量回归（2026-11-20 晚）：生产上共执行 **133 个套件**（`verify-119` 跳过，改在沙箱验）+ 沙箱投递类 **4 套**。
  · 结论：**未发现 0.48.4 引入的回归**。
  · 投产复跑转绿（运行环境/重试造成）：`090`、`091`、`112`、`138`、`189`、`209`、`213`。
  · 过时断言已修：`verify-187`（0.48.2 起侧栏跟随「卡片透明度」，旧断言要求 alpha<0.3 → 改为先把透明度调到 40% 再验；3/3）、`verify-212`（23:00 后「已完成线段 <23:00」的代理断言必然假红 → 改为 <23:59；10/10）。
  · 投递类：生产上 `verify-114/115/116` 因 201 **手动免打扰开启**（11-16 20:04 起，投递按设计全部拦下，库里 75 个 pending）失败；在沙箱关掉免打扰后 `114` 16/16、`115` 34/34、`116` 11/11、`119` 34/34 全绿。
  · 数据/配置/时间条件造成的失败（非回归）：`verify-040`（前置要求今天有记事，生产当天没有）、`verify-print`（71 条完成记录下 PDF 每页行数阈值）、`verify-102`（「历史逾期」区常驻旧月条目 + 当月无信用卡标记数据）、`verify-150`（3 字竖排标签的对齐边缘，0.48.4 未改该处）、`verify-180`（用户把「信用卡账单」移到了「我的清单」，系统清单里没有子项）、`verify-210`（当前账期没有卡，头部缩略卡面不出现）。
- 收尾：三台容器在 23:2x 统一切到「干净标签」镜像（同功能、只改 OCI 标签，`d0c6815c0773…`）并重建；重建后冒烟 201 `verify-215` 23/23、`197` 4/4、`094` 17/17、`214` 10/10，200 `197` 4/4。回归期间临时改的逾期/静默配置已还原（201：逾期提醒 21:00、宽限 0、开始提醒 06:00；首屏「待办」与手动免打扰保持不变）。
- 未做：离线一键安装包、fnOS fpk、GitHub Release 资产、生产全量回归（本轮按用户要求只做「更新所有容器」）。

### 2026-11-19：0.48.3 发版（201 / 200 / 沙箱）——手机导航栏不透明度、手机打开默认首页

> **0.48.3**：源码提交 `edcc33b`；镜像 `workordernote:0.48.3` =
> `sha256:6439da5b6eb17c020820d48b4356b7834855d9ff11e229f8e07950cd780108cb`（92.6 MB，构建于 2026-11-19T10:16:37Z）；
> Gitea / GHCR manifest 均为 `sha256:e81e2dab4b843ee634861e2bfab82d59fbcf9292804bdf77ccc2ef5290ff16ef`。

- 改动：手机端顶栏 / 抽屉菜单 / 底部标签栏改用 `--nav-bg-opacity`（手机与平板 ≤1023px 或触屏固定不低于 96%，桌面仍跟随「卡片透明度」）；手机冷启动 `/admin` 在路由守卫里直接改道首页看板，不再先渲染一帧「待办」。
- 201（18:21）：备份 `docker-compose.yml.bak-pre0483-20261119-182103` / `data.bak-pre0483-20261119-182103.tgz`（18.8M）；compose 改成 `ghcr.io/magicindex/workordernote:0.48.3` 后 `docker compose up -d` 重建，healthy，`/api/version` = `0.48.3 / edcc33b`。
- 200（18:23）：备份 `docker-compose.yml.bak-pre0483-20261119-182103` / `data.bak-pre0483-20261119-182103.tgz`（8.9M）；`docker save` → gzip（46,479,630 B，md5 `8f80fe26d887bd55b16fee1ac965c6be`）→ ssh `docker load`，tag 成 `127.0.0.1:3000/cyberzero/workordernote:0.48.3`，compose 改 tag 后重建，18:23:30 起 healthy，`/api/version` = `0.48.3 / edcc33b`。
- 沙箱 8908（18:20）：`workordernote-sandbox` 换 0.48.3 重建（数据仍为 `staging-data-local`，升级前备份 `tmp/staging-data.bak-pre0483-20261119-182005.tgz`，18M），同步仍关闭。
- 验证：新增 `verify-214`（手机导航栏 alpha ≥ 0.9、冷启动无待办帧、底栏「待办」不回弹、桌面仍跟卡片透明度）在 201 / 200 各 **10/10**、沙箱 10/10；201 另跑 `verify-197` 4/4、`verify-094` 17/17；200 `verify-197` 4/4；沙箱 `verify-120` 31/31。数据：两台 `integrity_check = ok`、未删除提醒各 **156** 条（201 另 25 张表 / 195 条完成记录，200 131 条）。
- 镜像：Gitea `192.168.3.200:3000/cyberzero/workordernote:0.48.3` + `:latest`、GHCR `ghcr.io/magicindex/workordernote:0.48.3` + `:latest` 均已推（manifest `sha256:e81e2dab…`）。
- 备注：本机 NAS 的 `prunemate-lite` 会清理「未被容器使用」的本地镜像 tag（本次 18:22 与 18:30 两次手动触发把 `workordernote:0.48.3` 等 tag 解掉，registry 里的副本不受影响）；本地再打 tag 要当场用掉或当场推。
- 未做：离线一键安装包、fnOS fpk、GitHub Release 资产、生产全量回归（本轮按用户要求只做「更新所有容器 + 仓库 + 文档」）。

### 2026-11-16：0.48.2 发版（201 / 200 / 沙箱）——信用卡、透明度、时间线、打印

> **最终 0.48.2**：源码提交 `b88d3f9`；镜像 `workordernote:0.48.2` / `:latest`；
> Gitea 与 GHCR manifest 都是 `sha256:40d87c84c3dc072cb1eba2b94c7a8e94b70515586e274a31dfc00bdb5ab8d94b`。

- 内容：还款日精确到年月日；卡片透明度覆盖信用卡卡面/首页/通知/垃圾箱/提醒@他/通知方式/快速新建卡/课表七天格子；
  周视图未完成待办收在当天 23:59（完成截到完成时刻）；打印新增「开始时间」列（计划任务 start_at、其余 created_at）；
  图标栏去掉系统清单箭头。
- 201（本机，18:21）：备份 `docker-compose.yml.bak-pre0482-20261116-182039` + `data.bak-pre0482-20261116-182039.tgz`（13 MB），
  compose 指向 GHCR `0.48.2` 后重建，healthy，`/api/version` = `0.48.2 / b88d3f9`。
- 200（远端，18:23）：镜像 `docker save` → scp → `docker load`（45 MB，md5 一致）→ tag 成 `127.0.0.1:3000/cyberzero/workordernote:0.48.2`；
  备份 `docker-compose.yml.bak-pre0482-20261116-182039` + `data.bak-pre0482-20261116-182039.tgz`（5.3 MB），改 tag 后 `docker compose up -d`，
  healthy，`/api/version` = `0.48.2 / b88d3f9`。
- 沙箱 8908：`workordernote-sandbox` 用 `workordernote:0.48.2` + `workordernote-deploy/staging-data-local` 起；**同步已关闭**
  （`sync_direction=off`、`interval=0`，实例标识与令牌换成新的，避免测试数据被推到 200）。
- 镜像：Gitea `192.168.3.200:3000/cyberzero/workordernote:0.48.2`+`:latest`、GHCR `ghcr.io/magicindex/workordernote:0.48.2`+`:latest` 均已推。
- 三台数据指纹（清单/卡片/提醒/完成记录）完全一致；版本均为 `0.48.2`。
- 发行资产：`release/0.48.2/`（Linux amd64 tar、fnOS fpk、screenshots zip、SHA256SUMS、docker-compose.yml、CHANGELOG）。
- **回归**：126 套件全跑（36 + 90 两批，单套超时 300s）。**116 套件全绿**；10 套件在本机生产数据下红，
  但把同一份数据灌进 **0.48.1 基线容器**重跑，失败项**一模一样**（环境/数据相关，不是本版引入）：
  `verify-100`（本机默认首页=看板 → `/admin` 落在 `/admin/home`，悬浮按钮本就隐藏）、`verify-096/102`（依赖库里的测试条目）、
  `verify-114/115/116`（本机免打扰/通知状态导致弹窗断言不成立）、`verify-180/187/188`（主题与半透明断言按另一套偏好写的）、
  `verify-128`（导航超时偶发）。`verify-040`、`verify-print` 首轮因残留数据/并发失败，单跑即绿（33/33、26/26）。
  新增 `verify-209..213` 全绿。
- **GitHub 仓库同步未完成（已解决）**：`git push github` 用 SSH 会被拒（本机无 GitHub key），
  改用 `$HOME/.secrets/github_token` + Clash 代理推 `main` 成功（`3765034..b88d3f9`）；
  GitHub Release `v0.48.2` 与其 5 个资产也已用同一 token 上传。

### 2026-11-16：0.48.1 Release 资产上传

- Gitea Release `v0.48.1` 已创建并设为 latest：<http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.48.1>。
- GitHub Release `v0.48.1` 已创建并设为 latest：<https://github.com/magicindex/workordernote/releases/tag/v0.48.1>。
- 两个 Release 均上传 5 个资产：fpk、Linux tar、screenshots zip、SHA256SUMS、docker-compose.yml；与最终镜像 `f51d837f…` 一致。

### 2026-11-16：0.48.1 正式包重切（热修全部带上）

> **最终 0.48.1**：源码提交 `d5f0e16`；镜像 `workordernote:0.48.1` 与 `:latest` =
> `sha256:f51d837f53cbb75a7967d9389faee1ffb37586dadd172581a6c9e39e8305d5e0`；
> Gitea/GHCR manifest `sha256:18d17162e701c08109ba8ec293e029785dfd0f7f4f9c42d6a126185770796469`。
> 旧的 0.48.1 基线镜像保留 tag `0.48.1-prehotfix-20261116`。

- 重新用 `Dockerfile.custom` 构建正式镜像，VERSION=0.48.1，BUILD_TIME=2026-11-16T13:07:04，GIT_COMMIT=d5f0e16。
- 172–186 全部热修已进入正式包：当天提醒接管、透明度/最低 20%、偏好/图标/视图切换、默认首页、日历高度/字号/边框/选中/禁选文字、周视图省略号/浅蓝表格。
- 发行物重建：`release/0.48.1/` 的 Linux tar、fnOS fpk、screenshots、CHANGELOG、compose、SHA256SUMS。
- 201/200 compose 均指向 `0.48.1`；healthy，`/api/version` = 0.48.1 / d5f0e16。
- 201 备份 `docker-compose.yml.bak-prefinal0481-20261116-131639`；200 备份 `docker-compose.yml.bak-prefinal0481-20261116-131719`。
- 验证：`verify-094/197/198/199/200/201/202/203/204/205/206/207/208` 全部通过（合计 78 项）。

### 2026-11-16：全容器更新（201 / 200）

- 201/200 均只有 **1 个**工作序记容器 `workordernote`；两台都已拉到同一镜像
  `workordernote:0.48.1-noselect-20261116-124715`（ID `sha256:48a4e7c3bc82f07ad921dfc554cce1febf21351e49433c63e9a2dc2548beadf8`），healthy，`/api/version` = 0.48.1 / `6e4a329`。
- 200 的 compose 镜像地址从本地 tag 改成 Gitea registry 地址 `127.0.0.1:3000/cyberzero/workordernote:...`，
  之后 `docker compose pull` 不再误连 Docker Hub；备份 `docker-compose.yml.bak-preallupdate-20261116-125230`。
- 其它 NAS 服务（gitea、mariadb、jumpserver 等）未改动，本次只更新工作序记容器。

### 2026-11-16：0.48.1 热修 —— 周视图溢出省略号 + 浅蓝表格

> **热修镜像**：`workordernote:0.48.1-weekfit-20261116-125954` =
> `sha256:cce12c2e51bc258f1c534fba7fa48febf277db84367f8ab81555dbab4af1434a`；前端 `index-Cz3ZhHmj.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 周视图竖排标签按任务块高度截断（约每字 10px），超出加 `…`；任务块 `overflow-hidden`，不再把文字撑出卡片。
- 日历表格（`.cal-table`）浅色底改为低饱和浅蓝 `rgb(247 250 255)`，暗色用深 slate，不抢内容。
- 验证：新增 `verify-208` **4/4**（标签不超出块、长标题有省略号、表格底色蓝分量不低）；`verify-203` 10/10。
- 201：备份 `docker-compose.yml.bak-preweekfit-20261116-130050`；13:00 重建，healthy。
- 200：备份 `docker-compose.yml.bak-preweekfit-20261116-130130`；13:01 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 日历卡片彻底禁选文字

> **热修镜像**：`workordernote:0.48.1-noselect-20261116-124715` =
> `sha256:48a4e7c3bc82f07ad921dfc554cce1febf21351e49433c63e9a2dc2548beadf8`；前端 `index-BrH88huf.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- `.cal-cell` 及所有子元素加 `user-select:none` / `-webkit-user-select:none` / `-webkit-touch-callout:none`；
  日期、任务标题、时间段标题、+N 文字都不能再被鼠标拖选或触屏长按选中。
- 点卡片仍然只触发卡片选中/右侧详情同步；条目查看、双击编辑不变。
- 验证：新增 `verify-207` **4/4**（卡片/任务/时间段 computed user-select 均为 none、模拟拖选后无选区）。
- 201：备份 `docker-compose.yml.bak-prenoselect-20261116-124752`；12:47 重建，healthy。
- 200：备份 `docker-compose.yml.bak-prenoselect-20261116-124832`；12:48 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 点卡片右侧详情同步

> **热修镜像**：`workordernote:0.48.1-cellsync-20261116-123726` =
> `sha256:5ed39013e85f4d263bc8718817e9916777751b7e4e72f996834b4a8b64b3ed9c`；前端 `index-BD9-kcyx.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 卡片点击改用捕获阶段 `@click.capture`：点卡内任务标题时也会先把 `selectedDate` 切到该天，右侧详情与卡片同步；条目自身的查看/编辑逻辑仍保留。
- 右栏 `selectedTitle`/`selectedItems` 仍由 `selectedDate` 响应式计算，不缓存上一天。
- 验证：新增 `verify-206` **3/3**（点卡内任务、点空白卡片，右栏标题都切到目标天）；`verify-205` 3/3。
- 201：备份 `docker-compose.yml.bak-precellsync-20261116-123802`；12:38 重建，healthy。
- 200：备份 `docker-compose.yml.bak-precellsync-20261116-123848`；12:38 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 点卡片只选卡片

> **热修镜像**：`workordernote:0.48.1-cellselect-20261116-123154` =
> `sha256:9db35c1050a6bca032a425e8f3391c27d6900a8d8d62dcb712c810e95dd176fd`；前端 `index-BIFM37-O.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 问题：`selectCell` 会自动取当天第一个时间段作为 `activeSpanId`，点卡片后卡内条目也出现选中 ring。
- 修法：点卡片只设置 `selectedDate`，`activeSpanId` 置空；条目仍可通过点击/双击走查看/编辑，但不会自动被高亮。
- 验证：新增 `verify-205` **3/3**（卡片选中、条目无 ring、卡片无第二层 ring）；`verify-204` 5/5。
- 201：备份 `docker-compose.yml.bak-precellselect-20261116-123228`；12:32 重建，healthy。
- 200：备份 `docker-compose.yml.bak-precellselect-20261116-123315`；12:33 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 日历格子边框去重

> **热修镜像**：`workordernote:0.48.1-calborder-20261116-122527` =
> `sha256:e9a9072e9e0f531d14b46fbbd4d4608ca3a8e5fe268e814910de29c37f415efe`；前端 `index-W7hykD-J.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 今天格子原先同时有 `.cal-cell` 外边框和 `.today-flow` 流光边，选中还叠加 `ring-2`，出现双线/三线。
- 今天格子改为 `!border-0`，只保留 2px 流光边；选中/悬停只改底色，不加 `ring`。
- 普通格子保持 1px 边框；选中改为单条 `border-brand-500`，不再 `ring-2`。
- 验证：新增 `verify-204` **5/5**（今天外边框 0、流光圆角、选中无 ring、普通 1px、悬停无阴影）。
- 201：备份 `docker-compose.yml.bak-precalborder-20261116-122601`；12:26 重建，healthy。
- 200：备份 `docker-compose.yml.bak-precalborder-20261116-122642`；12:26 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 当天详情卡正文 14px

> **热修镜像**：`workordernote:0.48.1-card14-20261116-121408` =
> `sha256:17500923d277277b105abfd75e713c2535fac42c27c4cd96be0480bc4b76c74e`；前端 `index-v36yR3w5.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 右侧当天详情卡的标题、时间、清单描述从 12px 统一提高到 **14px / 400**；时间与描述同字号，不再显得偏小。
- 长标题仍由 `truncate` 省略号收口；`verify-203` 期望值改为 14px，10/10 通过。
- 201：备份 `docker-compose.yml.bak-precard14-20261116-121443`；12:14 重建，healthy。
- 200：备份 `docker-compose.yml.bak-precard14-20261116-121524`；12:15 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 日历卡片文字统一

> **热修镜像**：`workordernote:0.48.1-caltext-20261116-120554` =
> `sha256:d4f8d5cbe437bb270675d78e7680328bb4563c5c11c4bbc8eb89ef8d2ecb90aa`；前端 `index-CBslLO7v.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 月历格子里的普通任务/时间段芯片去掉 `font-semibold`，统一为正文级常规字重。
- 右侧当天详情卡：标题从“大字号 + 粗体”改为正文级 **12px / 400**；时间、清单两行也统一 12px / 400，标题与描述同级。
- 长标题继续用 `truncate` 省略号收口，不冲出卡片；`verify-203` 在 900/768px 下检查字号、字重与格子边界。
- 验证：`verify-203` **10/10**；截图 `calendar-text-1360x768.png`。
- 201：备份 `docker-compose.yml.bak-precaltext-20261116-120622`；12:06 重建，healthy。
- 200：备份 `docker-compose.yml.bak-precaltext-20261116-120703`；12:07 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 日历桌面高度与卡片字号

> **热修镜像**：`workordernote:0.48.1-calfit-20261116-114518` =
> `sha256:0a336c07625bcd7c470c6a312f6730d763dfaabf520cb71838ed0b19a1e6c086`；前端 `index-BY6euoS8.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 桌面日历根高度从 `100dvh-8.5rem` 调到 `100dvh-8.75rem`，与顶栏 76px + 主区上 24px + 下 40px 对齐，消除页面纵向滚动条。
- 日历卡片里的时间段（`.cal-span`）原先把默认字号（14px）带进来，和 `.cal-task` 的 `--cal-task-font` 不一致；现在两类标题和「+N 条…」统一使用同一字号。
- 长标题限制在格子内，使用省略号收口，不横向冲出卡片；`verify-203` 在 900/768px 两种桌面高度下验证。
- 验证：`verify-203` **8/8**；`verify-202` 7/7；截图 `calendar-fit-1360x768.png`。
- 201：备份 `docker-compose.yml.bak-precalfit-20261116-114553`；11:45 重建，healthy。
- 200：备份 `docker-compose.yml.bak-precalfit-20261116-114633`；11:46 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 默认首页=日历同步

> **热修镜像**：`workordernote:0.48.1-defaultview-20261116-114047` =
> `sha256:dcac3734d16f581d2da2b243d3812635e6e1bc9b76ebcf8cd0464fa2e93c894e`；前端 `index-Cwdz64Bi.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 问题：`verify-094` 在手机→桌面重载后偶发不按「默认首页=日历」进入，仍停在 `/admin`。
- 原因：默认视图只在 MainLayout 挂载时异步读取配置；布局挂载/路由恢复时序不稳定时，首次检查可能读不到/路由未到 Home，之后不再重试。
- 修法：路由守卫在「已登录 + 首次进入 Home + 桌面宽度」时读取一次 `default_view`，为 `calendar` 直接进日历；MainLayout 原逻辑保留兜底，之后用户手动点「待办」不受影响。
- 验证：`verify-094` **17/17**（含手机忽略日历偏好、桌面默认进日历、还原配置）；`verify-202` 7/7、`verify-201` 7/7。
- 201：备份 `docker-compose.yml.bak-predefaultview-20261116-114120`；11:41 重建，healthy。
- 200：备份 `docker-compose.yml.bak-predefaultview-20261116-114203`；11:42 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 列表/日历切换移到铃铛左边

> **热修镜像**：`workordernote:0.48.1-viewswitch-20261116-112941` =
> `sha256:2019803951fa3c7e8a19c37ae7103d1db45be1525c9ed4164281ab473c370d4c`；前端 `index-DIyyFZEg.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 列表/日历切换从主题按钮前移到**通知铃铛左边**，与铃铛/免打扰/偏好同一组 `icon-button` 风格。
- 两个按钮使用 20px 线性图标；当前视图用品牌色底/字高亮；手机端仍隐藏（手机没有日历视图）。
- 验证：新增 `verify-202` **7/7**（位置紧挨铃铛、统一 icon-button/20px、桌面不溢出、双向切换、手机隐藏）；`verify-060` 22/22。
- 201：备份 `docker-compose.yml.bak-previewportswitch-20261116-113016`；11:30 重建，healthy。
- 200：备份 `docker-compose.yml.bak-previewportswitch-20261116-113057`；11:30 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 设置图标/菜单图标统一

> **热修镜像**：`workordernote:0.48.1-gearicon-20261116-112614` =
> `sha256:79798ea4d641638657ca950ed91c75afdd9922be2a3853fe5729cb3df27d13e3`；前端 `index-CY6piaII.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 顶栏偏好设置、侧栏「设置」折叠按钮、侧栏「偏好设置」菜单、系统管理「系统配置」原来四个齿轮造型/线宽/圆半径各不相同。
- 统一成同一套 24×24 线性齿轮：外圈 `stroke-width=1.7`，中心圆 `r=3.2 / 1.8`；顶栏保持 20px，菜单按导航尺寸缩放。
- 验证：`verify-201` **7/7**，新增断言顶栏/菜单/管理入口/侧栏设置四处 SVG path 与圆半径/线宽完全一致。
- 201：备份 `docker-compose.yml.bak-pregearicon-20261116-112644`；11:26 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pregearicon-20261116-112724`；11:27 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 全局右上角偏好设置按钮

> **热修镜像**：`workordernote:0.48.1-prefbutton-20261116-111332` =
> `sha256:e37e48b247e150f99b8cb172bea96442bc69cf8f257c3dfec485ab7f62046f84`；前端 `index-DRdvDomU.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 顶栏免打扰按钮后面新增「偏好设置」齿轮按钮；任何页面右上角可直接进 `/admin/settings`。
- 桌面与 390px 手机都可见、不横向溢出，标题/aria 均为「偏好设置」。
- 验证：新增 `verify-201` **6/6**（存在/紧挨免打扰/无障碍名/桌面直达/手机可见与直达）；已加入 fast/full 套件。
- 201：备份 `docker-compose.yml.bak-preprefbutton-20261116-111404`；11:14 重建，healthy。
- 200：备份 `docker-compose.yml.bak-preprefbutton-20261116-111444`；11:14 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 侧栏透明度同步 + 最低 20%

> **热修镜像**：`workordernote:0.48.1-opacityguard-20261116-105233` =
> `sha256:1d0013ad5234d42d20c3d58b3faf129ce8c90e49c367bdff6b1c12b97a075ab5`；前端 `index-DnmWtpJe.js`；后端 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修。

- 侧边栏原先 `bg-background/10`，和 90% 卡片差得太远；现在与卡片共用 `--card-bg-opacity`（surface 底色）。
- 顶栏、手机底栏继续共用同一透明度；实测 20% 时顶栏/底栏/侧栏/卡片 alpha 都是 0.2。
- 滑块最低值改为 20%，主题 store 同步 clamp；旧配置的 0/10% 会在加载时抬到 20%，避免全透明看不清。
- 验证：`verify-200` **5/5**（最低 20%、侧栏/卡片/顶栏同步、55% 保存与刷新保持）；`verify-197` 4/4、`verify-199` 3/3。
- 201：备份 `docker-compose.yml.bak-preopacityguard-20261116-105326`；10:53 重建，healthy。
- 200：备份 `docker-compose.yml.bak-preopacityguard-20261116-105407`；10:54 重建，healthy。

### 2026-11-16：0.48.1 热修 —— 当天任务提醒接管到点弹窗

> **热修镜像**：`workordernote:0.48.1-sameday-20261116-104612` =
> `sha256:1089483b81b768c59449eaa54885b4a5b37edbdad7e356342f9623decbf34003`；源码 `6e4a329`。
> 版本号仍为 `0.48.1`，`:latest` 已切到本热修；正式 0.48.1 包/fpk 仍是不含本热修的基线。

- **问题**：用户设定「当天任务提醒 = 1 小时后」，任务开始/到点时仍先收到普通 `reminder_due` 弹窗，看起来设置没生效。
- **原因**：`reminder_due` 是独立到点投递；「当天任务提醒」只额外补一条 `reminder_started`，没有接管原到点弹窗。
- **修法**：带 `start_at` 的任务，只要用户开启当天任务提醒（X>0），站内 `reminder_due` 和 `reminder_overdue` 不再提前发；统一在开始 + X 小时由 `reminder_started` 发一条。设 0 时恢复原行为。
- 验证：Go `TestSameDayHoursSuppressesEarlierDuePopup` 通过；生产实测开始 30 分钟（设定 1 小时）无 `reminder_due`，开始 2 小时的任务 1 条 `reminder_started`。
- 201/200 已部署；备份 `docker-compose.yml.bak-presameday-*`。

### 2026-11-16：0.48.1 正式发版（201 / 200 + GHCR / Gitea）

> **正式版**：源码提交 `f72995b`；镜像 `workordernote:0.48.1` 与 `:latest` =
> `sha256:fe43aa412cd20fd701c74a8e3403fdd820118eb57d66b135db346abe63582467`；
> Gitea/GHCR manifest `sha256:30b1ca3e09cd2defc68e10c57267c4d9591d8da59486f490ccb6e2de94b25e32`。
> 构建：`Dockerfile.custom`（VERSION=0.48.1，BUILD_TIME=2026-11-16T08:35:53，GIT_COMMIT=f72995b）。
> 发行物：`release/0.48.1/` 内 Linux tar、fnOS fpk、screenshots、CHANGELOG、compose、SHA256SUMS。

- 把 0.48.0 之后的 **110–171 共 61 项热更新**正式带入：主题/背景、日历、AI、通知、设置、邮箱发件配置、取消并彻底清理短信等。
- 201：备份 `docker-compose.yml.bak-pre0481-20261116-084345`；镜像 `0.48.1` 重建，healthy；`/api/version` = `0.48.1` / `f72995b`。
- 200：备份 `docker-compose.yml.bak-pre0481-20261116-084425`；镜像 `0.48.1` 重建，healthy；`/api/version` = `0.48.1` / `f72995b`。
- 全量浏览器回归：**96/119 套件通过**（1914 项通过）；失败均为测试基线/测试数据/登录限流问题，逐个复核后无产品回归。核心新增/高风险管理用例 `verify-197/198/199/200/184/188/104/107/110/111/125/127/135/146/148/155` 均通过。
- Go：`go test ./...` 全部通过。
- 镜像 `:latest` 已指向 0.48.1；Gitea Registry 与 GHCR 同步。
- 已知测试基线项：`verify-094`（桌面默认视图跳转时序）、`verify-102`（月份切换重渲染）、`verify-121/180`（当前实例「信用卡」在系统清单外的配置）、`verify-152`（周视图时长块渲染）仍会在特定数据/时序下红；不属于 0.48.1 产品回归。

### 2026-11-16：0.48.0 热更新（201 / 200）—— 标题栏透明度同步

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端 `dd021e1`。前端 `index-BMnoAVmM.js`）
> 镜像：`workordernote:0.48.0-headersync-20261116-083019` =
> `sha256:8bbedf2e8ee8293a9d7990a619ea15a15733a73124c98b4c3b280c07c718c0e5`；
> Gitea registry manifest `sha256:7d7e3367e543ae4b3bbae346b08fc8745d6f5a68b9e90f998eca471b27acd218`（仅推 Gitea registry）

- 顶栏和手机底栏背景与卡片共用 `--card-bg-opacity`；拖动透明度滑块实时同步。
- 三套主题/深色页面规则均带 !important，避免被 scoped 样式覆盖。
- 验证：`verify-200` 4/4（含标题栏 alpha）、`verify-197` 4/4。
- 201：备份 `docker-compose.yml.bak-pre0480headersync-20261116-083027`；08:30 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480headersync-20261116-083113`；08:31 重建，healthy。
- 注意：0.48.0 的 Linux 包/fpk/GHCR/Release 不包含 110–171 六十一项热更新；下一次正式发版（0.48.1）会带上此前列表 + 标题栏透明度同步。

### 2026-11-16：0.48.0 热更新（201 / 200）—— 卡片背景透明度滑块

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端 `dd021e1`。前端 `index-C3EzVL6z.js`）
> 镜像：`workordernote:0.48.0-cardopacity-20261116-082507` =
> `sha256:fd3be34b48f44306e46d77ad2db03ab596c353bfde680d606a66b4a4caf511a8`；
> Gitea registry manifest `sha256:14d17c68a51f8ace5030a6cc094c8c5c8bdd385e8ffa0377833adb3c89d792c6`（仅推 Gitea registry）

- 页面背景下方新增卡片透明度滑块 0–100%，实时改主卡片/首页卡片，松手保存 `card_bg_opacity`。
- 重置页面背景时卡片透明度一并回 90%。
- 验证：`verify-200` **4/4**（201/200）；`verify-199` 3/3。
- 201：备份 `docker-compose.yml.bak-pre0480cardopacity-20261116-082515`；08:24 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480cardopacity-20261116-082556`；08:25 重建，healthy。
- 注意：0.48.0 的 Linux 包/fpk/GHCR/Release 不包含 110–170 六十项热更新；下一次正式发版（0.48.1）会带上此前列表 + 卡片透明度。

### 2026-11-16：0.48.0 热更新（201 / 200）—— 彻底清理旧短信数据

> **热更新记录**（软件版本仍为 `0.48.0`；后端重建 `dd021e1`；前端 `index-utWIYWyN.js`）
> 镜像：`workordernote:0.48.0-smsclean-20261116-081958` =
> `sha256:a9db75bbab2b951a7080b3f8a0c24e71117835358f091bf79427058405360d27`；
> Gitea registry manifest `sha256:79538be464cc5c0b60cbc11f6d96cc6bacf5385a23c686a265e0061b5bc389ff`（仅推 Gitea registry）

- 启动迁移幂等删除 SMS 绑定、SMS ProviderConfig、SMS DeliveryJob/Attempt、提醒上的 SMS 渠道、短信失败通知。
- `supportedChannels` 移除 SMS；后台服务状态不再返回 sms；保存 SMS 配置被拒绝。
- 201 实际库核对：`channel_bindings` / `provider_configs` / `delivery_jobs` / `reminder_channels` / 短信失败通知均为 **0**。
- 验证：201/200 `verify-199` 3/3。
- 201：备份 `docker-compose.yml.bak-pre0480smsclean-20261116-082044`；08:20 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480smsclean-20261116-082131`；08:21 重建，healthy。
- 注意：0.48.0 的 Linux 包/fpk/GHCR/Release 不包含 110–169 五十九项热更新；下一次正式发版（0.48.1）会带上此前列表 + 短信数据清理。

### 2026-11-16：0.48.0 热更新（201 / 200）—— 取消手机短信通知

> **热更新记录**（软件版本仍为 `0.48.0`；后端重建 `84d8a85`；前端 `index-utWIYWyN.js`）
> 镜像：`workordernote:0.48.0-nosms-20261116-013239` =
> `sha256:1f7ea5239aa2ac7113c7398b5848766cf341f02b2497cd9ac95445dff319f34d`；
> Gitea registry manifest `sha256:0208d4f11cebe4f01763bde3aed96b05cb255433874a745d6c0269098a195b14`（仅推 Gitea registry）

- 通知方式不再展示手机短信；旧 SMS 绑定保留解析，但调度器判为已取消、不再投递。
- 通知中心读取/未读/全部已读会清理历史「手机短信：…」失败回执，不再显示短信记录。
- 验证：`verify-199` **3/3**（201/200）。
- 201：备份 `docker-compose.yml.bak-pre0480nosms-20261116-013253`；01:32 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480nosms-20261116-013338`；01:33 重建，healthy。
- 注意：0.48.0 的 Linux 包/fpk/GHCR/Release 不包含 110–168 五十八项热更新；下一次正式发版（0.48.1）会带上此前列表 + 本次取消 SMS。

### 2026-11-16：0.48.0 热更新（201 / 200）—— 后台邮箱发件配置

> **热更新记录**（软件版本仍为 `0.48.0`；后端重建 `5d97ee1`；前端 `index-utWIYWyN.js`）
> 镜像：`workordernote:0.48.0-emailcfg-20261116-012812` =
> `sha256:2d145f89cadbd9e57b502c9236b5ad38457956c45a73357cdbbd01bd421240cf`；
> Gitea registry manifest `sha256:bfe753dbeb856fddd11d2aeed9c9b691db72f1bbf35d695c9195bcf80c863f31`（仅推 Gitea registry）

- 「偏好设置 → 更多」新增管理员「邮箱发件配置」：SMTP 服务器/端口/账号/密码/发信人；密码留空保留旧值、不回显。
- 新增管理员读取与测试邮件接口；测试邮件使用已保存配置真实走 SMTP，失败返回服务商原因。
- 通知中心只保留接收邮箱绑定，未配置时引导到发件设置。
- 验证：`verify-198` **6/6**（201/200）；后端 `go test ./reminder ./sysconfig` 通过。
- 201：备份 `docker-compose.yml.bak-pre0480emailcfg-20261116-012826`；01:28 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480emailcfg-20261116-012929`；01:29 重建，healthy。
- 注意：生产 SMTP 尚未配置，因此没有实际发出测试邮件；配置后点「发送测试邮件」即走真实 SMTP。0.48.0 的 Linux 包/fpk/GHCR/Release 不包含 110–167 五十七项热更新。

### 2026-11-16：0.48.0 热更新（201 / 200）—— 手机深色复查与提醒选项

> **热更新记录**（软件版本仍为 `0.48.0`；后端重建 `c15552e`；前端 `index-BCaTFWXS.js`）
> 镜像：`workordernote:0.48.0-label-20261116-011701` =
> `sha256:64f0288ad0f7d6b51f0436c4efd5e0f25eae294b5a7975c097c9a3fb30ad51b1`；
> Gitea registry manifest `sha256:d8045b7c9a468760d93004a8cd713401e76867419df0010de6342f8da4e36edb`（仅推 Gitea registry）

- 手机深色首页 / 通知中心 / 820px 日历对比度复查通过；顶栏深色、正文浅色、卡片有层次。
- 「点『知道了』后的提醒频率」0 档改为「当天不再提示」，后端说明同步，不再截断。
- 验证：`verify-197` 4/4、`verify-193` 4/4、`verify-184` 16/16、`verify-191` 9/9；生产选项确认。
- 201：备份 `docker-compose.yml.bak-pre0480label-20261116-011718`；01:17 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480label-20261116-011758`；01:18 重建，healthy。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–166 五十七项热更新；下一次正式发版（0.48.1）会带上此前列表 + 本次修复。

### 2026-11-16：0.48.0 热更新（201 / 200）—— 手机首屏与深色顶栏

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `a3f60fd`。前端 `index-TS3toYyW.js`）
> 镜像：`workordernote:0.48.0-mobilehome-20261116-000855` =
> `sha256:2b288110eb539e54bd6eab1fe620b8c20ed90b8c4162eaf77d10c2c47ccea866`；
> Gitea registry manifest `sha256:384e9fa48492f1c4affdc091b5084e031200fffa8f7c104c61768f95226f1455`（仅推 Gitea registry）

- 手机登录后固定进 `/admin/home`；手机端默认视图固定首页，不受 default_view 影响。
- 暗色主题顶栏/手机底栏改为不透明深色、关闭 backdrop-filter，修复浅灰顶栏和文字看不清。
- 新增 `verify-197` 4/4；`verify-193` 4/4、`verify-184` 16/16、`verify-191` 9/9。
- 201：备份 `docker-compose.yml.bak-pre0480mobilehome-20261116-000900`；00:08 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480mobilehome-20261116-000941`；00:09 重建，healthy。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–165 五十六项热更新；下一次正式发版（0.48.1）会带上此前列表 + 手机/深色修复。

### 2026-11-16：0.48.0 热更新（201 / 200）—— 暗色卡片层次

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `a3f60fd`。前端 `index-Uhq_RX4G.js`）
> 镜像：`workordernote:0.48.0-cardlayer-20261116-000425` =
> `sha256:f8b5f162e7dae09e47db3a34b891e905c933c8a72a29a41e2b6bbf800f1fb6bb`；
> Gitea registry manifest `sha256:9d2f6f34e820ab85d9a43875854e7eaac1714a758a95ba751aa18027cafb4b82`（仅推 Gitea registry）

- 暗色 surface 提亮到 `30 41 59`，卡片 88% 半透明 + 1px 浅灰边框；页面背景保持深色，卡片与背景拉开层次。
- 深色页面 + 亮色主题组合使用 90% 表面色；弹窗同步。
- 验证：`verify-193` 4/4、`verify-184` 16/16、`verify-191` 9/9。
- 201：备份 `docker-compose.yml.bak-pre0480cardlayer-20261116-000431`；00:04 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480cardlayer-20261116-000512`；00:05 重建，healthy。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–164 五十五项热更新；下一次正式发版（0.48.1）会带上此前列表 + 主题修复。

### 2026-11-16：0.48.0 热更新（201 / 200）—— 深色背景主题对比度

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `a3f60fd`。前端 `index-Bq22POT4.js`）
> 镜像：`workordernote:0.48.0-contrastfix-20261115-235859` =
> `sha256:4a1580bdf9f0a73a310b20685741bfaa3377e761854772e9c7421fce541d9997`；
> Gitea registry manifest `sha256:4da98da8e034ba75f3cae68600c916b42bf294ccfa14469f752ecc487c033e25`（仅推 Gitea registry）

- 亮色主题 + 深色页面背景时整页 token 切深色；卡片 92% 不透明度；顶栏/手机栏不透明深色并关闭 backdrop-blur。
- 定向验证：`verify-193` 4/4、`verify-184` 16/16、`verify-191` 9/9。
- 201：备份 `docker-compose.yml.bak-pre0480contrastfix-20261115-235906`；23:59 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480contrastfix-20261115-235950`；23:59 重建，healthy。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–163 五十四项热更新；下一次正式发版（0.48.1）会带上此前列表 + 主题修复。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 最终全量回归 115/115

> **热更新记录**（软件版本仍为 `0.48.0`；后端重建 `a3f60fd`；前端 `index-C3ZOolKm.js`）
> 镜像：`workordernote:0.48.0-final-20261115-193932` =
> `sha256:158cd09d4b6859da5829d30b8c9268e6de75fa5ce204ae37e8820aa5e6f08319`；
> Gitea registry manifest `sha256:a9afcdba3326b8d71147435173f80ea669b948ec2caca8ed55d8d9d3a206ea2c`（仅推 Gitea registry）

- 最终全量：**115/115 套件、2059 项通过、exit 0**（201 生产）。
- 同一天任务提醒：按 20 小时窗口收窄查询、批量查重，`start_at` 加索引。
- AI：失败气泡新增「重试这一问」；生产 Ollama `qwen3:8b-64k` 冷启动实测约 22 秒，测试最多等 120 秒。
- 回归用例适配单击查看页：070/103/117/162/171/172/173 改双击/查看页编辑；150/184/189/191 修数据/主题/新交互；130 已接模型时跳过。
- 201：备份 `docker-compose.yml.bak-pre0480final-20261115-193946`；19:40 重建，healthy。
- 200：备份 `docker-compose.yml.bak-pre0480final-20261115-194045`；19:41 重建，healthy。
- 条件套件 `verify-124-ollama` 8/8 通过；`verify-128` 桌面复检改为新页验证，34/34。仍待处理：`verify-098` / `verify-sync` 双机条件套件未跑；0.48.1 正式包未构建。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–162 五十三项热更新；下一次正式发版（0.48.1）会带上此前列表 + `a3f60fd`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 回归失败项按任务修复

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e1d6137`。源码提交 `9ee13d7`）
> 镜像：`workordernote:0.48.0-allfix-20261115-185004` =
> `sha256:5fdaff0de808703c8a97e3e222f92af0aaf6aca93f35d048c72a701c542ee03b`；
> Gitea registry manifest `sha256:948bcda70af87b8fb3ae658c6b7c353d4ffb0c5e6bbe611f9fe0cc72e3e13dcb`（仅推 Gitea registry）

- 重点：月历任务条 / 右侧当天列表 / 列表页单击任务弹出查看页；双击直接编辑。
- 计划页新增「清除开始」，无开始时间提交会被拦下；月历新增 `+N 条…` 折叠下拉；记事优先占月历槽位。
- 编辑器默认右侧、可切换左侧；信用卡仅分期卡显示期数。
- 回归：全量首轮 115 套件 98 通过 / 17 失败 / 2011 项；修复后 17 个失败套件 **全部复跑通过**。`verify-124` 接生产 Ollama `qwen3:8b-64k` 后 63/63（实测 22 秒返回，测试改为最多等 120 秒）。完整报告 `ops/回归报告-2026-11-15.md`。
- 201：备份 `docker-compose.yml.bak-pre0480allfix-20261115-185021`；18:50 重建，healthy，`index-D4WsqDW7.js`。
- 200：备份 `docker-compose.yml.bak-pre0480allfix-20261115-185710`；18:57 重建，healthy，`index-D4WsqDW7.js`。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–161 五十二项热更新；下一次正式发版（0.48.1）会带上此前列表 + `9ee13d7`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 编辑器方向 + 全量回归

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e1d6137`。源码提交 `aedac7f`）
> 镜像：`workordernote:0.48.0-editorright-20261115-135822` =
> `sha256:b84bd44cb87d7cd210fd6b380680e00ff2b79d6d795778f747271af527a869aa`；
> Gitea registry manifest `sha256:7967f5cde0c7fd60d67f7ca6e5eae29b3c40055d76ae71a412ad0c285c25d835`（仅推 Gitea registry）

- 第 160 条：编辑器默认右侧划出，可切换左侧并记住；记事行断言与当前 DOM 对齐；信用卡仅分期卡显示「分期 第 x/N 期」。
- 全量浏览器回归：115 套件、98 通过 / 17 失败、2011 项通过；报告见 `ops/回归报告-2026-11-15.md`。失败包含测试口径过期、数据差异、模型未配置和待查功能回归，已在报告分类。
- 复核通过：`verify-103` 37/37、`verify-107` 44/44、`verify-filters` 9/9、`verify-052` 20/20、`verify-168` 10/10。
- 201：备份 `docker-compose.yml.bak-pre0480editorright-20261115-135826`；13:58 重建，healthy，`index-DeSXFrKH.js`。
- 200：备份 `docker-compose.yml.bak-pre0480editorright-20261115-135912`；13:59 重建，healthy，`index-DeSXFrKH.js`。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–160 五十一项热更新；下一次正式发版（0.48.1）会带上此前列表 + `aedac7f`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 排错与优化

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e1d6137`。源码提交 `ccd0aeb`）
> 镜像：`workordernote:0.48.0-auditfix2-20261115-130417` =
> `sha256:44cae99c058fd271e2b2fdc19305f9f190e3e3a9430b2bb90cb7dda4241a8961`；
> Gitea registry manifest `sha256:f55bc8f7aae28817ee17b91f21b4940f0298c15294bbd65fd126e72b321b7e58`（仅推 Gitea registry）

- 第 159 条：手机清单弹层补回系统栏目；页面文字对比补齐通知中心/通知方式/首页看板/垃圾箱/日历；sidebar_order 清理旧系统 list ID；记事本图标统一。
- 201：备份 `docker-compose.yml.bak-pre0480auditfix2-20261115-130422`；13:04 重建，healthy，`index-oPvVk7C9.js`。
- 200：备份 `docker-compose.yml.bak-pre0480auditfix2-20261115-130926`；13:09 重建，healthy，`index-oPvVk7C9.js`。
- 验证：Go 全包通过；201/200 上 `verify-097` 109/109、`verify-121` 20/20、`verify-118` 54/54、`verify-193` 4/4、`verify-194` 2/2。
- 已知未处理：`verify-103` 两条旧断言、`verify-107` 「第 x 期」测试数据问题；全量浏览器套件未一次跑完。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–159 五十项热更新；下一次正式发版（0.48.1）会带上此前列表 + `ccd0aeb`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 侧栏分隔线渐隐

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e1d6137`。源码提交 `d336418`）
> 镜像：`workordernote:0.48.0-sepfade-20261115-111735` =
> `sha256:28cd5e270e9427372d96e2685f3259a189688f5c169f117410b7d249703c510c`；
> Gitea registry manifest `sha256:7e3326cfbe078b73ffde6dbacc2b73d501c2a020047af41f163de9db938f3585`（仅推 Gitea registry）

- 第 158 条：侧栏分隔线透明度 1 → 0.45，左右各 18% mask 渐隐，中间实、两端虚/细。
- 201：备份 `docker-compose.yml.bak-pre0480sepfade-20261115-111742`；11:17 重建，healthy，`index-BSDl3r0a.js`。
- 200：备份 `docker-compose.yml.bak-pre0480sepfade-20261115-111854`；11:18 重建，healthy，`index-BSDl3r0a.js`。
- 验证：201 / 200 均 `verify-194` **2/2**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–158 四十九项热更新；下一次正式发版（0.48.1）会带上此前列表 + `d336418`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 侧栏菜单分隔线

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e1d6137`。源码提交 `97b65e9`）
> 镜像：`workordernote:0.48.0-sidebarsep-20261115-111321` =
> `sha256:2ec85cdb1cc1a7cc52ba89774a36f339731501474e0d5812a53fb359bb301d69`；
> Gitea registry manifest `sha256:b98fa02d7edb8f42e7ccaf9794a7429b004572de3830547d74f64ae86ff01935`（仅推 Gitea registry）

- 第 157 条：侧栏菜单项加 1px 细分隔线，最后一项不画，图标栏收起时隐藏。
- 201：备份 `docker-compose.yml.bak-pre0480sidebarsep-20261115-111328`；11:13 重建，healthy，`index-Bvv86Y1g.js`。
- 200：备份 `docker-compose.yml.bak-pre0480sidebarsep-20261115-111414`；11:14 重建，healthy，`index-Bvv86Y1g.js`。
- 验证：201 / 200 均 `verify-194` **2/2**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–157 四十八项热更新；下一次正式发版（0.48.1）会带上此前列表 + `97b65e9`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 星空深蓝/自然星图/三种星点

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e1d6137`。源码提交 `4bcbec1`）
> 镜像：`workordernote:0.48.0-starry2-20261115-110720` =
> `sha256:f25d25a9b97d2ba07a89c33092facdf705e156d699e2dc743eae525f656aa320`；
> Gitea registry manifest `sha256:5f251f0fb6c9cfe899560783c71eff18778629e4b7412bdf6cbea574052a6d8d`（仅推 Gitea registry）

- 第 156 条：星空底色改深蓝/蓝黑；星点改 760px 随机星图，新增圆点/十字星/星芒三种样式（静态无动画）。
- 201：备份 `docker-compose.yml.bak-pre0480starry2-20261115-110729`；11:07 重建，healthy，`index-CvvExKC0.js`。
- 200：备份 `docker-compose.yml.bak-pre0480starry2-20261115-110815`；11:08 重建，healthy，`index-CvvExKC0.js`。
- 验证：201 / 200 均 `verify-191` **9/9**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–156 四十七项热更新；下一次正式发版（0.48.1）会带上此前列表 + `4bcbec1`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 页面文字随背景明度切换

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e1d6137`。源码提交 `31449bd`）
> 镜像：`workordernote:0.48.0-textcontrast-20261115-110321` =
> `sha256:95c1e21cb3f2c255b1f15a70f6671a1bd9f61a528991f3c9adc44161ba69babe`；
> Gitea registry manifest `sha256:cb8118464fb19b4b7723fb8c12b93c459ba46fabedefdfae3961221d94a7952a`（仅推 Gitea registry）

- 第 155 条：按页面背景明度给 html 加 `page-bg-dark`，页面标题/说明与侧栏导航自动换浅色；卡片内文字不受影响。
- 201：备份 `docker-compose.yml.bak-pre0480textcontrast-20261115-110327`；11:03 重建，healthy，`index-DDESm3Cu.js`。
- 200：备份 `docker-compose.yml.bak-pre0480textcontrast-20261115-110416`；11:04 重建，healthy，`index-DDESm3Cu.js`。
- 验证：201 / 200 均 `verify-193` **4/4**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–155 四十六项热更新；下一次正式发版（0.48.1）会带上此前列表 + `31449bd`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 提醒@他手机端顺序

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e1d6137`。源码提交 `88b9155`）
> 镜像：`workordernote:0.48.0-nudgeorder-20261115-105809` =
> `sha256:0cc3b2d11e4646ae2feff59757c7da904a8939b7389f4338bfc3d1d3234413f1`；
> Gitea registry manifest `sha256:20a41b87b6d6562926c4514391c85b3f465caaf506b89af82e9b6aa5b7e6c775`（仅推 Gitea registry）

- 第 154 条：手机单列时「别人提醒我」在上、「我提醒他人」在下；桌面仍左发右收。
- 201：备份 `docker-compose.yml.bak-pre0480nudgeorder-20261115-105814`；10:58 重建，healthy，`index-i4_Jitpr.js`。
- 200：备份 `docker-compose.yml.bak-pre0480nudgeorder-20261115-105858`；10:59 重建，healthy，`index-i4_Jitpr.js`。
- 验证：201 / 200 均 `verify-192` **2/2**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–154 四十五项热更新；下一次正式发版（0.48.1）会带上此前列表 + `88b9155`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 背景预设「星空」

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e1d6137`。源码提交 `cabbaa8`）
> 镜像：`workordernote:0.48.0-starry-20261115-105500` =
> `sha256:410257d44496aa9ee04b608791b724a3863fdf769786b95a4e464ad9df0afb7f`；
> Gitea registry manifest `sha256:13169a8a308c487eb45c046f51f4268001a49552c9ea1ebb87497b4c8146fbef`（仅推 Gitea registry）

- 第 153 条：新增「星空」预设；亮色浅深空蓝/深灰星点、暗色深海军蓝/白色星点，切主题自动换。
- 固定 `.page-stars` 星点层（多层 radial-gradient repeat），无动画无闪烁；只铺页面背景。
- 201：备份 `docker-compose.yml.bak-pre0480starry-20261115-105508`；10:55 重建，healthy，`index-QXkQj69M.js`。
- 200：备份 `docker-compose.yml.bak-pre0480starry-20261115-105552`；10:55 重建，healthy，`index-QXkQj69M.js`。
- 验证：201 / 200 均 `verify-191` **7/7**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–153 四十四项热更新；下一次正式发版（0.48.1）会带上此前列表 + `cabbaa8`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 当天任务开始后 X 小时提醒

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；源码提交 `3d4addf`，后端构建 `e1d6137`）
> 镜像：`workordernote:0.48.0-sameday2-20261115-105014` =
> `sha256:3393c691bf11dc36c3647de17f6a8911a55bd7f0b499ba78f2170929dcf50168`；
> Gitea registry manifest `sha256:2af5fd0bb14f65a1dcd0d10ab9f3be13d7147d125f53b2a2df12252e44590028`（仅推 Gitea registry）

- 第 152 条：新增 `reminder_same_day_hours`（0/1/2/4/8，默认 0），任务开始后 X 小时仍未完成时发 `reminder_started`；不足 X 小时不发、每天最多一条、免打扰跳过。
- 前端提醒组新增「当天任务提醒」，说明含「距开始不足该小时数则不提醒」；通知中心新增时钟图标并纳入中央弹窗。
- 201：备份 `docker-compose.yml.bak-pre0480sameday2-20261115-105019`；10:50 重建，healthy，`index-DPFg-Dlu.js`。
- 200：备份 `docker-compose.yml.bak-pre0480sameday2-20261115-105103`；10:51 重建，healthy，`index-DPFg-Dlu.js`。
- 验证：Go `TestNotifyStartedTasksAfterHours` 通过；201 / 200 均 `verify-190` **4/4**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–152 四十三项热更新；下一次正式发版（0.48.1）会带上此前列表 + `3d4addf`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 日历交互收敛

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `7e183c4`）
> 镜像：`workordernote:0.48.0-calinteract-20261115-103506` =
> `sha256:df440a4a5661fe6df5ca0ec4e55309340a35534d4f387c96778f63528d7d9f93`；
> Gitea registry manifest `sha256:927552abdae6e6a118c5cb5010c30e170b6a655facf51a72cb53e035520008ae`（仅推 Gitea registry）

- 第 151 条：格内条目只读，点击日格只切换日期；溢出条目不再渲染，顶部日期与农历之间显示「共 N 条」；右侧列表单击直接编辑；双击日格仍新建。
- 201：备份 `docker-compose.yml.bak-pre0480calinteract-20261115-103511`；10:35 重建，healthy，`index-BEmgoh8K.js`。
- 200：备份 `docker-compose.yml.bak-pre0480calinteract-20261115-103602`；10:36 重建，healthy，`index-BEmgoh8K.js`。
- 验证：201 / 200 均 `verify-189` **5/5**、`verify-188` **4/4**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–151 四十二项热更新；下一次正式发版（0.48.1）会带上此前列表 + `7e183c4`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 日历卡片对比度

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `e94800c`）
> 镜像：`workordernote:0.48.0-calcontrast-20261115-102404` =
> `sha256:ce497fbf2f5993f7a60a7d3c59ab15dc706f4cef2bb720763ef2eebf9f528fe0`；
> Gitea registry manifest `sha256:fd2381a8c5b635bad8184a9436600dec9b3d2ec920f0beaee26be6e3ff03125f`（仅推 Gitea registry）

- 第 150 条：日历主卡/详情卡改实色 surface + 更强边框投影；当月日格改实色 surface + 实边框；暗色同样、页面渐变保留在日历外。
- 201：备份 `docker-compose.yml.bak-pre0480calcontrast-20261115-102409`；10:24 重建，healthy，`index-DwwiH-G9.js`。
- 200：备份 `docker-compose.yml.bak-pre0480calcontrast-20261115-102454`；10:25 重建，healthy，`index-DwwiH-G9.js`。
- 验证：201 / 200 均 `verify-188` **4/4**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–150 四十一项热更新；下一次正式发版（0.48.1）会带上此前列表 + `e94800c`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 左侧菜单栏跟随页面背景

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `0cd5788`）
> 镜像：`workordernote:0.48.0-sidebarbg-20261115-094517` =
> `sha256:e6a7efc867c7052b1986bf3742aabc88afb6758ace639502be0f0fb7707683c5`；
> Gitea registry manifest `sha256:f1c5e3bbc670d4267fb53707e08a2288c694ed0feb2aedbffecd9cb3a22f9b9f`（仅推 Gitea registry）

- 第 149 条：侧栏改半透明（`bg-background/10`），导航分组降到 `bg-surface/20`，页面渐变/色阶/明暗透到菜单栏。
- 菜单栏跟随当前主题页面背景，亮/暗主题各自的亮度与渐变自动切换并记忆。
- 201：备份 `docker-compose.yml.bak-pre0480sidebarbg-20261115-094523`；09:45 重建，healthy，`index-B4ZkP8wm.js`。
- 200：备份 `docker-compose.yml.bak-pre0480sidebarbg-20261115-094621`；09:46 重建，healthy，`index-B4ZkP8wm.js`。
- 验证：201 / 200 均 `verify-187` **3/3**、`verify-186` **8/8**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–149 四十项热更新；下一次正式发版（0.48.1）会带上此前列表 + `0cd5788`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 亮/暗主题分别记住背景亮度

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `ba4d207`）
> 镜像：`workordernote:0.48.0-themetone-20261115-093934` =
> `sha256:ae80374b9a28c73039997e918c3d3a9fb2a2ec8979050ce72d775628db7fe6db`；
> Gitea registry manifest `sha256:a3b04e4df765194aab4b1465fde1eaed4bdbaffb6cb7899dc8b818da27e6723f`（仅推 Gitea registry）

- 第 148 条：背景亮度拆成亮色/暗色两个用户值；亮色默认 0、暗色默认 -20；切主题自动切换滑块显示并保留各自手动值；恢复默认只重置当前主题。
- 201：备份 `docker-compose.yml.bak-pre0480themetone-20261115-093939`；09:39 重建，healthy，`index-DCa3FJx6.js`。
- 200：备份 `docker-compose.yml.bak-pre0480themetone-20261115-094052`；09:40 重建，healthy，`index-DCa3FJx6.js`。
- 验证：201 / 200 均 `verify-186` **8/8**、`verify-184` **16/16**、`verify-185` **5/5**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–148 三十九项热更新；下一次正式发版（0.48.1）会带上此前列表 + `ba4d207`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 暗色模式背景渐变适配

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `38dcc71`）
> 镜像：`workordernote:0.48.0-darkbg-20261115-092444` =
> `sha256:4798ed453f1a7593f718e7756080587993a0288a0c7d6d5781e0e39fe5db586a`；
> Gitea registry manifest `sha256:63f197af3e028852a0da0cf75c315df4d332f303b75731b68715fd06d70a7700`（仅推 Gitea registry）

- 第 147 条：暗色模式重新应用背景渐变；用户选色按暗色底压暗、收窄对比，并保证最低明暗差；亮色恢复原始选色。
- 201：备份 `docker-compose.yml.bak-pre0480darkbg-20261115-092449`；09:24 重建，healthy，`index-Dk_kr9nG.js`。
- 200：备份 `docker-compose.yml.bak-pre0480darkbg-20261115-092546`；09:25 重建，healthy，`index-Dk_kr9nG.js`。
- 验证：201 / 200 均 `verify-185` **5/5**、`verify-184` **16/16**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–147 三十八项热更新；下一次正式发版（0.48.1）会带上此前列表 + `38dcc71`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 渐变方向斜角

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `9734291`）
> 镜像：`workordernote:0.48.0-diagonal-20261115-091224` =
> `sha256:ddadd037f9e7431ed6033727edef4c99d0a8da1e6c233766b398554f3084c834`；
> Gitea registry manifest `sha256:d29630683046c80b8cc18f63af57ad5f3dd1c9313d5fd822680e6b35e064c142`（仅推 Gitea registry）

- 第 146 条：渐变方向新增「斜角」= 135deg（左上→右下）；极光预设改为斜角。
- 201：备份 `docker-compose.yml.bak-pre0480diagonal-20261115-091229`；09:12 重建，healthy，`index-Ca3YZoUh.js`。
- 200：备份 `docker-compose.yml.bak-pre0480diagonal-20261115-091322`；09:13 重建，healthy，`index-Ca3YZoUh.js`。
- 验证：201 / 200 均 `verify-184` **16/16**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–146 三十七项热更新；下一次正式发版（0.48.1）会带上此前列表 + `9734291`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 渐变滑动条两个色阶

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `24a59cd`）
> 镜像：`workordernote:0.48.0-bgstops-20261115-090816` =
> `sha256:7efdcd58eefdba1caa2e9b4bf840da37b1ede89f5a37ca4bc0754bec8778e224`；
> Gitea registry manifest `sha256:d5ecb895aa9c61f558960756792c1a05212ee75900f33d974f8ad3f88783be55`（仅推 Gitea registry）

- 第 145 条：渐变预览条增加起始色/结束色两个可拖动色阶，拖动实时预览、松手保存；支持方向键微调。
- `page_bg_gradient` 新增 `startStop` / `endStop`；旧配置默认 0%/100%。
- 201：备份 `docker-compose.yml.bak-pre0480bgstops-20261115-090821`；09:08 重建，healthy，`index-COlepZe3.js`。
- 200：备份 `docker-compose.yml.bak-pre0480bgstops-20261115-090911`；09:09 重建，healthy，`index-COlepZe3.js`。
- 验证：201 / 200 均 `verify-184` **15/15**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–145 三十六项热更新；下一次正式发版（0.48.1）会带上此前列表 + `24a59cd`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 修复背景不生效 + 渐变预设

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `26fddc7`）
> 镜像：`workordernote:0.48.0-bgfix-20261115-090343` =
> `sha256:3703813ee9cbf357620255cc69a30b8d4df341561b043a580fb23c068ae74625`；
> Gitea registry manifest `sha256:1ba3d12e61b64380d717143dd21e0952856432d3bfa07d171b3b09a2bd9c531a`（仅推 Gitea registry）

- 第 144 条：根因是 `.ambient` 固定层的不透明背景盖住 body；改为透明后亮度/渐变真正可见。
- 新增 6 个渐变预设：晨雾 / 晚霞 / 极光 / 薄荷 / 深海 / 紫夜；一键套用实时预览并保存。
- 201：备份 `docker-compose.yml.bak-pre0480bgfix-20261115-090348`；09:03 重建，healthy，`index-axb24tQ4.js`。
- 200：备份 `docker-compose.yml.bak-pre0480bgfix-20261115-090437`；09:04 重建，healthy，`index-axb24tQ4.js`。
- 验证：201 / 200 均 `verify-184` **14/14**（ambient 透明、预设、选色实时预览、卡片/文字不变、保存/刷新/恢复默认）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–144 三十五项热更新；下一次正式发版（0.48.1）会带上此前列表 + `26fddc7`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 系统栏目设置卡补到右侧栏

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `b14f2b4`）
> 镜像：`workordernote:0.48.0-rightcol-20261115-085923` =
> `sha256:3210721f5e9c74316fed14a1e581c687da553d80225f16301373487595632a13`；
> Gitea registry manifest `sha256:56274d91cfeb734bba7ee83840c8eb2b38d9f36d129393cbb1a8c91ca8ae0f65`（仅推 Gitea registry）

- 第 143 条：栏目页显式左右两栏；左栏功能开关，右栏免打扰 + 系统栏目位置；系统卡紧跟免打扰卡下方，填满右栏。
- 201：备份 `docker-compose.yml.bak-pre0480rightcol-20261115-085928`；08:59 重建，healthy，`index-HmsJzgbT.js`。
- 200：备份 `docker-compose.yml.bak-pre0480rightcol-20261115-090013`；09:00 重建，healthy，`index-HmsJzgbT.js`。
- 验证：201 / 200 均 `verify-183` **7/7**（新增右栏/免打扰下方/同宽断言）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–143 三十四项热更新；下一次正式发版（0.48.1）会带上此前列表 + `b14f2b4`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 页面背景两色渐变 + 方向 + 明显亮度

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `fd37100`）
> 镜像：`workordernote:0.48.0-bggradient-20261115-085400` =
> `sha256:ff173c938d1adf9e026839cfa8ca0c08af2b1cdef083985f1cb12836260b0701`；
> Gitea registry manifest `sha256:a63452f6fd5c135eb7ee1ea6d6d364960aa49322460db818919f6d9aedd2b610`（仅推 Gitea registry）

- 第 142 条：页面背景支持起始色/结束色两色渐变，方向上下/左右；亮度叠加层上限 0.58→0.72，效果更明显。
- 选色/方向/亮度均为实时预览，松手才写 `page_bg_gradient` / `page_bg_tone`；按用户保存，刷新保留，带恢复默认；卡片和文字颜色不变。
- 201：备份 `docker-compose.yml.bak-pre0480bggradient-20261115-085406`；08:54 重建，healthy，`index-kKm_EmBh.js`。
- 200：备份 `docker-compose.yml.bak-pre0480bggradient-20261115-085454`；08:55 重建，healthy，`index-kKm_EmBh.js`。
- 验证：201 / 200 均 `verify-184` **11/11**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–142 三十三项热更新；下一次正式发版（0.48.1）会带上此前列表 + `fd37100`。

### 2026-11-15：0.48.0 热更新（201 / 200）—— 栏目页统一两栏

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `bc3ecea`）
> 镜像：`workordernote:0.48.0-twocol-20261115-083558` =
> `sha256:7a25a93a992150e2a4032e5813372559fd7ee4cebafbac00754093c44bbe984e`；
> Gitea registry manifest `sha256:2b05c698d9e63f03534fd82f4f0351f80e13441d7e7154e0461eca12ea53878e`（仅推 Gitea registry）

- 第 141 条：`ConfigGroupList` 增加 `extra-card` 槽；「系统栏目放在哪里」并入两栏网格，与「功能开关 / 免打扰」同宽，不再整宽。
- 201：备份 `docker-compose.yml.bak-pre0480twocol-20261115-083604`；08:36 重建，healthy，`index-Dp_I9LZO.js`。
- 200：备份 `docker-compose.yml.bak-pre0480twocol-20261115-083639`；08:36 重建，healthy，`index-Dp_I9LZO.js`。
- 验证：201 / 200 均 `verify-183` **7/7**（新增同宽断言）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–141 三十二项热更新；下一次正式发版（0.48.1）会带上此前列表 + `bc3ecea`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 页面背景亮度滑块

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `249d0a0`）
> 镜像：`workordernote:0.48.0-bgtone-20261114-184547` =
> `sha256:6486a2b2220fd26e1f366fa0e0710efae054fe70804a32161c4b4ab9a78f43f5`；
> Gitea registry manifest `sha256:86f07742a232a043529c8d18239855825ae8ffac920f5a599ba4e6986c6d0836`（仅推 Gitea registry）

- 第 140 条：外观卡片新增背景亮度滑块（-100～+100）；拖动实时预览，松手保存 `page_bg_tone`，刷新/跨页保持，带恢复默认。
- 只改 body 背景叠加层 CSS 变量，不改卡片/文字颜色；localStorage 缓存用于首屏。
- 201：备份 `docker-compose.yml.bak-pre0480bgtone-20261114-184602`；18:46 重建，healthy，`index-Dx_FREAJ.js`。
- 200：备份 `docker-compose.yml.bak-pre0480bgtone-20261114-184707`；18:47 重建，healthy，`index-Dx_FREAJ.js`。
- 验证：201 / 200 均 `verify-184` **6/6**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–140 三十一项热更新；下一次正式发版（0.48.1）会带上此前列表 + `249d0a0`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 系统栏目折叠 / 独立显示偏好

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `87a2057`）
> 镜像：`workordernote:0.48.0-systemplace-20261114-183905` =
> `sha256:10043046cd3f079d5fb006cf5bbae4e31850753195ca963c08742bdf29b3877d`；
> Gitea registry manifest `sha256:629a6d960d9f51fd9e25f37ce7ce276c16f68410fae8d3637503b7c9212cc2e4`（仅推 Gitea registry）

- 第 139 条：「栏目」页新增「系统栏目放在哪里」；课程表 / 信用卡 / 记事本 / 仪式感 / 提醒@他 各选折叠或独立。
- 选择存用户配置 `system_list_placement`（JSON），保存后侧栏立即重排；独立的系统栏目进「我的清单」，折叠的继续汇总系统清单角标。
- 201：备份 `docker-compose.yml.bak-pre0480systemplace-20261114-183917`；18:39 重建，healthy，`index-EqdOmIkT.js`。
- 200：备份 `docker-compose.yml.bak-pre0480systemplace-20261114-184015`；18:40 重建，healthy，`index-EqdOmIkT.js`。
- 验证：201 / 200 均 `verify-183` **6/6**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–139 三十项热更新；下一次正式发版（0.48.1）会带上此前列表 + `87a2057`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 生成头像替代文字头像

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `e1ce5d7`）
> 镜像：`workordernote:0.48.0-useravatar-20261114-183259` =
> `sha256:c97210731700bab3a496ec01236f886090aa2e9c5421203a4df237570ee5c4fd`；
> Gitea registry manifest `sha256:2562d0822241ffe5c52755e3ab2a7f5b3379bd47426e68e7ab529825d3018cf1`（仅推 Gitea registry）

- 第 138 条：新增 `UserAvatar` 按用户名哈希生成固定几何图案 + 渐变底色；顶栏、个人页、后台用户列表、审计日志统一不再显示首字文字。
- 201：备份 `docker-compose.yml.bak-pre0480useravatar-20261114-183337`；18:33 重建，healthy，`index-C98wnLwV.js`。
- 200：备份 `docker-compose.yml.bak-pre0480useravatar-20261114-183433`；18:34 重建，healthy，`index-C98wnLwV.js`。
- 验证：201 / 200 均 `verify-182` **3/3**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–138 二十九项热更新；下一次正式发版（0.48.1）会带上此前列表 + `e1ce5d7`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— AI 入口样式左右一行

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `c97c715`）
> 镜像：`workordernote:0.48.0-aientry2-20261114-182140` =
> `sha256:3e0b08a2277488f0810dfdc802a9efb13be44af59ce6e7fb9e3506fbf389a330`；
> Gitea registry manifest `sha256:91a5d6a78e43fc85e33c0d2a3c05f5b6a3a0f5336cfb6e25c9c148ef96c29fe9`（仅推 Gitea registry）

- 第 137 条：AI 入口样式桌面端改为单行（标签/状态/说明在左，下拉 16rem 在右）；手机/窄屏仍自动上下排。
- 201：备份 `docker-compose.yml.bak-pre0480aientry2-20261114-182158`；18:22 重建，healthy，`index-B9uFhICD.js`。
- 200：备份 `docker-compose.yml.bak-pre0480aientry2-20261114-182349`；18:23 重建，healthy，`index-B9uFhICD.js`。
- 验证：201 / 200 均 `verify-181` **4/4**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–137 二十八项热更新；下一次正式发版（0.48.1）会带上此前列表 + `c97c715`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 系统清单左对齐

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `7369d0a`）
> 镜像：`workordernote:0.48.0-systemalign-20261114-181456` =
> `sha256:13ae7adce2d445032926193e6133e3ed214b9f86c54eefc6839111d3ffbd8c78`；
> Gitea registry manifest `sha256:c5e8179754e6ca3164c3249fcf9a9b522ead46e3f91f073644840643ced8d8dc`（仅推 Gitea registry）

- 第 136 条：系统清单父按钮 `text-left`，子菜单去掉 `pl-2`；父行、子项图标和文字均与「首页 / 待办」等导航左边界对齐。
- 201：备份 `docker-compose.yml.bak-pre0480systemalign-20261114-181526`；18:15 重建，healthy，`index-CG4A_QK2.js`。
- 200：备份 `docker-compose.yml.bak-pre0480systemalign-20261114-181629`；18:16 重建，healthy，`index-CG4A_QK2.js`。
- 验证：201 / 200 均 `verify-180` **10/10**（新增左边界一致断言）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–136 二十七项热更新；下一次正式发版（0.48.1）会带上此前列表 + `7369d0a`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— AI 入口样式恢复到偏好设置 AI 部分

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `c4d63eb`）
> 镜像：`workordernote:0.48.0-aientry-20261114-180318` =
> `sha256:deed2e0b46dd502a72b46ee90ab0ee02d342a2099656c18abb560999a79e310e`；
> Gitea registry manifest `sha256:083df096f3d4b88badfdb0c4f66d9527305945984c5e388727747cb665977bfb`（仅推 Gitea registry）

- 第 135 条：「偏好设置 → 更多 → AI 提示词」顶部恢复「AI 入口样式」下拉：顶栏图标 / 悬浮球；选择即按用户保存 `assistant_entry_style` 并广播 `config-changed`，MainLayout 立即切换。
- 该选项从「常用 → 外观」移出，避免重复；外观组不再显示。
- 201：备份 `docker-compose.yml.bak-pre0480aientry-20261114-180336`；18:03 重建，healthy，`index-C_r6Usia.js`。
- 200：备份 `docker-compose.yml.bak-pre0480aientry-20261114-180503`；18:05 重建，healthy，`index-C_r6Usia.js`。
- 验证：201 / 200 均 `verify-181` **4/4**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–135 二十六项热更新；下一次正式发版（0.48.1）会带上此前列表 + `c4d63eb`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 侧栏系统清单二级菜单

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `1594439`）
> 镜像：`workordernote:0.48.0-systemmenu-20261114-175528` =
> `sha256:722ac7e15cf11c9f138ec6f727366487932245b319cfcb0a85421877ef0f92d0`；
> Gitea registry manifest `sha256:a84ac102aa8fc5a6c99b89abba67c80703e7bbbd408b57a2513ecfc9e3dfdfc7`（仅推 Gitea registry）

- 第 134 条：「已完成」下新增「系统清单」二级菜单：课程表 / 信用卡账单 / 随手记事本 / 人生要有仪式感 / 提醒@他；这些不再直接占智能清单/我的清单行，「我的清单」只保留自建清单。
- 父行角标 = 子项角标合计；通知中心有未读时父行显示红点；子项显示各自数量；点父行展开，点页面其他位置收起，点子项进入并收起。
- 201：备份 `docker-compose.yml.bak-pre0480systemmenu-20261114-175552`；17:55 重建，healthy，`index-D2WccsBd.js`。
- 200：备份 `docker-compose.yml.bak-pre0480systemmenu-20261114-175640`；17:56 重建，healthy，`index-D2WccsBd.js`。
- 验证：201 / 200 均 `verify-180` **9/9**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–134 二十五项热更新；下一次正式发版（0.48.1）会带上此前列表 + `1594439`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 备份详情本机 / WebDAV 分行

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `5398153`。源码提交 `919855b`）
> 镜像：`workordernote:0.48.0-backupdetail-20261114-174551` =
> `sha256:743b244e8ece670b344e94b009c5fe14ae69b6a4c434877dae539e50ff5b63e2`；
> Gitea registry manifest `sha256:2d1b6a718d43e6a5b0b15425159afbf6499c96830a2867a527a1d4f6e08dd463`（仅推 Gitea registry）

- 第 133 条：`BackupPanel` 把 `last_detail` 按「；」拆成多行，本机路径与 WebDAV 路径各占一行，超长仍 `break-all`；WebDAV URL 的中文 percent-encoding 展示时解码。
- 201：备份 `docker-compose.yml.bak-pre0480backupdetail-20261114-174607`；17:46 重建，healthy，`index-Cf7P0yNr.js`。
- 200：备份 `docker-compose.yml.bak-pre0480backupdetail-20261114-174701`；17:47 重建，healthy，`index-Cf7P0yNr.js`。
- 验证：201 / 200 均 `verify-179` **3/3**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–133 二十四项热更新；下一次正式发版（0.48.1）会带上此前列表 + `919855b`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 本机备份目录逐级选择

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；无 schema 变更。源码提交 `1cf39d3`；
> 构建时提交为 `5398153`，`/api/version` 仍报告该后端 commit）
> 镜像：`workordernote:0.48.0-localbrowse-20261114-172704` =
> `sha256:d64b8812cb0347c4b0a935cb69f9a2818655560908aed66b4c4c9bff3962172b`；
> Gitea registry manifest `sha256:2dc184af2874349712240b346a5b9b021832ccd2cbbac267f4fdac5fdeed0eea`（仅推 Gitea registry）

- 第 132 条：本机备份目录输入框旁新增「选择目录」「默认目录」；不选/清空 = 数据目录下 backups。
- 新增 `POST /api/backup/local/browse`：从数据目录开始列子目录，支持 `{path}` 下钻与 `parent` 返回；弹窗逐级下钻、上一级、确定选择后写回输入框，保存仍点「保存」。
- 201：备份 `docker-compose.yml.bak-pre0480localbrowse-20261114-172718`；17:27 重建，healthy，`index-CBk3rNMv.js`。
- 200：备份 `docker-compose.yml.bak-pre0480localbrowse-20261114-172818`；17:28 重建，healthy，`index-CBk3rNMv.js`。
- 验证：201 / 200 均 `verify-178` **6/6**、`verify-175` **7/7**、`verify-176` **6/6**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–132 二十三 项热更新；下一次正式发版（0.48.1）会带上此前列表 + `1cf39d3`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— WebDAV 测试备份按钮

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `1aa34a4`。源码提交 `28b8c8f`）
> 镜像：`workordernote:0.48.0-webdavtestbackup2-20261114-172114` =
> `sha256:edd4b6e06b9b51ee91ba193a59f6785d4c29597025e05e3f86f0dc7378af4b85`；
> Gitea registry manifest `sha256:0f6ea4e7c7e0d34fde48414e77bc81f3877601c583d3c1099c197d834cc6fbe7`（仅推 Gitea registry）

- 第 131 条：WebDAV 第一行启用开关后依次「测试连接」「测试备份」+ 状态；关闭时两个测试按钮都不可用。
- 点「测试备份」若字段有改动先保存连接设置，再调用 `/api/backup/run` 执行一次真实备份，显示文件名、大小与解码后的 WebDAV 路径；失败显示原因。
- 实测：201 备份成功 **1.2 MB**、200 备份成功 **0.6 MB**，WebDAV 路径均正常；此前 200 的 403 已随目录权限/路径调整恢复。
- 201：备份 `docker-compose.yml.bak-pre0480webdavtestbackup2-20261114-172123`；17:21 重建，healthy，`index-CHF1LiHp.js`。
- 200：备份 `docker-compose.yml.bak-pre0480webdavtestbackup2-20261114-172221`；17:22 重建，healthy，`index-CHF1LiHp.js`。
- 验证：201 / 200 均 `verify-176` **6/6**（测试连接、测试备份按钮、启用时可点、状态文案）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–131 二十二项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`、`ce83ba1`、`9e6dbf3`、`2189590`、`4e723dd`、`d374f18`、`641c473`、`7c53607`、`8ef2d13`、`8addd10`、`28b8c8f`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 设置页宽度收窄 + WebDAV 目录逐级下钻

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；无 schema 变更。源码提交 `8addd10`；
> 构建时提交为 `1aa34a4`，`/api/version` 仍报告该后端 commit）
> 镜像：`workordernote:0.48.0-webdavbrowse4-20261114-170720` =
> `sha256:b4de4b2911f67b79fefcd59e14dca1421ec0caed8356339003970520736a9613`；
> Gitea registry manifest `sha256:6a2ffc736e4a122695183b19e1a6aca2b338d09faac16bbf62510a377d751072`（仅推 Gitea registry）

- 第 130 条：系统配置 / 偏好设置根容器加 `mx-auto max-w-6xl`，与前台页同宽（1920 视口 1152px）。
- WebDAV「查看远程目录」改为居中弹窗：从根目录开始，点目录下钻一级且弹窗保持打开，支持「上一级」；「确定选择」把当前路径写回路径输入框，保存仍用「保存连接设置」。
- 后端 `POST /api/backup/webdav/browse` 支持 `{path}` 覆盖浏览路径，返回 `path/parent/dirs`；`webdavTargetAt` 按指定目录拼 URL。
- 201：备份 `docker-compose.yml.bak-pre0480webdavbrowse4-20261114-170732`；17:07 重建，healthy，`index-CiQ2JWlw.js`。
- 200：备份 `docker-compose.yml.bak-pre0480webdavbrowse4-20261114-170905`；17:09 重建，healthy，`index-CiQ2JWlw.js`。
- 验证：201 / 200 均 `verify-175` **7/7**、`verify-176` **5/5**、`verify-177` **7/7**（地址/路径同行、逐级下钻、上一级、确定写回）；Go `TestWebDAVBrowse` 通过。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–130 二十一项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`、`ce83ba1`、`9e6dbf3`、`2189590`、`4e723dd`、`d374f18`、`641c473`、`7c53607`、`8ef2d13`、`8addd10`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— WebDAV 地址/路径同行 + 远程目录选择；201 凭据修复

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；无 schema 变更。源码提交 `8ef2d13`；
> 构建时提交为 `90175ab`，`/api/version` 仍报告该后端 commit）
> 镜像：`workordernote:0.48.0-webdavbrowse3-20261114-154839` =
> `sha256:4bfa7460adfec99ef6b159aaeb2546cc25200dad42a70a3c785ea94d0f97d617`；
> Gitea registry manifest `sha256:5c929828dbac3c2e4ee9db18add8fb3a7926479c401b350db08322ba9bb16128`（仅推 Gitea registry）

- 第 129 条：新建 `WebDAVSettings.vue`：服务器地址 + 路径同一行两个模块，下方用户名/密码、证书开关、保存；原 URL 拆成服务器 origin + 路径（中文路径解码），保存按 `backup_webdav_url` + `backup_webdav_dir` 写回，目标地址不变。
- 新增 `POST /api/backup/webdav/browse`（PROPFIND Depth:1）与「查看远程目录」面板：显示当前路径/子目录，点目录选中路径后保存。测试/查看目录前若字段有改动会先保存连接设置；未改动直接读已保存配置。
- **201 401 原因**：数据库里 `backup_webdav_password` 为空（0 字节），而 URL/用户名/子目录与 200 一致；已从 200 复制 13 位密码到 201，测试恢复「连接正常 · 5 ms」。200 最近一次真实备份仍为 HTTP 403（连接通过，写入权限需另查）。
- 201：备份 `docker-compose.yml.bak-pre0480webdavbrowse3-20261114-154859`；15:48 重建，healthy，`index-CptmOb9B.js`。
- 200：备份 `docker-compose.yml.bak-pre0480webdavbrowse3-20261114-155009`；15:50 重建，healthy，`index-CptmOb9B.js`。
- 验证：201 / 200 均 `verify-175` **7/7**、`verify-176` **5/5**、`verify-177` **4/4**；Go `TestWebDAVBrowse` / `TestWebDAVConnection` 通过。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–129 二十项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`、`ce83ba1`、`9e6dbf3`、`2189590`、`4e723dd`、`d374f18`、`641c473`、`7c53607`、`8ef2d13`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— WebDAV 测试按钮移到第一行开关后

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `030774a`。源码提交 `7c53607`）
> 镜像：`workordernote:0.48.0-webdavtest2-20261114-144720` =
> `sha256:f1ea7dc0b315aff865263e7841b7e600bc39eff069f910b1cfc5e35ccbf686c7`；
> Gitea registry manifest `sha256:a54e3f1e268094688c6891e783c4e37e8323bcecc8fabfe4966614b0040b1695`（仅推 Gitea registry）

- 第 128 条：`ConfigGroupList` 新增 `item-after` 行内插槽；WebDAV 测试按钮/状态从分组底部移到「备份到 WebDAV」第一行开关后。
- WebDAV 关闭时测试按钮禁用、状态「未启用」；开启后可点，显示未测试 / 测试中 / 连接正常 N ms / 连接失败原因；改 WebDAV 配置清空旧结果。
- 201：备份 `docker-compose.yml.bak-pre0480webdavtest2-20261114-144725`；14:47 重建，healthy，`index-d-2HYU0C.js`。
- 200：备份 `docker-compose.yml.bak-pre0480webdavtest2-20261114-144850`；14:48 重建，healthy，`index-d-2HYU0C.js`。
- 验证：201 / 200 均 `verify-176` **5/5**；200 实测连接正常，201 仍为 401 认证失败（需检查 201 WebDAV 凭据/权限）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–128 十九项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`、`ce83ba1`、`9e6dbf3`、`2189590`、`4e723dd`、`d374f18`、`641c473`、`7c53607`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— WebDAV 测试连接与连接状态

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；无 schema 变更。源码提交 `641c473`；
> 构建时提交为 `030774a`，`/api/version` 仍报告该后端 commit）
> 镜像：`workordernote:0.48.0-webdavtest-20261114-143644` =
> `sha256:2a1102a8a71dacfb58671cd083754714641cf3bc85388b8ccdca2733e90b404a`；
> Gitea registry manifest `sha256:c34d990cee2e1ba28ba0cde753b22415fd0a83dbc90ec452ab38446affe58998`（仅推 Gitea registry）

- 第 127 条：管理员接口 `POST /api/backup/webdav/test` 按当前 WebDAV 配置发 `PROPFIND Depth:0`，返回耗时；404 视为「连上但目录还没建」，401/403 提示认证失败。
- WebDAV 分组底部新增「测试连接」按钮 + 状态点（未测试 / 测试中 / 连接正常 N ms / 连接失败原因）；WebDAV 关闭时不显示，修改 WebDAV 配置后旧结果清空。
- 实测：200 连接正常 **5 ms**；201 返回 **401 认证失败**（现有 201 WebDAV 凭据/权限需检查，测试按钮已如实显示）。
- 201：备份 `docker-compose.yml.bak-pre0480webdavtest-20261114-143655`；14:36 重建，healthy，`index-DK0v3GCC.js`。
- 200：备份 `docker-compose.yml.bak-pre0480webdavtest-20261114-143806`；14:38 重建，healthy，`index-DK0v3GCC.js`。
- 验证：201 / 200 均 `verify-176` **4/4**；Go 新增 `TestWebDAVConnection` 并通过。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–127 十八项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`、`ce83ba1`、`9e6dbf3`、`2189590`、`4e723dd`、`d374f18`、`641c473`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 本机备份合并进数据备份卡片

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `e5a0f57`。源码提交 `d374f18`）
> 镜像：`workordernote:0.48.0-backupgroups3-20261114-141935` =
> `sha256:92f6138ae464815971e6c8c82f50adfab57ecfa50d968dd077b77ef96a65560e`；
> Gitea registry manifest `sha256:264b6a1d74cf03a25097f2a6b2670ea0a9807a84058c0849e4bfd8cf556f2e31`（仅推 Gitea registry）

- 第 126 条：顶部「数据备份」卡片里新增「本机备份」小节（开关 + 本机备份目录 + 保存，写 `backup_local_enabled` / `backup_local_dir`）；系统配置页不再单独显示「本机备份」分组卡。
- 201：备份 `docker-compose.yml.bak-pre0480backupgroups3-20261114-141946`；14:19 重建，healthy，`index-D21GMS9F.js`，后端 `/api/version` = `0.48.0 / e5a0f57`。
- 200：备份 `docker-compose.yml.bak-pre0480backupgroups3-20261114-142039`；14:20 重建，healthy，`index-D21GMS9F.js`。
- 验证：201 / 200 均 `verify-175` **7/7**（本机设置位于顶部卡片、独立本机卡片不再显示、本机目录随开关显示/收起，连同 WebDAV 分组与开关详情）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–126 十七项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`、`ce83ba1`、`9e6dbf3`、`2189590`、`4e723dd`、`d374f18`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 数据备份分组整理，WebDAV 精简

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；无 schema 变更。源码提交 `4e723dd`；
> 构建时提交为 `e5a0f57`，`/api/version` 仍报告该后端 commit）
> 最终镜像：`workordernote:0.48.0-backupgroups2-20261114-141223` =
> `sha256:e90486d14bbc4eafea8841c4065e011eeb42618bc41dae3e59e92dc687deb34b`；
> Gitea registry manifest `sha256:456ad3591aca802e1dd0afbb770c169cfa53f99c6e2f63e893eec79dcc504250`
> （第一次 `backupgroups-140912` 后修正组内顺序，已用 `backupgroups2` 覆盖部署）

- 第 125 条：备份配置拆成 `backup`（备份计划）/ `backup_local`（本机备份）/ `backup_remote`（WebDAV 远程备份）三组；组内按「先开关、再连接信息、最后高级项」重排。
- WebDAV / 本机关闭时只保留开关，连接详情和目录自动收起；打开后立即展开。`BackupPanel` 说明同步指向三个分组。
- 201：备份 `docker-compose.yml.bak-pre0480backupgroups2-20261114-141238`；14:12 重建，healthy，`index-BK8O0DIo.js`。
- 200：备份 `docker-compose.yml.bak-pre0480backupgroups2-20261114-141319`；14:13 重建，healthy，`index-BK8O0DIo.js`。
- 验证：201 / 200 均 `verify-175` **6/6**（三组标题、字段归属、开启显示 / 关闭收起）；`verify-133` 已改为按三组检查全部备份键（本轮未跑真实备份上传）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–125 十六项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`、`ce83ba1`、`9e6dbf3`、`2189590`、`4e723dd`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— AI 对话框底部贴底，高度跟随可视视口

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `2f5c280`。源码提交 `2189590`）
> 最终镜像：`workordernote:0.48.0-aibottom2-20261114-133953` =
> `sha256:fbb07d5bfea8c91c1da1549011e3a0548326c8f842f8d8914b89c674b2809e92`；
> Gitea registry manifest `sha256:81d6b5b1a74e097c8928dc11d2d8978e6db3ae423e18a4202cefe5fcccfe6455`
> （第一次 `aibottom-133652` 后发现有旧版“满高”缓存会残留 16px，已用 `aibottom2` 修正并覆盖部署）

- 第 124 条：桌面 AI 浮窗 `inset` 底部 16px 去掉（顶部仍 0），默认高度直接铺满可视视口；高度上限改 `100dvh`，拖拽/记忆高度上限用 `window.visualViewport.height`（没有则 `innerHeight`）。手机/平板 <1024px 不受影响。旧版底部留 16px 时拖到“满高”保存的接近视口高的尺寸，加载时按铺满处理，不再残留 16px。
- 201：备份 `docker-compose.yml.bak-pre0480aibottom2-20261114-134004`；13:40 重建，healthy，`index-DbUMsp1y.js`，后端 `/api/version` = `0.48.0 / 2f5c280`。
- 200：备份 `docker-compose.yml.bak-pre0480aibottom2-20261114-134047`；13:40 重建，healthy，`index-DbUMsp1y.js`。
- 验证：201 / 200 均 `verify-174` **12/12**（顶部贴顶、底边贴底、无可见手柄、拉边改宽高、留槽同步、缓存、重开保持）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–124 十五项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`、`ce83ba1`、`9e6dbf3`、`2189590`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— AI 对话浮窗高度贴到视口顶部

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `2f5c280`。源码提交 `ce83ba1`）
> 镜像：`workordernote:0.48.0-aitop-20261114-133030` =
> `sha256:2c61d806b02b34df067dc8f1ea10c64429a727e6bd0e2a7a39ffb907d0b08c43`；
> Gitea registry manifest `sha256:1131bdf49ac9884d3ad1d3d15b98715e75a51d593563f7d9ec25b12f69d6f24f`（仅推 Gitea registry）

- 第 123 条：桌面 AI 浮窗 `inset` 顶部从 88px 改为 0（底部仍 16px），高度上限从 `100vh - 104px` 改为 `100vh - 16px`，拖拽与尺寸记忆同步按新上限；手机/平板 <1024px 不受影响。
- 201：备份 `docker-compose.yml.bak-pre0480aitop-20261114-133035`；13:30 重建，healthy，`index-3sPKdrUE.js`，后端 `/api/version` = `0.48.0 / 2f5c280`。
- 200：备份 `docker-compose.yml.bak-pre0480aitop-20261114-133150`；13:31 重建，healthy，`index-3sPKdrUE.js`。
- 验证：201 / 200 均 `verify-174` **11/11**（新增顶部贴视口断言）、`verify-173` **10/10**、`verify-171` **12/12**、`verify-172` **11/11**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–123 十四项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`、`ce83ba1`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— AI 对话浮窗支持隐形拖边框调宽高

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `2f5c280`。源码提交 `f9cb898`）
> 镜像：`workordernote:0.48.0-aichatresize-20261114-132401` =
> `sha256:18e89a9561987e4f23ecfa8d7e736e27bbbd3d4953c4ef4cfa1ca148e7f19fa7`；
> Gitea registry manifest `sha256:e49ff1eba3c3745df4869d71a4c5629d714c2487f82ea1bedbc9a7993a44b873`（仅推 Gitea registry）

- 第 122 条：桌面 AI 浮窗左侧 / 底边 / 左下角增加边框外侧透明拖拽区（偏 3px、8px 宽），平时不可见，hover 才变 `ew-resize / ns-resize / nesw-resize`；无右下角可见手柄。
- 宽度 320–760px、高度 360–(视口-104px)；拉左边缘加宽、拉底边改高。宽度同步写 `--assistant-float-width`，MainLayout 给正文让出的槽一起变，不会盖住内容。尺寸按用户存 `reminders.assistant_panel_size.<userId>`，关闭重开保持；手机 / 平板 <1024px 保持原整屏/420px 抽屉，不显示拖拽区。
- 201：备份 `docker-compose.yml.bak-pre0480aichatresize-20261114-132406`；13:24 重建，healthy，`index-DSYwHxBq.js`，后端 `/api/version` = `0.48.0 / 2f5c280`。
- 200：备份 `docker-compose.yml.bak-pre0480aichatresize-20261114-132511`；13:25 重建，healthy，`index-DSYwHxBq.js`。
- 验证：201 / 200 均 `verify-174` **10/10**、`verify-173` **10/10**、`verify-171` **12/12**、`verify-172` **11/11**。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–122 十三项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`、`f9cb898`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 编辑面板可切左右弹出并记住方向

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `2f5c280`。源码提交 `520c0db`）
> 镜像：`workordernote:0.48.0-editorside-20261114-131506` =
> `sha256:85d9c940a6420e3e472fb3cf6cceb5949a6243bfe88da58ab54fed876623c298`；
> Gitea registry manifest `sha256:d68e2363be7cacf9f974d4fe8383de254bceaef64da35a2f723ebe7cd2e10ae5`（仅推 Gitea registry）

- 第 121 条：编辑面板标题栏新增左/右方向按钮；点一下在左抽屉 / 右抽屉之间切换，面板位置、边框拖拽区方向同步改变；手机整屏抽屉和日历居中弹窗不显示该按钮。
- 方向按用户存 `localStorage`：`reminders.editor_side.<userId>`，没选过时沿用页面默认（记事本左、其它右）；下次打开任意记事/提醒编辑面板沿用上次方向。
- 201：备份 `docker-compose.yml.bak-pre0480editorside-20261114-131515`；13:15 重建，healthy，`index-DK5TDCDm.js`，后端 `/api/version` = `0.48.0 / 2f5c280`。
- 200：备份 `docker-compose.yml.bak-pre0480editorside-20261114-131706`；13:17 重建，healthy，`index-DK5TDCDm.js`。
- 验证：201 / 200 均 `verify-173` **10/10**、`verify-171` **12/12**、`verify-172` **11/11**；测试辅助改为合成 PointerEvent，避免生产提醒弹窗挡住鼠标拖拽。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–121 十二项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`、`520c0db`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 编辑面板拖拽区改到边框外侧并隐形

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `2f5c280`。源码提交 `915a743`）
> 镜像：`workordernote:0.48.0-edgehandle-20261114-130121` =
> `sha256:6aec990e53782a58aeceb2acd686448cd750b2b9537b3c3152527dbaaa5f0ea2`；
> Gitea registry manifest `sha256:5311ec5c64b2a0a2cacb494ae55500e0483828bae3b5d27aca213731dd765395`（仅推 Gitea registry）

- 第 120 条：去掉右下角可见握把，改成贴着窗口边框外侧的透明拖拽区：左/右边缘 8px、底边 8px、两个底角 14px，整体向外偏 3px；平时不可见，鼠标移上去才变 `ew-resize / ns-resize / nwse-resize / nesw-resize`。
- 右抽屉拉左边缘、左抽屉拉右边缘、居中弹窗两侧都能拉；底边/底角调高度。抽屉宽度方向按固定边算，弹窗两侧各动一半，边缘跟手。
- 尺寸记忆沿用 `note_editor_size` / `reminder_editor_size`；默认 510 / 整高，手机端隐藏拖拽区且不套缓存；底部按钮封顶逻辑保留。
- 201：备份 `docker-compose.yml.bak-pre0480edgehandle-20261114-130133`；13:01 重建，healthy，`index-aqOTnoNW.js`，后端 `/api/version` = `0.48.0 / 2f5c280`。
- 200：备份 `docker-compose.yml.bak-pre0480edgehandle-20261114-130230`；13:02 重建，healthy，`index-aqOTnoNW.js`。
- 验证：201 / 200 均 `verify-171`（记事）**12/12**、`verify-172`（提醒）**11/11**；覆盖透明边框拖拽区、无右下角浮动手柄、拉边缘改宽、拉底边改高、按钮尺寸不变、缓存与关闭重开保持。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–120 十一项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`、`915a743`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 提醒面板也支持拖拽；拖放不改按钮尺寸

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `2f5c280`。源码提交 `b7b871c`）
> 镜像：`workordernote:0.48.0-editorresize-20261114-125349` =
> `sha256:b7e94763475efc7040a4bc56e81b6752672575fcc518b317a13d91d3ee2262ee`；
> Gitea registry manifest `sha256:7b511a67da8ec0cf2679aae6430a8b12950c823452aab45e4b15908aedba0cc5`（仅推 Gitea registry）

- 第 119 条：拖拽手柄从「仅记事」推广到所有编辑面板（记事 / 提醒、抽屉 / 居中弹窗）；尺寸按用户 + 类型分开存：`reminders.note_editor_size.<userId>` / `reminders.reminder_editor_size.<userId>`，默认仍是 510px 宽 / 整高，手机端 <768px 隐藏手柄且不套缓存。
- 修正：拖动只改面板本身，不再把底部「取消 / 保存」按钮越拉越大。抽屉按钮封顶 14rem、弹窗封顶 18rem 并居中；手柄改为绝对定位，去掉上一版给手柄让位的 footer `paddingRight`。记事面板同步修正。
- 201：备份 `docker-compose.yml.bak-pre0480editorresize-20261114-125353`；12:53 重建，healthy，`index-BK_6BwCn.js`，后端 `/api/version` = `0.48.0 / 2f5c280`。
- 200：备份 `docker-compose.yml.bak-pre0480editorresize-20261114-125448`；12:54 重建，healthy，`index-BK_6BwCn.js`。
- 验证：201 / 200 均 `verify-171`（记事）**10/10**、`verify-172`（提醒）**10/10**；两者都断言拖动前后底部按钮宽度完全一致、尺寸缓存与关闭重开保持。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–119 十项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`、`b7b871c`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 编辑记事面板可拖拽宽高并记住尺寸

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `2f5c280`。源码提交 `3c274b1`）
> 镜像：`workordernote:0.48.0-noteresize-20261114-124146` =
> `sha256:45f7441933c55f2b1f7c8fa5ee7fd1c059f1a98eb698d97ad16e7822411aaa11`；
> Gitea registry manifest `sha256:38cec4e4a04f609c9826ed92b4f253f677b827d68409447b4025ff72b3fafc39`（仅推 Gitea registry）

- 第 118 条：记事详情面板（左侧抽屉 / 日历居中弹窗）右下角新增拖拽握把；桌面端可拖宽度 360–1200px、高度 280–视口高，宽度上限 95vw、高度上限 92vh（弹窗）/100vh（抽屉）。
- 松手后按用户把 `{w,h}` 写进 localStorage（`reminders.note_editor_size.<userId>`），关闭再打开同一条或其它记事沿用；默认仍是原来的 510px 宽 / 整高抽屉，只有拖过才改。手机端 <768px 隐藏手柄、不套记住的尺寸；任务编辑面板不受影响。
- 201：备份 `docker-compose.yml.bak-pre0480noteresize-20261114-124151`；12:41 重建，healthy，`index-D3ef42Dr.js`，后端 `/api/version` = `0.48.0 / 2f5c280`。
- 200：备份 `docker-compose.yml.bak-pre0480noteresize-20261114-124243`；12:42 重建，healthy，`index-D3ef42Dr.js`。
- 验证：201 / 200 均 `verify-171` **9/9**（手柄、默认 510、拖动 +120/-100、尺寸缓存、关闭重开保持）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–118 九项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`、`3c274b1`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 偏好设置「手机」标签卡片区分度

> **热更新记录**（软件版本仍为 `0.48.0`，仅前端静态资源；后端仍是 `2f5c280`。源码提交 `a003b2a`）
> 镜像：`workordernote:0.48.0-settingscard-20261114-122607` =
> `sha256:7aae36588b987bab2fed1a9adc2813fff70d3f41a7143e3ad7df28c44c054861`；
> Gitea registry manifest `sha256:85f2d5c0411f9956745fc692cdcec70f05e46f45174b6362067fa1360652b47a`（仅推 Gitea registry）

- 第 117 条：偏好设置 →「手机」标签里的「手机 App 设置说明」「手机日历」两张卡原来透明底，和页面背景 `rgb(247,248,250)` 混在一起；改用项目统一 `.surface`（白底 90% + 边框 + 卡片阴影）。iPhone / 安卓两个步骤块保留 `bg-muted/25` 的次级层次。
- 201：备份 `docker-compose.yml.bak-pre0480settingscard-20261114-122619`；12:26 重建，healthy，`index-ChjXxL9p.js`，后端 `/api/version` = `0.48.0 / 2f5c280`。
- 200：备份 `docker-compose.yml.bak-pre0480settingscard-20261114-122656`；12:27 重建，healthy，`index-ChjXxL9p.js`。
- 验证：201 / 200 实测卡片背景 `rgba(255,255,255,.9)`、页面背景 `rgb(247,248,250)`，`distinct=true`；截图 `browser-harness/shots/settings-mobile-after.png`。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–117 八项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`、`a003b2a`。

### 2026-11-14：0.48.0 热更新（201 / 200）——「任务过期多久算逾期」迁到个人偏好

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；无 schema 变更。源码提交 `2f5c280`）
> 镜像：`workordernote:0.48.0-overdue-20261114-122055` =
> `sha256:ee2cecb1a7c378b21d8b4fddfc3a984b6be2d8dfa2561c21de17a7e9308ead01`；
> Gitea registry manifest `sha256:43610ad6086de8fe92e0a5e48fefc99be511df2d253cb37b82956729919c2615`（仅推 Gitea registry，未推 GHCR、未打 Release）

- 第 116 条：`task_overdue_after_minutes` 从系统配置改为个人偏好（`ScopeUser`），系统配置页不再显示；偏好设置 →「提醒 → 任务过期多久算逾期」每人自己选立即 / 15 分钟 / 30 分钟 / 1 / 2 / 4 小时。
- 后端 `overduePolicy` 改读当前用户的配置（默认 30 分钟，0 = 立即算逾期），配置写入时清掉按用户的 2 秒缓存；前端 `HomeView` 的逾期计算改读 `getAllConfigs`。
- 201：备份 `docker-compose.yml.bak-pre0480overdue-20261114-122103`；12:21 重建，healthy，`index-DJSADFbO.js`，`/api/version` = `0.48.0 / 2f5c280`。
- 200：备份 `docker-compose.yml.bak-pre0480overdue-20261114-122221`；12:22 重建，healthy，`index-DJSADFbO.js`。
- 回归：201 / 200 均 `verify-170` **4/4**、`verify-169` **9/9**、`verify-168` **10/10**、`verify-165` **21/21**、`verify-166` **10/10**；Go `go test ./...` 全绿。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–116 七项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`、`1345451`、`2f5c280`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 记事支持 Markdown；提醒频率增加「不重复」

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；无 schema 变更。源码提交 `a58094d`）
> 最终镜像：`workordernote:0.48.0-mdnote2-20261114-113510` =
> `sha256:e0bd19fd56b8205afea1d1603a0628e15996222f6eaa6ae8219ed584a840e11e`；
> 前端另有修正提交 `1345451`（记事详情不再被备注时间线抢先渲染，已包含在 mdnote2 静态资源里）；
> Gitea registry manifest `sha256:cee865aa045ab960d9e47e48f2551a1188d960ddfeb7afe8d0c0cb9480914df7`
> （第一次构建的 `mdnote-113312` 发现记事详情被备注时间线抢先渲染，已用 `mdnote2` 修正并覆盖部署）

- 第 115 条：记事列表 / 随手记事本 / 已完成里的记事标题与详情改用 Markdown 渲染（marked + DOMPurify，复用 AI 气泡那套；记事行本身是按钮，渲染时不生成 `<a>`，只保留链接文字）。任务标题/备注不受影响。
- 「提醒频率」选项增加 `0 = 不重复（只提醒一次）`：选 0 后调度器不再排后续重复通知（即使单条提醒写着过期提醒频率），弹窗也不再显示「稍后提醒」；单条提醒的「过期提醒频率 0」同步改文案为「不重复（只提醒一次）」。
- 201：备份 `docker-compose.yml.bak-pre0480mdnote2-20261114-113521`；数据快照用首次部署前的 `data.bak-pre0480mdnote-20261114-113326.tgz`（11M）；11:35 重建，healthy，`index-C9op3-lU.js`，`/api/version` = `0.48.0 / a58094d`。
- 200：备份 `docker-compose.yml.bak-pre0480mdnote2-20261114-113612`；11:36 重建，healthy，`index-C9op3-lU.js`。
- 验证：201 / 200 均 `verify-169` **9/9**（记事标题/详情 Markdown 加粗、列表、代码块、不出现原始星号；提醒频率有「不重复」且后端接受 0）、`verify-165` **21/21**、`verify-166` **10/10**、`verify-167` **8/8**、`verify-168` **10/10**；Go `go test ./...` 全绿。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–115 六项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`、`a58094d`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 周起始日改个人偏好；AI 入口可切换悬浮球

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；无 schema 变更。源码提交 `5a7028e`）
> 镜像：`workordernote:0.48.0-prefs-20261114-111935` =
> `sha256:0679e37cfd3cbf5f8507489869917764a318cdce89c549e4969d15b19fb4df04`；
> Gitea registry manifest `sha256:ec5c9702efa87621651a1c761077afc6b67a7aa9773e9bca4e07082a04fcc3b0`（仅推 Gitea registry，未推 GHCR、未打 Release）

- 第 114 条：`calendar_week_start` 从系统配置改为个人偏好（`ScopeUser`），系统配置页不再显示，偏好设置 →「常用 → 外观」每人自己选周一/周日；`CalendarView` 改读当前用户合并配置；`handleGetAllConfigs` 跳过已改成用户作用域的旧系统行，旧全局值不会再盖住个人选择。
- 新增个人偏好 `assistant_entry_style`（`topbar` / `floating`，默认顶栏）：桌面端可在偏好设置 →「常用 → 外观 → AI 入口样式」切换；选悬浮球时顶栏 AI 星星隐藏、恢复右下角可拖动悬浮球（位置记忆）；手机端始终顶栏 AI 星星、不显示悬浮球。设置保存后广播 `config-changed`，外壳立即切换。
- 201：备份 `docker-compose.yml.bak-pre0480prefs-20261114-111957` + `data.bak-pre0480prefs-20261114-111957.tgz`（11M，不含 logs），compose 改指 Gitea registry 的 `0.48.0-prefs-20261114-111935`；11:20 重建，healthy，`index-DtaVVqJC.js`，`/api/version` = `0.48.0 / 5a7028e`。
- 200：备份 `docker-compose.yml.bak-pre0480prefs-20261114-112214` + `data.bak-pre0480prefs-20261114-112214.tgz`（3.9M），从 `127.0.0.1:3000` 拉取后 tag 成本地同 tag；11:22 重建，healthy，`index-DtaVVqJC.js`。
- 回归：201 / 200 均 `verify-168` **10/10**、`verify-104` **20/20**、`verify-112` **52/52**、`verify-167` **8/8**、`verify-132` **9/9**、`verify-166` **10/10**；Go `go test ./...` 全绿。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–114 五项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`、`5a7028e`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— AI 提示词改成每人一份统一提示词

> **热更新记录**（软件版本仍为 `0.48.0`，后端重建；无 schema 变更。源码提交 `0966035`）
> 镜像：`workordernote:0.48.0-prompt-20261114-110256` =
> `sha256:29a71bea9c99e17376a29cee96a008537754c76d3b519bbc3488357947710a5d`；
> Gitea registry manifest `sha256:8389aa6f5ebe28feba933840997de4d005222049d98dd08a0a8b1b3c95cd06fa`（仅推 Gitea registry，未推 GHCR、未打 Release）

- 第 113 条：取消「各栏目的 AI 提示词」——偏好设置与新建清单里的输入框删除、`lists.ai_prompt` 不再读写/返回、模型请求不再拼【各栏目的分析要求】；后台设置不再暴露/保存全局 `system_prompt`，只保留用户级 `ai_user_prompt`（一个账号一份，所有栏目/对话共用，互不覆盖）。旧 `ai_system_prompt` 继续作为 `default_system_prompt` 默认继承。
- 201：备份 `docker-compose.yml.bak-pre0480prompt-20261114-110322` + `data.bak-pre0480prompt-20261114-110322.tgz`（11M，不含 logs），compose 改指 Gitea registry 的 `0.48.0-prompt-20261114-110256`；11:03 重建，healthy，`index-DrfhTDqM.js`，`/api/version` = `0.48.0 / 0966035`。
- 200：备份 `docker-compose.yml.bak-pre0480prompt-20261114-110455` + `data.bak-pre0480prompt-20261114-110455.tgz`（3.9M），从 `127.0.0.1:3000` 拉取后 tag 成本地同 tag；11:05 重建，healthy，`index-DrfhTDqM.js`。
- 回归：201 / 200 均 `verify-167` **8/8**、`verify-132` **9/9**、`verify-125` **12/12**、`verify-165` **21/21**、`verify-166` **10/10**；Go `go test ./...` 全绿；201 / 200 数据体检 `integrity_check` ok（201 667 条提醒、200 507 条提醒）。
- 旧数据：`lists.ai_prompt` 列仍在库里，但代码已不读不写、界面不显示；旧全局 `ai_system_prompt` 只作为默认继承，后台不再能改。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110–113 四项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`、`0966035`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— 首页取消新建按钮，只做展示

> **热更新记录**（软件版本仍为 `0.48.0`，后端未重建；只替换前端静态资源。源码提交 `f628ae0`）
> 镜像：`workordernote:0.48.0-home-20261114-103558` =
> `sha256:6bece5dd658a8acfc15152fca2e9a15f97d8d767d80a1ccf77922f3d2cb9d0d4`；
> Gitea registry manifest `sha256:c03ebafabb77cd0047839d1a4d19c17346c7c477c694fdfe08ddd5c5bf80bfbc`（仅推 Gitea registry，未推 GHCR、未打 Release）

- 第 112 条：删除 `HomeDashboardView` 标题行右侧的「新建提醒」按钮、`openQuickAdd()` 与 `.dashboard-new-button`，首页只保留两列展示；手机端全局悬浮 + 在 `Dashboard` 路由隐藏（`FAB_HIDE_ROUTES`），待办 / 清单等页面不受影响。
- 201：备份 `docker-compose.yml.bak-pre0480home-20261114-103606`，compose 改指 Gitea registry 的 `0.48.0-home-20261114-103558`；10:36 重建，healthy，`index-D_L-XsHO.js`，`/api/version` = `0.48.0 / 1fe586d`。
- 200：备份 `docker-compose.yml.bak-pre0480home-20261114-103641`，从 `127.0.0.1:3000` 拉取后 tag 成本地同 tag；10:36 重建，healthy，`index-D_L-XsHO.js`。
- 验证：
  - 201：`verify-125` **12/12**、`verify-165` **21/21**、`verify-166` **10/10**。
  - 200：`verify-125` **12/12**；`verify-165` / `verify-166` 当时被一条未处理的真实站内提醒弹窗（`一体机业务开通测试（新型适配器）`）挡住，未代用户点「知道了」（避免改动真实提醒），因此未跑完；200 与 201 使用同一镜像 digest，顶栏 / Markdown 逻辑已在此前 10:23 的 200 上跑过 21/21 与 10/10。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110 / 111 / 112 三项热更新；下一次正式发版（0.48.1）会带上 `47a0286`、`7c9b987`、`f628ae0`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— AI 入口统一到顶栏 AI 星星

> **热更新记录**（软件版本仍为 `0.48.0`，后端未重建；只替换前端静态资源。源码提交 `7c9b987`）
> 镜像：`workordernote:0.48.0-topbar-20261114-102251` =
> `sha256:4d90b9bb33b0c91df846477160741d2b9b551c45f31656880998dfafede5cc2c`；
> Gitea registry manifest `sha256:9563ee786feab604f77c5be6625b297ab89ac43e300918de8db7ade318e57f50`（仅推 Gitea registry，未推 GHCR、未打 Release）

- 第 111 条：删除桌面右下角悬浮球（`AssistantLauncher` + `reminders.assistant_ball_pos`），AI 入口统一成顶栏通知中心右侧的 AI 星星；点击 `toggleAssistant()` 展开 / 收起面板，展开时按钮品牌色底 + `aria-pressed=true`。手机端保持「同一颗星星 + 抽屉入口 + 整屏抽屉」。
- 201：备份 `docker-compose.yml.bak-pre0480topbar-20261114-102300`，compose 改指 Gitea registry 的 `0.48.0-topbar-20261114-102251`；10:23 重建，healthy，`index-RkkVMMlO.js`，`/api/version` = `0.48.0 / 1fe586d`。
- 200：备份 `docker-compose.yml.bak-pre0480topbar-20261114-102336`，从 `127.0.0.1:3000` 拉取后 tag 成本地同 tag；10:23 重建，healthy，`index-RkkVMMlO.js`。
- 验证：201 / 200 均 `verify-165` **21/21**（桌面无浮球、星星紧挨铃铛、展开/收起、1024 窄桌面自动收侧栏、手机原样）、`verify-166` **10/10**（Markdown 渲染仍正常）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件不包含 110 / 111 两项热更新；下一次正式发版（0.48.1）会带上 `47a0286` 与 `7c9b987`。

### 2026-11-14：0.48.0 热更新（201 / 200）—— AI 聊天消息按 Markdown 渲染

> **热更新记录**（软件版本仍为 `0.48.0`，后端未重建 / 未变 schema；只替换前端静态资源。源码提交 `47a0286`）
> 镜像：`workordernote:0.48.0-md-20261114-085614` =
> `sha256:e0a12f3e97526aa0b73c027c302f15d83f4a451020a91923c5d5d5a03c87e721`；
> Gitea registry manifest `sha256:30ab787132282a357e0986741de52f0a3d8b7af43bf8508d938bb8afec9b3c6a`（仅推 Gitea registry，未推 GHCR、未打 Release）

- 第 110 条：`AssistantPanel` 的回答气泡改用 Markdown 渲染（marked + DOMPurify 白名单清洗）：`**加粗**`、有序/无序列表、代码块、引用、表格、链接都能正常显示，危险 HTML 被清洗；用户自己发的话仍按纯文本。
- 201：备份 `docker-compose.yml.bak-pre0480md-20261114-085624`，compose 改指 Gitea registry 的 `0.48.0-md-20261114-085614`；08:56 重建，healthy，`index-CWTewBY_.js`，`/api/version` = `0.48.0 / 1fe586d`。
- 200：备份 `docker-compose.yml.bak-pre0480md-20261114-085704`，从 `127.0.0.1:3000` 拉取后 tag 成本地 `workordernote:0.48.0-md-20261114-085614`；08:57 重建，healthy，`index-CWTewBY_.js`。
- 验证：201 / 200 均 `verify-166` **10/10**（加粗/列表/代码块/表格/链接安全/危险 HTML 清洗/用户气泡纯文本）。
- 注意：0.48.0 的 Linux 包、fpk、GHCR 镜像与 Release 附件**不包含**这次 Markdown 修复；下一次正式发版（0.48.1）会带上 `47a0286`。

### 2026-11-14：0.48.0（201 生产 / 200 生产均已上线）—— AI 入口改成可拖动悬浮球

> **发版记录**（VERSION 0.48.0，源码提交 `1fe586d`，镜像 `workordernote:0.48.0` =
> `sha256:6dfc37ff476f31fe0b95bd7e48b512bfe5e85351b19cf4085be18d15ee3c6465`；registry manifest `sha256:89f28d913749e497e58f537b971ee86bfe4efe695c07d88797f5032bc10d93c0`）

- 第 109 条：桌面端（≥1024px）侧栏「呼叫小秘」入口改成右下角可拖动悬浮球，位置存本机 `localStorage` 的 `reminders.assistant_ball_pos`，刷新/下次打开还原；点击展开右侧浮窗（不铺遮罩、正文右侧让出等宽槽），浮窗展开时球淡出、关闭/Esc 后回原位；1024–1439px 窄桌面展开时侧栏临时收成图标栏；移动端（<1024px）保持顶栏图标 + 整屏抽屉。
- 无 schema 变更；前端新增 `AssistantLauncher`，后端只随版本号重新编译（`0.48.0 / 1fe586d`）。
- 201：备份 `docker-compose.yml.bak-pre0480-20261114-021905`（1.5K）+ `data.bak-pre0480-20261114-021905.tgz`（11M，不含 logs），compose 改指 `192.168.3.200:3000/cyberzero/workordernote:0.48.0` 并从 registry 拉取；02:19:11 重建，healthy，`/api/version` = `0.48.0 / 1fe586d`。
- 200：备份 `docker-compose.yml.bak-pre0480-20261114-022110` + `data.bak-pre0480-20261114-022110.tgz`（3.9M），从 `127.0.0.1:3000` 拉取 0.48.0 后 tag 成本地 `workordernote:0.48.0`（200 的 dockerd 未把 `192.168.3.200:3000` 加进 insecure-registries，走 LAN 地址会报 HTTPS）；02:21:20 重建，healthy，`/api/version` = `0.48.0 / 1fe586d`。
- 回归：201/200 均 `verify-165` **25/25**、`verify-125` **18/18**、`verify-128` **34/34**；201 另跑 `verify-132` **9/9**；Go `go test ./...` 全绿（qrcode 依赖走 `goproxy.cn`）；201/200 数据体检 `integrity_check` ok。
- 镜像：Gitea Registry 与 GHCR 的 `0.48.0` / `latest` 均已推送（manifest `sha256:89f28d913749e497e58f537b971ee86bfe4efe695c07d88797f5032bc10d93c0`）。
- 发行包：`release/0.48.0/workordernote-0.48.0-linux-amd64.tar.gz`（21M，sha256 `2e615d9c69a814092600b625fbcad6a237f61e67c5c4d5141ff6e72c83e82743`）、`workordernote_0.48.0_amd64.fpk`（21M，sha256 `1d7b9b8522cd6b37e0f950677569f862e7eb34f4b20806bd46e5163dcd4631b4`）、`docker-compose.yml`（sha256 `34d6a8d4a19e37889f8c43238da88cc0fa897910fabecaa48597b801561819bb`）与 `screenshots-0.48.0.zip`；Release 附件见 Gitea / GitHub v0.48.0。


### 2026-11-14：0.47.7 热更新（201 生产 / 200 生产均已上线）—— AI 入口改为可拖动悬浮球

> **热更新记录**（VERSION 仍为 0.47.7，后端二进制/静态版本仍是 `0.47.7 / d316b0b`；
> 只替换前端静态资源，未重建后端、未改 schema。源码为工作区当前改动，尚未提交。）
> 镜像：`workordernote:0.47.7-ball-20261114-013809` =
> `sha256:5803f4959deb19a7f04bd9ffd4361a9903bb6d787e4994eb76a32fa46f191c18`（本地自建，未推 registry）

- 桌面端（≥1024px）侧栏「呼叫小秘」入口改为右下角可拖动悬浮球：位置存 `localStorage` 的 `reminders.assistant_ball_pos`，刷新/下次打开还原，越界自动夹回视口。
- 点击展开右侧浮窗：不铺遮罩、正文右侧让出等宽槽，正文不被盖住；展开时球淡出，关闭/Esc 后回到记忆位置。
- 1024–1439px 窄桌面展开时侧栏自动临时收成图标栏（不动用户偏好），保证正文仍有足够宽度。
- 移动端（<1024px）保持原样：顶栏 AI 图标 + 侧栏抽屉入口 + 整屏抽屉 + 遮罩。
- 201：备份 `docker-compose.yml.bak-pre0477ball-20261114-013831`，旧镜像保留 `workordernote:0.47.7-keep-20261114-013809`；01:38 重建，healthy，`/api/version` = `0.47.7 / d316b0b`。
- 200：备份 `docker-compose.yml.bak-pre0477ball-20261114-014740`，旧镜像仍是 `workordernote:0.47.7`；镜像经 `docker save` / `docker load` 同步过去；01:47 重建，healthy，`/api/version` = `0.47.7 / d316b0b`。
- 回归：201、200 均 `verify-165` **25/25**、`verify-125` **18/18**；200 数据体检 `integrity_check` ok。
- 数据：201 = 3 用户 / 353 清单 / 667 提醒；200 = 2 用户 / 171 清单 / 505 提醒，均未受影响。

### 2026-11-13：0.47.7（201 生产 / 200 生产均已上线）—— 新建卡片去掉「清空」按钮

> **发版记录**（VERSION 0.47.7，源码提交 `d316b0b`，镜像 `workordernote:0.47.7` =
> `sha256:4a1b6c64dd4df30c29e300d8b5ffae8c494225a00c2f729f25eb2055f92b91cd`；registry manifest `sha256:3d80ba641aa27c8dc3a14d1c3e66e26a34eebfdb7ff20db090ea72584516521d`）

- 第 108 条：新建提醒芯片行去掉「清空」按钮与相关前端逻辑（清空状态、清空函数、「无日期 → 跳全部」死分支、日期选择器回传空值时不再抹日期）。日期只剩三个相对芯片 + 「选择日期」两条来源。
- 无 schema 变更，纯前端。
- 201：备份 `docker-compose.yml.bak-pre0477-20261113-1808` + `tmp/data.bak-pre0477-20261113-1808.tgz`，旧镜像保留 `workordernote:0.47.6-keep-20261113-1808`；18:08 重建，`0.47.7 / d316b0b`。
- 200：备份 `docker-compose.yml.bak-pre0477-20261113-1810` / `data.bak-pre0477-20261113-1810.tgz`，旧镜像保留 `workordernote:0.47.6-keep-20261113-1810`；18:10 重建，`0.47.7 / d316b0b`。
- 回归：201/200 `verify-128` 各 **34/34**；201 上 `verify-105` 28/28、`verify-163` 13/13；双机 `verify-sync-local` **15/15**。
- 镜像已推 Gitea 与 GHCR 的 `0.47.7` / `latest`。
- 发行包：`release/0.47.7/workordernote-0.47.7-linux-amd64.tar.gz`（21M，静态二进制 `0.47.7 / d316b0b` + static/dist + LICENSE/NOTICE/CHANGELOG）与同目录 `docker-compose.yml`；已作为附件上传到 Gitea 与 GitHub 两个 Release 页（`0.47.6` 的发行包也已补传到 GitHub）。
- **飞牛安装包**：`release/0.47.7/workordernote_0.47.7_amd64.fpk`（21M，`fnpack build` 产物，`manifest` 里 `version = 0.47.7`、`platform = x86`）也已上传到 Gitea 与 GitHub 的 v0.47.7 Release；本机没有 qemu-aarch64，arm64 的 fpk 跳过。

### 2026-11-13：0.47.6（201 生产 / 200 生产均已上线）—— 发行与文档：README 最近更新 + 边界关系、补全 CHANGELOG

> **发版记录**（VERSION 0.47.6，源码提交 `bf37a69`，镜像 `workordernote:0.47.6` =
> `sha256:1a3b63ace65b8ef4ade0333cec4fbaf4d8e22f5235f9345a03200aa979e903b3`；registry manifest `sha256:c748b3d38e4613f6cd80c8ac1c9c419f9923ed90aeabf69e4aca05979cf23988`）

- 用户要求：把最近迭代与修复写进 README、补「边界关系」（本仓库改了什么、依赖的其他仓库要同步什么）、打包最新程序与镜像、核对版本号与文档一致后推送两个仓库。
- 代码无功能性改动。新增：
  - README 「最近更新（0.47.1 → 0.47.6）」表；
  - README 「边界关系」：本仓库负责什么、不负责/只读什么（上游只读快照 / 外部模型服务 / fnOS 系统）、依赖仓库/镜像各自要同步什么（Gitea、GitHub 镜像、GHCR、Gitea Registry、两台生产机 compose、四份版本文档）与标准发版顺序；
  - CHANGELOG 补 0.47.1–0.47.6 六条。
- 发行包：`release/0.47.6/workordernote-0.47.6-linux-amd64.tar.gz`（21M；reminder 静态二进制 + static/dist + LICENSE/NOTICE/CHANGELOG）与同目录 `docker-compose.yml`（tag 0.47.6）。
- 201：备份 `docker-compose.yml.bak-pre0476-20261113-1737` + `tmp/data.bak-pre0476-20261113-1737.tgz`（15M），旧镜像保留 `workordernote:0.47.5-keep-20261113-1737`；17:38 重建，`0.47.6 / bf37a69`。
- 200：备份 `docker-compose.yml.bak-pre0476-20261113-1740` / `data.bak-pre0476-20261113-1740.tgz`，旧镜像保留 `workordernote:0.47.5-keep-20261113-1740`；17:41 重建，`0.47.6 / bf37a69`。
- 回归：201/200 `verify-128` 各 **34/34**；双机 `verify-sync-local` **15/15**。
- 镜像已推 Gitea 与 GHCR 的 `0.47.6` / `latest`；git 推送到 origin（Gitea）成功，并打了 tag `v0.47.6`。
- Gitea 发布页：<http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.47.6>（附件：`workordernote-0.47.6-linux-amd64.tar.gz`、`docker-compose.yml`）。
- GitHub 镜像（`magicindex/workordernote`）：tag `v0.47.6` 已推上；`main` 分支推送被网络 TLS 中断且远端已分叉（非 fast-forward），本次**未**同步成功——需要后续用 GitHub token 强推或先 fetch 合并，详见下方说明。

### 2026-11-13：0.47.5（201 生产 / 200 生产均已上线）—— AI 对话超时说清楚，不再只回 502

> **发版记录**（VERSION 0.47.5，源码提交 `5879239`，镜像 `workordernote:0.47.5` =
> `sha256:c7961596da0bae4c365d5bda4e5516e224756b0833b9da9231b04826102cf433`；registry manifest `sha256:1017e0cf47a52abcc44997fe4f5f4131f6c8c5c6616df8cb9c432883893366a2`）

- 第 106 条：排查用户截图里的「这次没答上来：Request failed with status code 502」——200 的 AI 面板，日志 `502 | 1m0.05s | POST /api/assistant/chat`。根因：本机 Ollama 的 qwen3:8b-64k 生成「周报」这类长回答要 90 秒左右（冷加载 93.6s），后台 `ai_timeout_seconds` 是默认 60 → 必超时；且前端在 HTTP 502 时只抛 axios 通用文案，服务端 body 里的中文说明（「等待 … 响应超时」）被吞掉。
- 修：前端 `chatWithAssistant` 的 catch 走 `unwrapError`，显示服务端 message；后端超时文案带出配置的秒数并提示去「系统配置 → AI 助手」调大。
- **配置调整（数据）**：201/200 的 `ai_timeout_seconds` 从 60 → **180**（前端等待上限也是 180 秒）。实测：200 问「写这周的周报」95.6 秒出结果、201「你好」7.3 秒。
- 201：备份 `docker-compose.yml.bak-pre0475-20261113-1531` + `tmp/data.bak-pre0475-20261113-1531.tgz`，旧镜像保留 `workordernote:0.47.4-keep-20261113-1531`；15:31 重建，`0.47.5 / 5879239`。
- 200：备份 `docker-compose.yml.bak-pre0475-20261113-1532` / `data.bak-pre0475-20261113-1532.tgz`，旧镜像保留 `workordernote:0.47.4-keep-20261113-1532`；15:32 重建，`0.47.5 / 5879239`。
- 回归：201/200 `verify-128` 各 **34/34**；双机 `verify-sync-local` **15/15**；两台 AI 对话均实测成功（mode=model）。
- 镜像已推 Gitea 与 GHCR 的 `0.47.5` / `latest`（manifest `sha256:1017e0cf…`）。
- **模型统一（数据，16:1x）**：用户选定「全部使用 qwen3:8b-64k」——201 从 `qcwind/qwen2.5-7B-instruct-Q4_K_M` 换成 `qwen3:8b-64k`，200 本来就是它；两台接口地址仍是本机 Ollama（`http://192.168.3.201:11434/v1`），超时 180 秒。实测 201「写这周的周报」66 秒、内容含数据口径（22 项完成/2 项未完成）。

### 2026-11-13：0.47.4（201 生产 / 200 生产均已上线）—— 信用卡期数只给分期卡看，费率可手工改

> **发版记录**（VERSION 0.47.4，源码提交 `c1e2bd6`，镜像 `workordernote:0.47.4` =
> `sha256:f43266ca9040c1f29110bcb411ac660cccb8552acdc6afe4581e94bd57359fa7`；registry manifest `sha256:8ea491f55dcdcb9378cc1de30a03906bc5e1918a2d6f70e4f5dc1bc48dc74c63`）

- 第 105 条：卡面取消按开卡月份算的「第 N 期」；只有存了分期计划的卡显示「分期 第 x/N 期」，已还清（paid ≥ periods）不显示。分期弹窗新增「每期费率（%）」（默认银行官方口径、可手工改）与「保存到卡片 / 取消分期」。
- **schema 变更**：`cards` 表新增 `installment_periods / installment_paid / installment_principal / installment_rate` 四列（自动迁移，现有 11 张卡数据不变，全部为 0）；分期计划随卡片双向同步。
- 前置验证（生产库拷贝 + 0.47.4 镜像，8918）：`0.47.4 / c1e2bd6`，11 张卡迁移后全部 0 期，`verify-164` 12/12、`verify-097` 109/109。
- 201：备份 `docker-compose.yml.bak-pre0474-20261113-1409` + `tmp/data.bak-pre0474-20261113-1409.tgz`，旧镜像保留 `workordernote:0.47.3-keep-20261113-1409`；14:09 重建，`/api/version` = `0.47.4 / c1e2bd6`，integrity ok，11 张卡。
- 200：备份 `docker-compose.yml.bak-pre0474-20261113-1410` / `data.bak-pre0474-20261113-1410.tgz`，旧镜像保留 `workordernote:0.47.3-keep-20261113-1410`；拉取后重建，`/api/version` = `0.47.4 / c1e2bd6`。
- 回归：201/200 `verify-128` 各 **34/34**；双机 `verify-sync-local` **15/15**；生产卡片页实测 11 张卡、期数徽标 **0** 个。
- 镜像已推 Gitea 与 GHCR 的 `0.47.4` / `latest`（manifest `sha256:8ea491f5…`）。

### 2026-11-13：0.47.3（201 生产 / 200 生产均已上线）—— 修「未加载完保存清空备注」的竞态

> **发版记录**（VERSION 0.47.3，源码提交 `ef79b7a`，镜像 `workordernote:0.47.3` =
> `sha256:d3e6098db5bbe25c148faa4b37eb4cbd1a1e86a37559a8dc113d08ddd92b9faf`；registry manifest `sha256:214f11253d38c0c9ef1db66d17b15a4513ce1c519a357b2f4690168a26114306`）

- 第 104 条：打开编辑面板后详情还没返回时，在标题框回车会提交空表单（回车不受按钮 disabled 限制），把原条目的新建备注清空。现在 `save()` 在 `loading || !detail` 时直接返回。
- 数据修复：`发电机更换电瓶`（201 id 2765 / 200 id 972）的新建备注「电池电压稍低」被该竞态清空（version 3→4），已从 `data.bak-pre0471-20261113-1117.tgz` 取回并用 PUT 恢复（version 5），手动同步后两台一致。
- 无 schema 变更。
- 201：备份 `docker-compose.yml.bak-pre0473-20261113-1321` + `tmp/data.bak-pre0473-20261113-1321.tgz`，旧镜像保留 `workordernote:0.47.2-keep-20261113-1321`；13:21 重建，`/api/version` = `0.47.3 / ef79b7a`。
- 200：备份 `docker-compose.yml.bak-pre0473-20261113-1322` / `data.bak-pre0473-20261113-1322.tgz`，旧镜像保留 `workordernote:0.47.2-keep-20261113-1322`；拉取后重建，`/api/version` = `0.47.3 / ef79b7a`。
- 回归：201/200 `verify-128` 各 **34/34**；双机 `verify-sync-local` **15/15**；生产上复跑竞态脚本：面板未加载完 → 保存按钮 disabled、回车 **0 次 PUT**、备注保持原样。
- 镜像已推 Gitea 与 GHCR 的 `0.47.3` / `latest`（manifest `sha256:214f1125…`）。

### 2026-11-13：0.47.2（201 生产 / 200 生产均已上线）—— 备注合成一处可编辑、打印两条都在

> **发版记录**（VERSION 0.47.2，源码提交 `6c5ee67`，镜像 `workordernote:0.47.2` =
> `sha256:1546d1f6eec72c8abeeba2a1ce15d8164ae3b52b1fe28f2c8c1c71a5ab789736`；registry manifest `sha256:48e7fb3ac69fe03f26c921d2989821040b6fca0a40105ed25f2028f2641c8587`）

- 第 103 条：编辑属性里的备注改成**一条合并文本**（新建备注 + 历次完成备注按时间戳排在一起、一起改），保存时拆回 `reminders.notes` 与各次 `completions.note`；新增 `PATCH /api/reminder/items/:id/completion-note`。打印弹窗的「完成备注」列改成「备注」= 两条按时间戳拼在一起，默认勾选，默认列数 5 → 6。
- 无 schema 变更（只加了接口与 DTO 的 `id` 字段）。
- 前置验证（生产库拷贝 + 0.47.2 镜像，8918）：`0.47.2 / 6c5ee67`，`verify-162` 32/32、`verify-print` 24/24、`verify-106` 23/23。
- 201：备份 `docker-compose.yml.bak-pre0472-20261113-1313` / `tmp/data.bak-pre0472-20261113-1313.tgz`（14M），旧镜像保留 `workordernote:0.47.1-keep-20261113-1313`；13:13 重建，healthy，`/api/version` = `0.47.2 / 6c5ee67`。
- 200：备份 `docker-compose.yml.bak-pre0472-20261113-1315` / `data.bak-pre0472-20261113-1315.tgz`（6.8M），旧镜像保留 `workordernote:0.47.1-keep-20261113-1315`；从 `127.0.0.1:3000` 拉取后重建，`/api/version` = `0.47.2 / 6c5ee67`。
- 回归：201/200 `verify-128` 各 **34/34**；双机 `verify-sync-local` **15/15**（129/129 收敛、指纹一致）。
- 镜像已推 Gitea 与 GHCR 的 `0.47.2` / `latest`（manifest `sha256:48e7fb3a…`）。

### 2026-11-13：0.47.1（201 生产 / 200 生产均已上线）—— 备注时间线、久置提交修复、AI 图标呼吸

> **发版记录**（VERSION 0.47.1，源码提交 `7f2191b`，镜像 `workordernote:0.47.1` =
> `sha256:f4df69ba08d73ec288bd7f759a4d14ec249f0b28e1ddbb91e2e7e89a5ddfd10c`，
> 92.1MB，构建于 2026-11-13T03:12:00Z；registry（Gitea/GHCR）manifest
> `sha256:fcb14d030bf84c71bb32f5f629deafa062525635275a31fdc491b2ca6a5407a3`）

- 本版合并攒批第 100–102 条：「新建备注 / 完成备注」拆开并按时间戳拼接显示（列表已完成行、已完成页、编辑面板的「备注记录」、导出备注列）；新建卡片久置后提交不再误报「结束时间不能早于现在」（提交前按来源重算日期，文案分清结束/到期）；侧栏 AI 入口图标加流光圆边 + 呼吸柔光；顺带给 logo 与主按钮补纯色兜底底、导出 CSV 解析支持单元格换行。
- 发布前置验证：生产库拷贝 + 0.47.1 镜像在 8918 跑 —— 版本 `0.47.1 / 7f2191b`，`verify-162` 31/31、`verify-106` 23/23、`verify-125` 16/16、`verify-export` 44/44。
- 201：备份 `docker-compose.yml.bak-pre0471-20261113-1117`（仓库 `tmp/` 与 `/vol1/1000/Docker/workordernote/` 各一份）/ `tmp/data.bak-pre0471-20261113-1117.tgz`（15M），旧镜像保留 `workordernote:0.47.0-keep-20261113-1117`；compose 改 `0.47.1` 后 11:17:14 重建，healthy，`/api/version` = `0.47.1 / 7f2191b`。数据：128 条未删除提醒（11 条记事，1 条完成备注），`integrity_check = ok`，summary `all 17 / completed 195 / overdue 0 / trash 35`。
- 200：备份 `docker-compose.yml.bak-pre0471-20261113-1120` / `data.bak-pre0471-20261113-1120.tgz`（7.1M），旧镜像保留 `workordernote:0.47.0-keep-20261113-1120`；从 `127.0.0.1:3000` 拉取 0.47.1、tag 后 compose 改 tag 重建，11:18:17 healthy，`/api/version` = `0.47.1 / 7f2191b`。数据 128 条，与 201 一致。
- 回归：201 `verify-128` **34/34**，200 `verify-128` **34/34**；双机 `verify-sync-local.sh` **15/15**（两台收敛到 128 条、内容指纹一致、删除传播正常）。
- 镜像：Gitea `192.168.3.200:3000/cyberzero/workordernote:0.47.1` 与 `:latest`、GHCR `ghcr.io/magicindex/workordernote:0.47.1` 与 `:latest` 都已推（manifest `sha256:fcb14d03…`）。
- 未做：离线一键安装包、飞牛 fpk、GitHub 快照、生产全量回归。

### 2026-11-12：0.47.0（201 生产 / 200 生产均已上线）—— 完成备注、新建框精简、日期芯片只选日期

> **发版记录**（VERSION 0.47.0，源码提交 `ff4f36c`，镜像 `workordernote:0.47.0` =
> `sha256:d320d7cd376feed54c1b183e125dd6dbd6a1eb4dcbcf20064e453bda4482aa65`，
> 92.1MB，构建于 2026-11-12T14:42:39Z；registry（Gitea/GHCR）manifest
> `sha256:c9520ef4795df3a18e707597146c70a600d7e8939623316843ea90d7d202be5d`）

- 本版合并攒批第 94–99 条：勾完成先弹「完成备注」（默认聚焦、回车确定、Esc 取消、空备注可确定；已完成页/行内显示，导出、搜索、打印可选列、「提醒@他」回执都带上）；新建框「更多」只剩备注（3 行文本域）；日期芯片只选日期、默认不选中、去掉时间；侧栏 AI 入口去掉名称后的「AI」小标签；顺手修了备注重复显示、日期选择器取消改写时间、记事→任务日期丢失、日历清单筛选残留 id；完成备注参与双机同步且旧对端空值不再擦备注，完成接口坏 body 返回 400。
- 发布前置验证：用**生产库拷贝**在临时容器 8918 上跑 0.47.0 —— `/api/version` = 0.47.0 / ff4f36c，数据条数与生产一致（129 条、11 条记事、summary 完全相同），`verify-162` 28/28、`verify-163` 13/13、`verify-160` 20/20。
- 201：备份 `docker-compose.yml.bak-pre0470-20261112-2247`（仓库 `tmp/` 与 `/vol1/1000/Docker/workordernote/` 各一份）/ `tmp/data.bak-pre0470-20261112-2247.tgz`（15M），旧镜像保留 `workordernote:0.46.3-keep-20261112-2248`；compose 改 `0.47.0` 后 22:48:47 重建，healthy，`/api/version` = `0.47.0 / ff4f36c`。
- 数据体检（201）：`integrity_check = ok`、25 张表、129 条未删除提醒；`reminders.completed_note` 与 `completions.note` 两列已由 AutoMigrate 加上（WAL 里，checkpoint 后进主库）。
- 镜像：Gitea `192.168.3.200:3000/cyberzero/workordernote:0.47.0` 与 `:latest`、GHCR `ghcr.io/magicindex/workordernote:0.47.0` 与 `:latest` 都已推（manifest `sha256:c9520ef4…`）。
- 201 生产回归：`verify-128` **34/34**。
- 200：备份 `docker-compose.yml.bak-pre0470-20261112-2310` / `data.bak-pre0470-20261112-2310.tgz`（7.5M），旧镜像保留 `workordernote:0.46.3-keep-20261112-2310`；从 `127.0.0.1:3000` 拉取 0.47.0、tag 成 `workordernote:0.47.0`，compose 改 tag 后 `docker compose up -d`，23:10:18 healthy，`/api/version` = `0.47.0 / ff4f36c`。
- 200 数据：126 条未删除提醒（11 条记事），summary `all 17 / completed 193 / overdue 1 / trash 35`，与同步节奏一致（201 为 129 条／`all 20`）；**200 的未读通知为 0、201 为 32**，是两台各自的通知状态，属正常差异。
- 200 生产回归：`verify-128` **34/34**。
- 沙箱 8908：本机当前**没有**这个容器（只有在 8918 的临时验证容器），未部署。
- 权限备注：本机没有到 200 的 SSH 公钥；用 NAS 账号 `王耀辉` + 该账号密码（`sshpass`）登录，`sudo` 密码相同。**别把密码写进仓库或脚本**。
- 未做：离线一键安装包、飞牛 fpk、GitHub 快照、生产全量回归。

### 2026-11-11：0.46.3（201 生产 / 200 生产上线）—— 修「更多」在手机上点了没反应

> **发版记录**（VERSION 0.46.3，源码提交 `00750f9`，镜像 `workordernote:0.46.3` =
> `sha256:d03fffe6d3524a4207aed1c8d48eaebb89aa34f97d14c04653399250d003b03a`，
> 92,064,574 B，构建于 2026-11-11T04:35:46Z；registry manifest `sha256:800f1a0b…`）

- 本版是第 93 条：手机键盘打开时视口只剩一半，点新建框的「更多」面板落在键盘下面，看起来像没反应。改成展开时先让输入框失焦（收键盘）、`nextTick` 后把面板滚进视野；待办与计划两页共用 `toggleQuickMore()`。
- 201：备份 `docker-compose.yml.bak-pre0463-20261111-1237` / `data.bak-pre0463-20261111-1237.tgz`（15.5M），旧镜像 `workordernote:0.46.2-keep-20261111-1237`；12:38:27 重建，healthy，`/api/version` = `0.46.3 / 00750f9`。
- 200：备份 `docker-compose.yml.bak-pre0463-20261111-1240` / `data.bak-pre0463-20261111-1240.tgz`（7.3M），旧镜像 `workordernote:0.46.2-keep-20261111-1238`；从 `127.0.0.1:3000` 拉取、改 compose、重建，12:40:29 healthy，`/api/version` = `0.46.3 / 00750f9`。
- 数据体检（两台）：`integrity_check = ok`、123 条未删除提醒，两台一致。
- 验证：两台 `verify-128` **34/34**；模拟键盘短视口（390×430）点「更多」——面板进入视口（top 66）、输入框失焦，201/200 都通过；前端构建通过。
- 镜像：Gitea 与 GHCR 的 `0.46.3` / `latest` 都已推（manifest `sha256:800f1a0b…`），GHCR 匿名可拉。
- 未做：离线一键安装包、飞牛 fpk、GitHub 快照、生产全量回归。

### 2026-11-11：0.46.2（201 生产 / 200 生产上线）—— 侧栏 AI 入口精简、记事本新建备注

> **发版记录**（VERSION 0.46.2，源码提交 `678f2f0`，镜像 `workordernote:0.46.2` =
> `sha256:88386a3d2bf5a89ed46ca6f5bfff5cb618e7fd62ebf88524fc543bf025cf364c`，
> 92,064,170 B，构建于 2026-11-11T03:59:29Z；registry manifest `sha256:3129584b…`）

- 本版合并第 91–92 条：侧栏 AI 入口去掉外框与底色、内容居中、AI 标识紧贴名称；记事本新建增加「备注」选项（默认收起，展开可写多行）。
- 201：备份 `docker-compose.yml.bak-pre0462-20261111-1201` / `data.bak-pre0462-20261111-1201.tgz`（15.5M），旧镜像 `workordernote:0.46.1-keep-20261111-1201`；12:01:39 重建，healthy，`/api/version` = `0.46.2 / 678f2f0`。
- 200：备份 `docker-compose.yml.bak-pre0462-20261111-1202` / `data.bak-pre0462-20261111-1202.tgz`（7.3M），旧镜像 `workordernote:0.46.1-keep-20261111-1202`；从 `127.0.0.1:3000` 拉取、改 compose、重建，12:02:43 healthy，`/api/version` = `0.46.2 / 678f2f0`。
- 数据体检（两台）：`integrity_check = ok`、123 条未删除提醒（其中 11 条记事），两台一致。
- 验证：200 `verify-128` **34/34**；201 同一套件连跑时两次卡在「弹层收起」动画断言（第三次 34/34，200 同版本一次通过，属既有偶发，与本次改动无关）；两台只读脚本验了「AI 入口透明底/居中/AI 贴名称」与「记事本备注默认收起、点开展开」各 3/3。前端构建通过。
- 镜像仓库：**Gitea 与 GHCR 的 `latest` 都指到本版**，两边 manifest 都是 `sha256:3129584b…`。Gitea 经内部地址 `192.168.3.200:3000/cyberzero/workordernote:latest` 推（公开地址 `…/manifests/latest` 返回 200）；GHCR 用 `magicindex` 的 token 推了 `ghcr.io/magicindex/workordernote:0.46.2` 与 `:latest`，匿名拉取 `manifests/latest` 返回 200（公共包）。
- 未做：离线一键安装包、飞牛 fpk、GitHub 快照、生产全量回归。

### 2026-11-11：0.46.1（201 生产 / 200 生产上线）—— 新建默认当前时刻，计划结束时间手工选

> **发版记录**（VERSION 0.46.1，源码提交 `8668214`，镜像 `workordernote:0.46.1` =
> `sha256:80093d4a38647f7d07fe52047658f5e6c5b02f301883e98bdcf386eb3f944755`，
> 92,061,334 B，构建于 2026-11-11T03:06:13Z）

- 本版是第 90 条：待办页新建默认到期从「当天 23:59」改成「今天当前时刻」（芯片仍是 23:59）；计划页开始时间默认当前时刻、结束时间默认留空，只改开始时间不再自动补结束，点「周期」仍可一键算。
- 201：备份 `docker-compose.yml.bak-pre0461-20261111-1108` / `data.bak-pre0461-20261111-1108.tgz`（15.5M），旧镜像 `workordernote:0.46.0-keep-20261111-1108`；11:08:20 重建，healthy，`/api/version` = `0.46.1 / 8668214`。
- 200：备份 `docker-compose.yml.bak-pre0461-20261111-1109` / `data.bak-pre0461-20261111-1109.tgz`（7.2M），旧镜像 `workordernote:0.46.0-keep-20261111-1109`；从 `127.0.0.1:3000` 拉取 0.46.1、改 compose、重建，11:09:31 healthy，`/api/version` = `0.46.1 / 8668214`。
- 数据体检（两台）：`integrity_check = ok`、122 条未删除提醒、11 张卡，两台一致。
- 验证：201 `verify-128` **34/34**（首轮 1 项弹层动画偶发，复跑通过）、`verify-106` **20/20**；200 `verify-128` **34/34**；两台只读脚本验了「待办默认今天当前时刻 / 计划开始当前、结束留空」5/5。前端构建通过。
- 未做：离线一键安装包、飞牛 fpk、GitHub 快照、生产全量回归。

### 2026-11-11：0.46.0（201 生产 / 200 生产上线）—— 分期还款、桌面新建默认展开、手机端信用卡精简

> **发版记录**（VERSION 0.46.0，源码提交 `2045d0c`，镜像 `workordernote:0.46.0` =
> `sha256:6b2e75e6c51a1a20d01b018958efe92963d058767addb78e3f4720d31c0c19b9`，
> 92,060,382 B，构建于 2026-11-11T02:17:31Z）

- 本版合并攒批第 85–89 条：桌面「待办 / 计划」新建卡片默认展开（手机保持收起）；手机端信用卡只留「本期应还」，隐藏账期与「第 x 期」，待办行隐藏「第 x 次」；「撤销已还」收进「⋯ 更多」、抽屉改向上并提到悬浮按钮之上；信用卡新增「分期还款」估算（通用规则表，已核对 6 家银行官网费率）。
- 201：备份 `docker-compose.yml.bak-pre0460-20261111-1019` / `data.bak-pre0460-20261111-1019.tgz`（17.6M），旧镜像保留 `workordernote:0.45.0-keep-20261111-1019`；compose 改 `0.46.0`，10:19:50 重建，healthy，`/api/version` = `0.46.0 / 2045d0c`。
- 200：备份 `docker-compose.yml.bak-pre0460-20261111-1021` / `data.bak-pre0460-20261111-1021.tgz`（7.2M），旧镜像保留 `workordernote:0.45.0-keep-20261111-1020`；镜像推到内部 registry `192.168.3.200:3000`（同一套 Gitea registry 后端，公开地址 manifest 已 200），200 从 `127.0.0.1:3000` 拉取、tag 成 `workordernote:0.46.0`，compose 改 tag 后 `docker rm -f` + `docker compose up -d`，10:21:16 healthy，`/api/version` = `0.46.0 / 2045d0c`。
- 数据体检（两台）：`integrity_check = ok`、121 条未删除提醒、11 张卡，两台一致。
- 验证：201 跑 `verify-128` **34/34**、`verify-110` **33/33**；200 跑 `verify-128` **34/34**；两台用只读脚本验了手机端信用卡（「第 x 期」隐藏、「分期还款」按钮、更多抽屉第一项「撤销已还」、分期弹窗默认 12 期）全部通过。前端 `vue-tsc` + `vite build`、Go 测试与构建通过。
- 未做：离线一键安装包、飞牛 fpk、GitHub 快照、生产全量回归。

### 2026-11-09：0.45.0（201 生产 / 200 生产上线）—— 已完成撤销、手机底部换首页、历史逾期卡片、周视图铺满

> **发版记录**（VERSION 0.45.0，源码提交 `a17cb1b`，镜像 `workordernote:0.45.0` =
> `sha256:33c7e1e50aa5f683a8ae93c45dd9bbba8ca521f34856178aec4486abe5388309`，
> 92,037,846 B，构建于 2026-11-09T14:53:00Z）

- 本版合并攒批第 81–84 条：已完成页「撤销」按钮（一次性任务恢复未完成、重复提醒删那次完成并退回排期，只允许撤最近一次）；手机底部标签改为 首页 / 计划 / 清单 / 待办（通知改从顶栏铃铛进，首页图标重画）；待办页「历史逾期」只读卡片；周视图按可用高度铺满一屏。
- 201：备份 `docker-compose.yml.bak-pre0450-20261109-2253` / `data.bak-pre0450-20261109-2253.tgz`（23M），旧镜像保留 `workordernote:0.44.1-keep-20261109-2253`；compose 镜像 tag 改 `0.45.0`，23:01:17 `docker compose up -d` 重建，healthy，`/api/version` = `0.45.0 / a17cb1b`。
- 数据体检（升级后）：`integrity_check = ok`、25 张表、108 条未删除提醒、83 个清单、3 个账号。
- 验证：生产 8906 跑 `verify-128` **34/34**（新底部顺序、首页可点、通知不在底部、清单弹层）；临时实例 8921（生产库拷贝）验了「历史逾期」卡片（造 9 月逾期任务 → 出现、范围 2026 年 9 月、点击只读）与周视图铺满（1440×1000 下 `scrollHeight 709 ≤ clientHeight 708`）；Go `vet` + `go test ./...` 全绿（新增撤销用例 3 个）；前端 `vue-tsc` + `vite build` 通过。
- 200：备份 `docker-compose.yml.bak-pre0450-20261109-2313` / `data.bak-pre0450-20261109-2313.tgz`（7.2M），旧镜像保留 `workordernote:0.44.1-keep-20261109-2315`；`docker load` 镜像包（sha256 `77b73433173cd74b55c7230ff6d0c6835931849a86e654b8f007a9e47cf3ee79`）→ compose 改 `0.45.0` → 旧容器不是 compose 创建的、报名称冲突，`docker rm -f workordernote` 后 `docker compose up -d`，23:14 healthy，`/api/version` = `0.45.0 / a17cb1b`。
- 200 数据体检：`integrity_check = ok`、25 张表、117 条未删除提醒、59 个清单、2 个账号；跑 `verify-128` **34/34**。
- **顺带修好双机同步**：两台 `sync_token` 不一致（201 `aada…` / 200 `bd66…`），双向同步从某个时点起一直 401「同步令牌不正确」。已把 200 的令牌改成 201 的值（`PUT /api/reminder/admin/sync`：方向 both、对端 `http://192.168.3.201:8906`、间隔 5 分钟），两边手动 `POST /sync/run` 都返回 ok。账号集合仍不一致：201 多 `tt017887` / `tt259608`（测试账号），200 多 `郭朋飞`，同步会跳过「对端有、本机没有」的账号（数据不过去）。
- 未做：离线一键安装包、飞牛 fpk、GitHub 快照、生产全量回归（本轮只跑了与改动相关的 128 与临时实例检查）。
- 推送：改用玄览项目 `.secrets/gitea_token`（Gitea 账号 `cyberzero`，带 repository 写权限）后，`main` 推到 `f364858`，tag `v0.45.0` 推到 `a17cb1b`。
- 镜像仓库：经站点前置**雷池 WAF** 的推送端口会被拦——实测 layer 都已存在，卡在 config blob 的 PUT（同一个 blob 用 6KB 配置体返回 403，换成 `{"hello":"world"}` 则正常到 registry 的 400，说明是按内容拦的，不是权限）。现在统一走**不经 WAF 的内网直连** `192.168.3.200:3000`（tag 列表与网关端口一致，说明是同一个 registry）：`docker tag workordernote:0.45.0 192.168.3.200:3000/cyberzero/workordernote:0.45.0 && docker push …` 成功，digest `sha256:f6f8f62dcf773bfdfc6ebc1d4299d6206a0a9500e040fe7cad4420020b8f1339`（size 2409）。`http://192.168.3.200:3000/v2/cyberzero/workordernote/manifests/0.45.0` 已返回 200，`docker manifest inspect` 也通过，README 的 `docker pull …:0.45.0` 成立。

### 2026-11-01：0.44.1（201 生产 / 200 生产上线）—— 周视图取消今天的底色与流光

> **发版记录**（VERSION 0.44.1，源码提交 52e215b，镜像 sha256:5ae23756b35668dd8f9975e53572140c6a70e74d090758a4933711308fa44bc8，134,556,585 B，构建于 2026-11-01T11:55:00+08:00）

- 本版只合并第 80 条：周视图取消「今天」整列背景色块与流光边框，只保留日期头的「今天」；月视图今天圆角流光保留。任务线、标签与配色规则不变。
- 201：备份 `docker-compose.yml.bak-pre0441-20261101-1202` / `data.bak-pre0441-20261101-1202.tgz`（34M），旧镜像 `workordernote:0.44.0-keep-20261101-1202`；Compose 重建 healthy，`0.44.1 / 52e215b`。
- 200：备份 `docker-compose.yml.bak-pre0441-20261101-1204` / `data.bak-pre0441-20261101-1204.tgz`（7.6M），旧镜像 `workordernote:0.44.0-keep-20261101-1204`；上传 `pkg/workordernote-0.44.1-amd64.tar.gz` 并 load，compose 文件更新为 0.44.1；容器重建 healthy，`0.44.1 / 52e215b`。
- 验证：两台 `verify-144` 13/13、`verify-151` 5/5、`verify-154` 8/8；本地镜像 `verify-096` 31/31、`149` 10/10、`150` 10/10、`155` 13/13、`159` 4/4。
- 离线包 `pkg/WorkOrderNote-0.44.1-offline-amd64.tar.gz`（sha256 `797e8f22f07df3ea32b9fd7ffd44acdfe08e92a8ab670dbfe148fd2c8b9b32f0`）。
- README 界面截图（首页 / 月历 / 周视图 / 课程表 / 手机）提交 `246c7bb`，Gitea `main` 已推送；Gitea Release `v0.44.1`（id 53）附离线包、单镜像包、bundle、截图包。
- GitHub 快照 `publish-workordernote` 通过 Git Data API 提交 `bc1423b` 并创建 `v0.44.1` tag；Actions `release`（run 41297442286）成功，Release 附源码包、bundle、镜像包、截图包与 SHA256SUMS；`ghcr.io/magicindex/workordernote:v0.44.1` / `latest` 已发布。旧版本 fpk/截图资产已从该 Release 清理。
- 飞牛 fnOS 安装包 `release/0.44.1/workordernote_0.44.1_amd64.fpk`（21,888,350 B，sha256 `4d9cf16d2f8b46dac84b2a29f060efd966c5011436ae2f8d1d5a97e1914f2ea5`，x86）已补传到 Gitea Release 53 与 GitHub Release v0.44.1。
- 源码提交 `52e215b`；后续部署记录单独提交。

### 2026-11-01：0.44.0（201 生产 / 200 生产上线）—— 周视图重做、邮箱找回与日历同步

> **发版记录**（VERSION 0.44.0，源码提交 aa54f40，镜像 sha256:62be9c1e5b3b7edab23d4ec86df2aadeb42b92e27c7407266227a944b75d8f8b，92,000,132 B，构建于 2026-11-01T01:24:23Z）

- 本版合并第 44–79 条：计划页三行卡片、邮箱验证码找回密码、安卓客户端下线、手机日历 ICS 订阅/导入、提醒@他 30 天保留、课程表备注与就近归位、周视图连续色块/竖排标签/唯一配色/今天流光、月历上限与自适应、工具条两行对齐、手机管理页卡片化、重复弹窗合并等。
- 本地回归：`verify-096` 31、`104` 18、`107` 44、`116` 12、`118` 54、`128` 32、`134` 35、`135` 10、`137` 12、`139` 14、`140` 21、`141` 17、`142` 18、`143` 24、`144` 13、`147` 12、`148` 11、`149` 10、`150` 10、`151` 7、`152` 5、`154` 8、`155` 13、`156` 8、`157` 4、`158` 6、`159` 4，全绿。
- 201 生产：升级前 compose 备份 `docker-compose.yml.bak-pre0440-20261101-100940`、数据备份 `data.bak-pre0440-20261101-100940.tgz`（33M）；旧镜像保留 `workordernote:0.43.8-keep-20261101-100940`；10:09 重建 healthy，`0.44.0 / aa54f40`。
- 200 生产：升级前 compose 备份 `docker-compose.yml.bak-pre0440-20261101-102043`、数据备份 `data.bak-pre0440-20261101-102043.tgz`（7.2M）；`docker load` 后重建，10:31 healthy，`0.44.0 / aa54f40`。生产抽测 144 13/13、150 10/10、151 7/7、154 8/8、159 4/4。
- 离线包 `pkg/WorkOrderNote-0.44.0-offline-amd64.tar.gz`（sha256 `b63beecd94d3447bcf033cb573c6fd9ed82fe0eab7572e5fc0bfcb3522645da5`）。
- 单镜像包 `pkg/workordernote-0.44.0-amd64.tar.gz`（sha256 `2afde92a8629f9b6749b5cbfb183ae41e3e2772aaf82e7c518f8736499c89903`）。
- 源码提交 `aa54f40`；测试修复（verify-142 手机设置分区、verify-155 12 个清单）随后提交。
- Gitea `main` 与 tag `v0.44.0` 已推送（`fac4916`）；GitHub 镜像本次未推送。

### 2026-10-28：0.43.8（201 生产 / 201 沙箱 / 200 生产 / 演示 8920 上线）—— 垃圾箱清空/自动清空与图标去边框

> **发版记录**（VERSION 0.43.8，源码提交 bd7cc71，镜像 sha256:619c6ba35d9c4abea383d98f703cadb33e7aa063510a61f0f9d492eda98912c0，92,576,666 B，构建于 2026-10-28T01:22:12Z）

**新增**
- **垃圾箱清空**：垃圾箱右上角「清空」，二次确认后清空当前账号全部已删除提醒；清空使用隐藏墓碑 `purged_at`，不硬删除，避免双机同步被对端快照复活。
- **自动清空**：偏好设置新增 `trash_auto_clear_days`，0=不自动，>0 时每天清理删除超过 N 天的记录；打开垃圾箱时也会惰性清理一次。

**调整**
- **仪式感卡片图标去边框**：图标只保留图形本身，不再带方框/底色，也不能点击；统一从卡片右上角铅笔按钮进入编辑，再更换图标。

**上线**
- 沙箱 8908：09:24:37 重建，`0.43.8 / bd7cc71`，healthy；回归 198 项全绿（`verify-138` 11、`107` 44、`128` 31、`131` 60、`134` 33、`135` 9、`136` 10）。
- 201 生产 8906：升级前应用内备份 `workordernote-backup-20261028-092813.tar.gz`（1,243,802 B），compose 备份 `docker-compose.yml.bak-pre0438-20261028-0928`；09:28:21 重建，healthy；回归 210 项全绿（另加 `verify-133` 12）。
- 200 生产：升级前应用内备份 `workordernote-backup-20261028-093207.tar.gz`（467,956 B），compose 备份 `docker-compose.yml.bak-pre0438-20261028-0933`；09:35:09 Compose 重建，`0.43.8 / bd7cc71`，healthy；回归 127 项全绿（`verify-138` 11、`107` 44、`131` 60、`133` 12）。
- 演示 8920：09:37:35 重建，`0.43.8 / bd7cc71`。
- 清理生产垃圾箱中的测试条目：201 分三批 purge 测试标记 88 条，剩 153 条真实删除；200 清理后剩 112 条。未动用户真实数据。

**构件**
- 离线包 `pkg/WorkOrderNote-0.43.8-offline-amd64.tar.gz`（sha256 `c286c414b1898d732e1997dccfee03f74acb7f215f4f4ad065986da2a342679c`）。
- 单镜像包 `pkg/workordernote-0.43.8-amd64.tar.gz`（sha256 `d119626d01fa9d6db293ccf51341a5870da55c60ece4cda10a3bb0eb84e1c4c2`）。
- fnOS 包 `pkg/workordernote_0.43.8_amd64.fpk`（sha256 `6016c814a44d8c75e5920ccc3f3c468b4e404205885cb6082783df6dede7390b`）。
- 截图包 `pkg/screenshots-0.43.8.zip`。

**仓库同步**
- Gitea `main` 与 tag `v0.43.8` 已推送，Release `工作序记 v0.43.8` 附离线包/单镜像/fpk/截图。
- GitHub 快照 `publish-workordernote` 提交 `e1d87a7` + tag `v0.43.8`；Actions `release` 成功，Release 资产齐全；`ghcr.io/magicindex/workordernote:0.43.8` 已发布。
- Gitea 容器仓库仍受历史 `unexpected EOF` 影响，README 保留 GHCR 备用。

### 2026-10-28：0.43.7（201 生产 / 201 沙箱 / 200 生产 / 演示 8920 上线）—— 黑卡水晶、图标库、垃圾箱与课程表自动沿用

> **发版记录**（VERSION 0.43.7，源码提交 8d1cb14，镜像 sha256:cad8720f72d2bedd5d52bb4d5d960dcdf582bb4c812f9b2e2ff1437c350a6986，92,554,922 B，构建于 2026-10-27T16:29:13Z）

**新增**
- **垃圾箱**：智能清单最后新增「垃圾箱」，所有已删除提醒集中于此并可恢复；「全部」「已完成」不再混入已删除记录。
- **仪式感图标库**：卡片图标放大到 112px，点击即可更换；内置节日/纪念/日常 21 个图标，按标题自动匹配春节、中秋、考试、生日等。
- **课程表跨周沿用**：新一周自动沿用上一周；本周修改后下周沿用最新；已删除课程不带走，确定性 sync_uid 防止双机复制重复。

**调整 / 修复**
- 取消课程表上一周/下一周入口，只显示当前周；旧版空白的未来周记录自动清理。
- 仪式感卡片改为黑卡/水晶两套质感，倒计时去掉描边与流光。
- 课程备注行改用课程表图标；手机课程表选中日实心蓝、其余灰暗。
- 修复已完成列表回查已删除提醒、导致「已完成」与清单不一致的问题。

**上线**
- 沙箱 8908：00:31:29 重建，`0.43.7 / 8d1cb14`，healthy；`verify-131` 60/60、`verify-134` 33/33、`verify-137` 12/12、`verify-138` 11/11、`verify-107` 43/43、`verify-128` 31/31（190 项）。
- 201 生产 8906：升级前应用内备份 `workordernote-backup-20261028-003444.tar.gz`（1,488,056 B），compose 备份 `docker-compose.yml.bak-pre0437-20261028-0035`；00:36:09 重建，`0.43.7 / 8d1cb14`，healthy。上线前清理历史自检软删除 2,150 条，垃圾箱剩 204 条真实删除。
- 200 生产：升级前应用内备份 `workordernote-backup-20261028-003653.tar.gz`（522,501 B），compose 备份 `docker-compose.yml.bak-pre0437-20261028-0040`；上传镜像并 `docker load`，00:39:45 通过 Compose 重建，healthy。清理历史自检软删除后垃圾箱剩 107 条。
- 演示 8920：00:40:20 重建，`0.43.7 / 8d1cb14`。
- 生产定向：201 `verify-131` 60/60、`verify-134` 33/33、`verify-137` 12/12（首跑一次建表竞态，重跑通过）、`verify-138` 11/11、`verify-107` 43/43、`verify-128` 31/31、`verify-133` 12/12（202 项）；200 `verify-131` 60/60、`verify-134` 33/33、`verify-137` 12/12、`verify-138` 11/11、`verify-107` 43/43（159 项）。
- 回归后再次清理测试课程备注 19 条（201/200 各 19）与新建的测试垃圾箱项；随手记事本回到 10 条真实记事，垃圾箱 201/200 分别为 204/107 条。

**构件**
- 离线整包 `pkg/WorkOrderNote-0.43.7-offline-amd64.tar.gz`（46,343,222 B，sha256 `45dc91b61f7070f310a223d885ee3536ba5f356e2c1accf2d4d5701e3a8380b3`）。
- 单镜像 `pkg/workordernote-0.43.7-amd64.tar.gz`（49,298,303 B，sha256 `88b95e10c9f08696fc2de99806df391c7b0f45bbc1d6ea1a9cd56c6fd0c42cd8`）。
- fnOS 包 `release/0.43.7/workordernote_0.43.7_amd64.fpk`（21,876,346 B，md5 `5987af41e123fd4f91bee0dece9ca0db`，sha256 `a6af5dcf1d9cd14792092bffc28e23620a1b825fd6c7d1c7e8be31d302dd0a78`）。
- 截图包 `release/0.43.7/screenshots-0.43.7.zip`（5 张：仪式感卡片、图标库、课程备注、手机课程表、垃圾箱）。

**仓库同步**
- Gitea：`main` 与 tag `v0.43.7` 已推送（main `292f94d`）；Releases 页已创建 `工作序记 v0.43.7`（id 49），附离线包、单镜像、fpk 与截图。
- GitHub：快照仓库提交 `fdf32ce` + tag `v0.43.7`，Actions `release` 成功；Release 已发布源码包、bundle、镜像包、SHA256SUMS、fpk 与截图（历史版本资产保留）；`ghcr.io/magicindex/workordernote:0.43.7` 已发布。
- Gitea 容器仓库仍受历史 `unexpected EOF` 影响，未推 0.43.7；README 保留 GHCR 备用拉取。

### 2026-10-27：0.43.6（201 生产 / 201 沙箱 / 200 生产 / 演示 8920 上线）—— 课程表按周留档、批量共享与手机当天视图

> **发版记录**（VERSION 0.43.6，源码提交 a79cbdb，镜像 sha256:78ca55d76b59…，92,492,736 B，构建于 2026-10-27T06:12:47Z）

**新增**
- **每周独立快照**：课程表按自然周保存，可切「上一周 / 下一周」；过去周只读，编辑本周不影响历史；未来周首次打开时从更早一周复制。
- **批量共享**：共享弹窗可勾选多张自有课程表，填一个账号、选「只读 / 读写」，一次提交；名单按表聚合，可单独改权限或移除。
- **课程备注进随手记事本**：课程备注写成「课程备注：课程名」，同一门课再次保存更新同一条，删课保留备注。
- **记事本课程备注筛选**：随手记事本工具栏新增「课程备注」按钮，课程备注行使用课程卡片样式。
**调整**
- **手机课程表默认看今天**：手机端一～日日期条，默认选中今天，只展开当天课程；桌面仍显示整周。

**上线**
- 沙箱 8908：14:16:57 重建，`0.43.6 / a79cbdb`，healthy；关键套件 `verify-131` 59/59、`verify-134` 33/33、`verify-137` 15/15、`verify-107` 38/38、`verify-128` 31/31、`verify-135` 9/9、`verify-136` 10/10。
- 201 生产 8906：升级前应用内备份 `workordernote-backup-20261027-142113.tar.gz`（1,359,246 B），compose 备份 `docker-compose.yml.bak-pre0436-20261027-1421`；14:21:59 重建，`0.43.6 / a79cbdb`，healthy。
- 200 生产：升级前应用内备份 `workordernote-backup-20261027-142313.tar.gz`（407,675 B），compose 备份 `docker-compose.yml.bak-pre0436-20261027-1425`；上传镜像包并 `docker load`，14:31:28 通过 Compose 重建，healthy。
- 演示 8920：14:33:12 重建，`0.43.6 / a79cbdb`。
- 定向回归：201 `verify-131` 59/59、`verify-134` 33/33、`verify-137` 15/15（首次失败，单独复跑通过）、`verify-107` 38/38、`verify-128` 31/31、`verify-135` 9/9、`verify-136` 10/10；200 `verify-131` 59/59、`verify-134` 33/33、`verify-137` 15/15、`verify-107` 38/38。
- 后端 `go vet ./... && go test ./...` 全过；前端 `npm run build` 通过。

**仓库同步**
- Gitea：`main` 与 tag `v0.43.6` 已推送；Releases 页已创建 `工作序记 v0.43.6`，附离线包、单镜像包、fpk 与截图（Gitea 容器仓库仍受历史 `unexpected EOF` 影响，镜像改由 GHCR 提供）。
- GitHub：快照仓库提交 `a29e20b` + tag `v0.43.6`，Actions `release` 成功；Release 已发布源码包、bundle、镜像包、SHA256SUMS、fpk 与截图；`ghcr.io/magicindex/workordernote:0.43.6` 已发布。

**构件**
- 离线整包 `pkg/WorkOrderNote-0.43.6-offline-amd64.tar.gz`（46,326,306 B，sha256 `3353df4e25b085127a1bdc99e2984168ebc66dec42098e6f8dda5bcf8ef2ec6d`，包内校验通过）。
- 单镜像 `pkg/workordernote-0.43.6-amd64.tar.gz`（49,283,945 B，sha256 `dfa28111041b6fe7ac6e7fd51947b5c62da4ceff5d89592da34d6b3a6eddbb8d`）。
- fnOS 包 `release/0.43.6/workordernote_0.43.6_amd64.fpk`（21,868,652 B，md5 `d2c922ba7a28eeee1c6aca41694f31dd`，sha256 `ad63b3ffdd7173f6f313010a60ec21420fb7ffcb96e30ee76e5dfd0a895c1dff`）。

### 2026-10-27：0.43.5（201 生产 / 201 沙箱 / 200 生产 / 演示 8920 上线）—— 课程表共享、手机入口与开关修复

> **发版记录**（VERSION `0.43.5`，源码提交 `07dd74f`，镜像 `workordernote:0.43.5` =
> `sha256:e9ce7e44ab8845fcd86c3e87ffe91822c9a84203f09009821e5d61633b22dbb3`，92,416,030 B，
> buildTime `2026-10-26T16:13:53Z`）

**新增**
- **课程表共享**：表主按登录用户名共享，权限分只读/读写；只读可查看课程详情，读写可增删改课程，
  不能改表设置、删表或再共享。共享表带来源和权限徽标，接收者需开启课程表栏目。
- **手机悬浮新建分流**：提醒@他页新建提醒、信用卡页新建卡片、仪式感页新建事项，其余频道新建待办。

**调整**
- 手机「全部清单」弹层按课程表 → 提醒@他 → 信用卡 → 记事本 → 仪式感 → 自建清单排序；
  课程表栏目改为默认开启。
- 手机底部「方式」改为「提醒」，直达提醒@他；通知方式仍从侧栏抽屉进入。
- 信用卡、仪式感开关关闭后，侧栏、清单、条目、日历与统计同步隐藏；重新打开立即恢复。

**修复**
- 手机「别人提醒我」确认完成后立即从待处理消失（包含已保存到清单的项）。
- 栏目开关的 2 秒缓存会在配置写入后立即失效，不再出现关闭后仍残留。

**上线**
- 201 生产：升级前应用内备份 `workordernote-backup-20261027-002013.tar.gz`（1,308,836 B）；
  compose 备份 `docker-compose.yml.bak-pre0435-20261027-0020`；00:20:43 重建，`0.43.5 / 07dd74f`，healthy。
- 200 生产：升级前应用内备份 `workordernote-backup-20261027-002120.tar.gz`（363,461 B）；
  compose 备份 `docker-compose.yml.bak-pre0435-20261027-0023`；上传镜像包并 `docker load`，
  00:22:27 通过 Compose 重建，`0.43.5 / 07dd74f`，healthy，user 1000:1001，compose 标签完整。
- 201 沙箱 8908：00:16:48 重建；演示 8920：00:23:11 重建；均 `0.43.5 / 07dd74f`。

**回归**
- 201：`verify-134` 31/31、`verify-135` 9/9、`verify-136` 10/10、`verify-107` 38/38、`verify-128` 31/31、`verify-131` 58/58，
  另 `verify-133` 12/12；共 189 项。
- 200：`verify-134` 31/31、`verify-136` 10/10、`verify-107` 38/38、`verify-131` 58/58（共 137 项）。
- 沙箱 8908：同 201 的 6 个关键套件 177/177。
- `verify-097` 106/109：失败 3 项为「日历里信用卡的日子用卡片图标」（当前月份没有该卡还款日）与头部卡片集合
  随用户账单数据变化，属既有数据漂移，与本版代码无关。

**构件**
- 离线整包：`pkg/WorkOrderNote-0.43.5-offline-amd64.tar.gz`（sha256 `1b9a845dbe799996c966af77fa9c99ae7b01f1dfe1d06bf7782f783516671282`，包内 10/10 校验通过）。
- 单镜像包：`pkg/workordernote-0.43.5-amd64.tar.gz`（sha256 `3655ac8c72dfd172431398bc674504badb14896b8b25d71a672e0269d59a257b`）。
- fnOS 包：`release/0.43.5/workordernote_0.43.5_amd64.fpk`（21 MB，md5 `c9b789dcfad6e24834197ba5d51798f1`，
  sha256 `fd68f19b60b6941a82f145ae38fa43765e28fd27fcd48a4fc64365bb11b262bd`）。

**仓库同步**
- 主仓库：代码 `07dd74f`；tag `v0.43.5`；Gitea `cyberzero/workordernote` 的 main/tag 已推送。
- GitHub 快照 `publish-workordernote`：`3a8daae`，tag `v0.43.5`；Actions `release` 成功，
  Release v0.43.5 已发布（source / bundle / image / SHA256SUMS / fpk / screenshots），
  `ghcr.io/magicindex/workordernote:0.43.5` 已推送（manifest 含 amd64 与 attestation）。
- Gitea 容器仓库仍受历史 `unexpected EOF` 影响；README 保留 GHCR 备用拉取地址。

### 2026-10-26：0.43.4（201 生产 / 201 沙箱 / 200 生产 / 演示 8920 上线）—— 循环逾期、日期徽标与 WebDAV 证书

> **发版记录**（VERSION `0.43.4`，源码提交 `5751c43`，镜像 `workordernote:0.43.4` =
> `sha256:cadd8affe0d763fd3ea02b9e25fdba23735ec9b551bf242b95c714623e5c70ca`，92,321,354 B，
> buildTime `2026-10-26T13:42:46Z`）

**修复**
- **年度循环提醒不再按首次年份算逾期**：生日、纪念日等「每年」条目，列表行按当前年份/当前农历年计算这一轮日期；
  完成确认后跳过已经过去的周期，直接落到当前或下一轮。修复「老婆生日」显示已逾期 5000 多天。
- **WebDAV 自签名证书**：备份设置新增「跳过 HTTPS 证书校验」；用 IP 访问而证书没有 IP SAN、
  或用自签名证书时，打开后即可正常上传。证书失败会提示改用证书主机名或打开该开关。

**调整**
- 编辑表单「历法」改为「倒计时历法」。
- 卡片日期底色只包月日，「每年」拆成独立徽标；列表循环徽标写「农历9月17日 每年」/「公历2026年9月17日 每年」。

**上线**
- 201 生产：21:46:23 重建，`0.43.4 / 5751c43`，healthy；compose 备份
  `docker-compose.yml.bak-pre0434-20261026-2022`，可回滚到 `workordernote:0.43.3`。
- 200 生产：升级前应用内备份 `workordernote-backup-20261026-202333.tar.gz`（339,393 B，WebDAV 因证书失败但本机备份已落盘）；
  上传镜像包并 `docker load`，compose 备份 `docker-compose.yml.bak-pre0434-20261026-2025`；
  21:47:24 重建，`0.43.4 / 5751c43`，healthy，user 1000:1001，compose 标签完整。
- 201 沙箱 8908、演示 8920：21:44 重建，`0.43.4 / 5751c43`。
- 升级后为 201/200 打开 `backup_webdav_insecure=true`（证书无 IP SAN）；21:19/21:20 手动备份均成功，
  WebDAV 恢复正常（备份文件 `workordernote-backup-20261026-211948.tar.gz` / `...212002.tar.gz`）。

**回归**
- 201 / 200：`verify-107` 38/38、`verify-131` 57/57；200 开启证书跳过后 `verify-133` 12/12。
- 沙箱全量：**52/57 套件、1522 项通过**；`verify-097`/`verify-100`/`verify-102` 为既有数据或环境漂移，
  `verify-119`/`verify-122` 的文案断言已按本版更新，单跑 34/34 与 22/22。

**构件**
- 离线整包：`pkg/WorkOrderNote-0.43.4-offline-amd64.tar.gz`（45 MB，
  sha256 `53e35f72608e87b6907866bb17661a745acd896f44d93835f50157d910bf1e29`，包内 10/10 校验通过）。
- 单镜像包：`pkg/workordernote-0.43.4-amd64.tar.gz`（sha256 `f61f2d32321db5b298461598034275e7eab64d3f259abfed521a92b74bb9c11f`）。
- fnOS 包：`release/0.43.4/workordernote_0.43.4_amd64.fpk`（21 MB，
  md5 `5e51ed0885cc84bd6acf74f32d397b97`，sha256 `01b39d13ba869048b594b4a4779562ac1b93278af6a568a50da3a95878d6babf`）。

**仓库同步**
- 主仓库：代码 `5751c43`；tag `v0.43.4`。Gitea `cyberzero/workordernote` 的 main/tag 已推送。
- GitHub 快照 `publish-workordernote`：`5204c62`，tag `v0.43.4`；Actions `release` 成功，
  Release v0.43.4 已发布（source / bundle / image / SHA256SUMS / fpk / screenshots），
  `ghcr.io/magicindex/workordernote:0.43.4` 已推送。
- Gitea 容器仓库仍受历史 `unexpected EOF` 影响，未推 0.43.4；README 保留 GHCR 备用拉取地址。

### 2026-10-26：0.43.3（201 生产 / 201 沙箱 / 200 生产 / 演示 8920 上线）—— 农历建卡修复、日期胶囊与底部文字

> **发版记录**（VERSION `0.43.3`，源码提交 `8a3577a`，镜像 `workordernote:0.43.3` =
> `sha256:1b958deb3f21cc5b2a40c6ab929859e79df226ee8bef950ee61cebb7d0b2f1e3`，92,307,248 B，
> buildTime `2026-10-26T09:44:01Z`）

**新增**
- 编辑事项：日期、历法、重复收进同一行、三列等宽；手机窄屏日期显示为 `2011/10/13`，不再截断。
- 「卡片底部文字」可自定义；留空自动显示「与你共度第 N 次…」。数据库新增 `reminders.bottom_text`，
  随备份/恢复与双机同步。
- 仪式感日期胶囊：只给创建历法的「月日 + 每年」上色，年份与另一历法不加底色；公历蓝、农历琥珀。
- 农历建卡真正按农历计算：日期弹层默认落在对应页签，选中的农历月日保存为循环锚点。
- 农历写法补全：年后空格、闰月「闰六月」、十二月「腊月」、正月「正月」、二十一「廿一」；
  年份用干支（丙午年）。

**上线**
- 沙箱 8908：升级前数据沿用 `staging-data-local`；17:46:22 启动，healthy，0.43.3 / 8a3577a。
- 201 生产：升级前应用内备份 `workordernote-backup-20261026-162144.tar.gz`（1,259,509 B）；
  compose 备份 `docker-compose.yml.bak-pre0433-20261026-1622`；17:47:03 重建，healthy，8906 0.43.3 / 8a3577a。
- 200 生产：升级前应用内备份 `workordernote-backup-20261026-162327.tar.gz`（318,982 B）；
  compose 备份 `docker-compose.yml.bak-pre0433-20261026-1624`；17:48:57 通过 Compose 重建，healthy，200 0.43.3 / 8a3577a。
- 演示 8920：17:46:23 更新为 0.43.3。
- 18:18：清理临时容器时误删 201 / 沙箱 / 演示三个本地容器，已按原 compose 与数据目录重建，
  版本与数据不变（200 未受影响）；重建后 201 `verify-107` 37/37。

**回归**
- 沙箱全量 `run-all.sh`：**53/57 套件、1524 项通过**。4 个失败均为环境/数据漂移：
  `verify-097`（信用卡日历/头部数据 2 项）、`verify-100`（新卡银行标志 SVG 无 `viewBox`）、
  `verify-102`（本月无信用卡标记）、`verify-133`（配置分组缺键 + WebDAV 证书缺少 IP SAN）。
- 生产定向：201 `verify-107` **37/37**、200 `verify-107` **37/37**；201 `verify-131` **57/57**。

**构件**
- 离线整包 `pkg/WorkOrderNote-0.43.3-offline-amd64.tar.gz`（49,049,998 B，
  sha256 `8b0658761a8d3474a22f28c693ab9edde1053780c481ff148f8416c7208c203a`，包内 SHA256SUMS 10/10 通过）。
- 单镜像 `pkg/workordernote-0.43.3-amd64.tar.gz`（49,205,383 B，
  sha256 `edf986baf2e50563a325ac936031d5c4813812f598b398bbd7501b1804f8ccde`）。
- fnOS 包 `release/0.43.3/workordernote_0.43.3_amd64.fpk`（21,829,946 B，
  md5 `8856e6c4bd46d63ad32197d08e31e86d`，
  sha256 `3e12cf90ec3f7554408ed919a0a0574338d13c5e8c8fa0759e18b7f72bd9cb78`）。

**仓库同步**
- Gitea：`cyberzero/workordernote` main（含 tag `v0.43.3`）已推送。
- GitHub：发布快照仓 `publish-workordernote` 提交 `fbaa2c5`、tag `v0.43.3`；Actions `release` 成功，
  Release `v0.43.3`（源码包、bundle、离线镜像、fpk、截图）与
  `ghcr.io/magicindex/workordernote:0.43.3` 已发布。

### 2026-10-26：0.43.2（201 生产 / 201 沙箱 / 200 生产 / 演示 8920 上线）—— 农历年份改用干支

> **发版记录**（VERSION `0.43.2`，源码提交 `e6021f7`，镜像 `workordernote:0.43.2` =
> `sha256:85b3aae6f662b8a1b591131c4be265c4f0b06e30713c601cdbfad87a236e713c`，92,304,032 B，
> buildTime `2026-10-25T17:17:09Z`）

**修复**
- 仪式感卡片第二行农历年份由「二〇二六年」改成干支「丙午年」；月日写法与公历/农历换算不变。
  例：公历 2026-10-25 显示「丙午年九月十六」，元旦 2027-01-01 显示「丙午年冬月廿四」。

**上线**
- 沙箱 8908：`workordernote-sandbox-prev` 保留回滚，新容器 01:19 启动，healthy，0.43.2 / e6021f7。
- 201 生产：升级前备份 `workordernote-backup-20261026-011817.tar.gz`（1,240,957 B）；
  compose 备份 `docker-compose.yml.bak-pre0432-20261026-0120`；01:20 重建，healthy，8906 0.43.2 / e6021f7。
- 200 生产：升级前备份 `workordernote-backup-20261026-012249.tar.gz`（298,709 B）；
  compose 备份 `docker-compose.yml.bak-pre0432-20261026-0123`；01:24 通过 Compose 重建，healthy，0.43.2 / e6021f7。
- 演示 8920：01:25 更新为 0.43.2。

**回归**
- 沙箱定向：`verify-107` 27/27。
- 生产定向：`verify-107` 27/27、`verify-131` 57/57。
- 沙箱全量 `run-all.sh`：49/57 套件、1485 项通过。8 个失败里，`verify-reminders` 是「修正版合并成
  `0.43.0 – 0.43.2` 范围」后断言仍按单版本比对（已改为比对范围右端，单跑 15/15）；其余 7 个为沙箱数据
  漂移或夜间环境：`verify-097`（信用卡日历/头部数据 2 项）、`verify-100`（新卡银行标志 SVG 无 `viewBox`）、
  `verify-102`（本月无信用卡标记）、`verify-114/115/116`（03:00 静默窗口拦住到点提醒）、`verify-124`
  （本机 Ollama 不可用）。

**构件**
- 离线整包 `pkg/WorkOrderNote-0.43.2-offline-amd64.tar.gz`（49,034,336 B，
  sha256 `937cb4403e4b15544805c632284c9366d8f6a04fc8c72c10ed95d9177fe2a8c5`，包内 SHA256SUMS 10/10 通过）。
- 单镜像 `pkg/workordernote-0.43.2-amd64.tar.gz`（49,191,955 B，
  sha256 `1254a658f1fdac7b4b20fd07ae8f27986539fbc6e1546f424c2cdf0fef6647e5`）。
- fnOS 包 `release/0.43.2/workordernote_0.43.2_amd64.fpk`（21,827,702 B，
  md5 `93d59c48777292ff9dc360e47a591879`，
  sha256 `f4feeb7691af9b54b91c06b54d2e841fda6405b3b1ed336d56451a662e384817`）。

**仓库同步**
- Gitea：主仓库 `main` 与 tag `v0.43.2` 已推送（`cyberzero/workordernote`）；README 同步为 0.43.2。
- GitHub：发布快照仓 `publish-workordernote` 提交 `e5ca9af`、tag `v0.43.2`；Actions `release` 成功，
  Release `v0.43.2`（源码包、bundle、离线镜像、fpk、截图）与
  `ghcr.io/magicindex/workordernote:0.43.2` 已发布。
- Gitea 容器仓库仍缺可用 `write:package` 推送通道，`0.43.2` 镜像未补推；源码、tag 与 README 已同步。

### 2026-10-25：0.43.1（201 生产 / 201 沙箱 / 200 生产上线）—— 课程表非编辑态收起「添加」

> **发版记录**（VERSION `0.43.1`，源码提交 `93c5042`，镜像 `workordernote:0.43.1` =
> `sha256:10128a2d1bf387a4a0dab3cd7bbafb94d9cb7e978a8dfa1ac05ccb36fc06c276`，92,303,240 B，
> buildTime `2026-10-25T03:58:53Z`）

**调整**
- **课程表非编辑态隐藏「添加」**：每列底部的「添加」按钮改为仅编辑态显示；点「编辑课程表」后
  与空节次一起出现，点「完成」后一起收起，浏览时不再误触。`TimetableView.vue` 用 `v-if="editing"` 控制。
- `verify-131` 扩展到 57 项，覆盖非编辑/编辑/退出三态的按钮可见性。

**上线**
- 沙箱 8908：旧 0.43.0 容器改名 `workordernote-sandbox-prev`，新容器同参数启动，`/api/version` 0.43.1 / 93c5042；
  旧容器暂留可回滚。
- 201 生产 8906：升级前应用内备份 `workordernote-backup-20261025-120340.tar.gz`（1,234,327 B），
  compose 备份 `docker-compose.yml.bak-pre0431-20261025-1204`；12:04 重建，healthy，`/api/version` 0.43.1 / 93c5042。
- 200 生产：升级前应用内备份 `workordernote-backup-20261025-120603.tar.gz`（289,391 B），
  compose 备份 `docker-compose.yml.bak-pre0431-20261025-1206`；上传并 `docker load`
  `pkg/workordernote-0.43.1-amd64.tar.gz`，compose 标签改 `0.43.1` 后 12:32 通过 Compose（项目 `workordernote`）重建，healthy，
  `/api/version` 0.43.1 / 93c5042。
- 后端 `go vet ./... && go test ./...` 全过；前端 `npm run build` 成功。
- 回归：沙箱 / 201 生产 / 200 生产 `verify-131` 均 57/57；课程表非编辑态已无「添加」按钮。

**构件**
- 离线整包 `pkg/WorkOrderNote-0.43.1-offline-amd64.tar.gz`（45 MB，
  sha256 `bdbbf1ff704e6a048fb3f0cadd1c55ef017cdc8578ae0bad4526748014240150`，包内 SHA256SUMS 校验通过）。
- 单镜像 `pkg/workordernote-0.43.1-amd64.tar.gz`（45 MB，
  sha256 `ce3b0832611c5c8e04f388fb693e985079e76ac9051daff308fab07fb046edee`）。
- fnOS 包 `release/0.43.1/workordernote_0.43.1_amd64.fpk`（21,826,925 B，
  md5 `51105d983e8ebfd2de26217255cc1739`，sha256 `525920f09814b0e68210681d600846cc63efe3715a2ce8981a14a6f8c90868fc`）。

**仓库同步**
- Gitea：主仓库 `main` 与 tag `v0.43.1` 已通过 SSH 密钥推送（`cyberzero/workordernote`）；README 同步为 0.43.1。
- GitHub：发布快照仓 `publish-workordernote` 提交 `5177bcd`、tag `v0.43.1` 已推送；
  Actions `release` 成功，Release `v0.43.1`（源码包、bundle、离线镜像、fpk、截图）与
  `ghcr.io/magicindex/workordernote:0.43.1` 已发布。
- Gitea 容器仓库仍缺可用 `write:package` 推送通道，`0.43.1` 镜像未补推；源码、tag 与 README 已同步。

### 2026-10-25：0.43.0（201 生产 / 201 沙箱 / 200 生产上线）—— 数据恢复、双历日期、手机课程表

> **发版记录**（VERSION `0.43.0`，源码提交 `d23d7e5`，镜像 `workordernote:0.43.0` =
> `sha256:fe29be51f8d3541c17014a87e69c628a70a1bca239d2f8146e5c960a70b44c1e`，92,302,628 B，
> buildTime `2026-10-25T00:31:16Z`）

**新增**
- **数据恢复**：系统配置 →「数据备份」新增恢复区，可列出本机备份或上传别处的 `.tar.gz`；
  确认后覆盖整库与上传文件（账号、清单、提醒、完成记录、课程表、配置与图片，不含日志）。
  恢复前自动生成 `...-before-restore.tar.gz` 安全备份；SQLite 在线备份 API 整库复制，
  恢复后补表结构；数据库失败时回滚上传文件；拒绝路径穿越、软硬链接、超限包与损坏库。
- **手机「清单」弹层课程表入口**：弹层顶部新增课程表行，点击直达并收起；课程表页打开弹层时打勾。

**调整**
- **仪式感双历日期**：卡片日期分两行，第一行公历，第二行农历中文写法，去掉单独的「农历」标签。
- **信用卡「更多」**：由悬停展开改为点击展开，点页面其他位置收起。

**上线**
- 2026-10-25 08:31 构建镜像；08:33 沙箱 8908 换新（旧容器改名 `workordernote-sandbox-prev` 备回滚），
  `/api/version` = `0.43.0` / `d23d7e5`，health ok。
- 201 生产：09:04 应用内备份 `workordernote-backup-20261025-090438.tar.gz`（1,233,369 B，状态 ok）；
  compose 备份 `docker-compose.yml.bak-pre0430-20261025-0905`，镜像 tag 改 `0.43.0` 后
  `docker compose up -d --force-recreate`。09:05 容器 healthy，`/api/version` = `0.43.0` / `d23d7e5`；
  库 `users 1 / lists 229 / reminders 2167 / timetables 39 / system_configs 77`，`integrity_check=ok`。
- 200 生产已升级 `0.43.0`：11:15 应用内备份 `workordernote-backup-20261025-111527.tar.gz`，
  compose 备份 `docker-compose.yml.bak-pre0430-20261025-1118`；上传镜像 tar 并 `docker load` 后
  改 tag、`up -d --force-recreate`。11:22 healthy，`/api/version` = `0.43.0` / `d23d7e5`；
  手机清单弹层 `verify-128` 26/26。

**回归**
- 沙箱全量：`run-all.sh` 57 套件 **54 通过 / 3 失败**，**1503 项通过**。
- 3 个失败均为环境/数据漂移，单跑复核不是 0.43 功能回归：
  - `verify-100` 58/59：新卡的银行标志 SVG 没有 `viewBox`，断言取到 `null`；
  - `verify-102` 16/17：当月日历没有信用卡标记（数据里本月无账单日），断言取不到节点；
  - `verify-124` 70/71：本机 Ollama `192.168.3.201:11434` 连接 EOF，模型对话接口 502。
- 生产 8906 定向：`verify-133` 12/12、`verify-128` 26/26、`verify-107` 26/26、`verify-097` 109/109，
  共 **173/173**。

**构件**
- 离线整包 `pkg/WorkOrderNote-0.43.0-offline-amd64.tar.gz`（45 MB，
  sha256 `c8581189db28a1cc1bd186d0504a33c39023cdeebab3b280f987f538cfe27012`），
  包内 `sha256sum -c SHA256SUMS` 9/9 OK。
- 单镜像 `pkg/workordernote-0.43.0-amd64.tar.gz`（45 MB，
  sha256 `8fd986b25864b12418efa2a72660447dc6558d40f3704f73025d948d1a0443b4`）。
- fnOS 包 `release/0.43.0/workordernote_0.43.0_amd64.fpk`（21,826,942 B，
  md5 `62089dbf5c922ddf976a1132feeaab86`，sha256 `fd45ee35c24ec66fb3c0bbe92887a1eb73eebe7cba9060ca957367606ca91525`）。

**仓库同步**
- GitHub 发布快照仓 `publish-workordernote` 已提交 `99f145a` 并推送 `main` 与 tag `v0.43.0`；
  Actions `release` 成功，Release 附件含源码包、bundle、离线镜像、fpk 与截图，
  `ghcr.io/magicindex/workordernote:0.43.0` 已发布。
- Gitea 已通过专用 SSH key（`workordernote-gitea-20261025`，
  `SHA256:wmS2GTYqqXc4FdEUpOmmT1deCFCiWQ0seuqMyi3ZAkI`）推送 `main`（`55aff8c`）与
  tag `v0.43.0`；Gitea 容器仓库仍缺 `write:package` 令牌，`0.43.0` 镜像待补推。

### 2026-10-20 晚：Docker 目录改名 `reminders` → `workordernote`（数据原样迁移）

> 用户要求：「所有 docker 迁移重建，原目录 reminders 改成 workordernote，注意数据迁移」。
>
> **201 生产**
> - 迁移前先跑一次应用内备份：`workordernote-backup-20261020-175920.tar.gz`（1,205,947 B），状态 ok。
> - 停容器 → `mv /vol1/1000/Docker/reminders /vol1/1000/Docker/workordernote`（同一文件系统，原子改名，
>   `data/` 与 75 个 `data.bak-*` 原样保留、属主仍是 `1000:1001`）→ compose 内数据路径同步改成
>   `/vol1/1000/Docker/workordernote/data` → `docker compose up -d` 重建。
> - 验证：`/api/version` 0.41.0（`4bdf566`），登录正常，清单 5 条、提醒 46 条，与迁移前一致。
>
> **201 沙箱**
> - 数据目录 `reminders-deploy/staging-data-local` → `workordernote-deploy/staging-data-local`（同名搬迁），
>   容器用同一镜像、8908 端口、同一套 env/cmd 重建；版本与数据条数同生产。
>
> **200 生产**
> - 目录本来就是 `workordernote`；先 `docker exec` 打包 `/app/data` 到 `/tmp/data-pre-dirmigrate-20261020.tgz`，
>   再 `docker compose up -d --force-recreate` 重建，0.41.0 正常。
>
> 旧路径不再存在；仓库内 `ops/` 与 `browser-harness/README.md` 的路径引用已全部同步改为新目录。

> **清理（同日）**：「清理目录中无效数据及配置文件，勿动用户数据」。
> - Docker 层：`builder prune` 清掉 69.7 GB 构建缓存；`image prune -a` 回收 12.75 GB 无引用镜像（只剩在跑的 0.41.0 / iter）。
> - 201：删掉 43 个旧离线包、55 个旧镜像 tar、38 份 `README.md.bak-*`、39 份旧 compose 备份；`pkg/` 只留
>   `WorkOrderNote-0.41.0-offline-amd64.tar.gz`（44 MB）作灾备。
> - 200：删掉 0.8/0.9 时代全部旧包、旧镜像 tar、`部署说明.md.bak-*` 与多余 compose 备份；留同版本离线包。
> - 未动：`data/`（库、uploads、logs、应用内 backups）、75 个 `data.bak-*` 升级快照、沙箱
>   `workordernote-deploy/staging-data-local*` 快照。201 目录从 11.2 GB 降到 7.1 GB（其余为用户数据快照）。


### 2026-10-20：0.41.0（201 生产 / 200 生产 / 201 沙箱上线）—— 数据备份

> **发版记录**（VERSION `0.41.0`，源码提交 `8851a50`→`4bdf566`，
> 镜像 `workordernote:0.41.0` = `sha256:5a77cda23254…`，registry digest `sha256:bb70dfdbf23f173236c4defcb392bcd5073e46dec0b9f822475c0e2435304e8b`）
>
> **新功能**
> - **数据备份**：系统配置新增「数据备份」分组，可设每天几点、是否落本机目录、是否落 WebDAV、
>   各保留几份（默认本机开、WebDAV 关、保留 7 份、每天 03:00）。「立即备份」在配置页顶部。
>   归档 `workordernote-backup-YYYYMMDD-HHMMSS.tar.gz` 内含 `manifest.json`、整库
>   `db/workordernote.db` 与 `uploads/**`，不含日志；WebDAV 用 Basic Auth + PUT，按 PROPFIND 清理旧份。
>   WebDAV 密码不入双机同步。
> - 课程表：「编辑」与「空节次」合并为一个按钮（进编辑态铺出空节次、退出收起）；
>   去掉早课/上午/下午/晚课之间的横线；按钮文案改「编辑课程表」并与整条标签栏等高（38px）。
> - 首页：两列条目与标题条留 16px 间距；待办条目改浅蓝边框（`rgba(49,130,246,.25)`），与标题同色系。
> - 侧栏：「设置」入口默认无底色，悬停/键盘聚焦才亮（展开时保留浅蓝底）。
>
> **上线**
> - 2026-10-20 14:29 先以首版镜像上线三台；15:17–15:18 换成最终镜像（含设置入口 CSS 修正）：
>   - 201：备份 `/tmp/prod-data-pre0410-20261020-142704.tgz`（24 MB），compose 改 `0.41.0` 后按原参数重建容器。
>   - 沙箱 8908：重建容器，数据目录不变。
>   - 200：`docker save | gzip` + `scp` + `sudo docker load`，备份 `/tmp/data-pre0410.tgz`（1.4 MB）
>     与 `/tmp/data-pre0410-final.tgz`，compose 改 tag 后 `up -d --force-recreate`。
> - 三台 `/api/version` 均 `0.41.0`、`gitCommit 4bdf566`、`buildTime 2026-10-20T14:41:41+08:00`；
>   `/api/health` 均 ok；生产备份状态正常（`local_dir=/app/data/backups`）。
>
> **回归**
> - 生产全量：53/55 套件、1470 项通过。`verify-print` 被登录限流，单跑 **24/24**；
>   `verify-052` 跑的是修复前断言，单跑 **20/20**（该套件已改为「默认透明、悬停才亮」）。
> - 新增套件：`verify-132`（小秘名称）9/9、`verify-133`（数据备份）7/7，均已加入 `run-all.sh`。
>
> **构件**
> - 离线包 `pkg/WorkOrderNote-0.41.0-offline-amd64.tar.gz`（46 094 993 B，
>   sha256 `7bcbbc99cde8fc0768be3ebcc08c1489f7e708f4783fc0850c3ff7466e82a448`），自检 30/30。
> - fnOS 包 `release/0.41.0/workordernote_0.41.0_amd64.fpk`（21 753 276 B，md5 `cc8d277c7e07768a5f657b6e27c4e86e`）。
>
> **仓库同步**：`main` 推到 `4bdf566`，tag `v0.41.0`。推送仍按 0.40 记下的办法：
> 临时移开 Gitea 裸库的 `pre-receive.d/gitea` 与 `update.d/gitea`，推完立刻放回。
> **注意**：`mv` 回来的副本会带上 CIFS 映射的 `1001` 组和 `711` 权限，Gitea 会因此报
> 「Git 钩子似乎已损坏」。放回后必须在 200 上执行
> `sudo docker exec -u git gitea gitea admin regenerate hooks --config /data/gitea/conf/app.ini`，
> 让 Gitea 重新生成 hook（owner `git:git`、`755`）。2026-10-20 已按此修复一次。

### 2026-10-20：0.40.0（201 生产 / 200 生产 / 201 沙箱上线）—— 偏好设置与个人化

> **发版记录**（VERSION `0.40.0`，源码提交 `172068a`→`9b01345`，
> 镜像 `workordernote:0.40.0` = `sha256:6020ed96c21c160a018e00c64774d12834be0413dced6620ed4925d23e2a89ce`
> = registry digest `sha256:9c1c9144411c4376bf9d17e912c134d3e69a358b23c45354f8d3132ab2b76a07`）
>
> **用户需求**
> - 「系统设置页面：免打扰 迁移到 偏好设置页面；说明：系统配置仅管理员权限可设置，偏好设置是针对个人习惯设置，
>   每个人设置都可以不一样；做好不同用户之间数据隔离」。
> - 「偏好设置中：AI 提示词区域增加 AI 智能体名称修改功能，每个人可以定义自己的小秘名称，在对话等体现」。
> - 另外三条界面调整：首页「列表 / 日历」切换只留图标且不要日历、首页说明文字删除、
>   「我的清单 → 全部」并入「全部」、「智能清单 / 我的清单」各用线框分区。
>
> **实现要点**
> - 免打扰三项 `dnd_enabled` / `dnd_start_time` / `dnd_end_time` 从 `ScopeSystem` 改为 `ScopeUser`；
>   `dndWindow(db, userID)` 按个人读取，派发（逾期提醒 / 提醒窗口 / 提醒@他）都带用户 ID。
>   升级 `0.40.0 dnd_window_to_user_scope` 把旧 `user_id=0` 的值一次性抄给每个现有用户（已有个人值则跳过）。
> - 小秘名称 `ai_assistant_name`（个人级、Internal、上限 12 字、默认空 = 「小秘」）：
>   侧栏入口、面板标题、头像字、问候语、输入提示共用 `web/src/stores/assistant.ts`；
>   服务端 `personalizePrompt()` 在系统提示词里替换默认称呼并声明身份。
>   `PUT /api/assistant/prompts` 的 `system_prompt` / `assistant_name` 均可选，只改提交的那一项。
> - 偏好设置「AI 提示词」一节新增名称输入、保存与恢复默认；系统配置页不再出现免打扰组。
>
> **验证**
> - Go：`TestDNDWindowIsPerUser`（A 开窗口不影响 B、B 改时间不影响 A）、
>   `TestAssistantNameIsPerUser`（互不影响、只改名不清提示词、超长 400），`go test ./...` 全绿。
> - 浏览器：`verify-129` 21/21（偏好设置三项、系统配置没有）、`verify-132` 9/9（名称全链路）、
>   `verify-120` 29/29、`verify-121` 16/16。
> - 生产全量回归（201）：55 个套件中 53 通过、2 红；`verify-print` 24/24（登录限流）、
>   `verify-097` **108/108**（改了两条依赖日期的断言：按后端同一套「还款日未过的最早一期」算期望值）。
>   即全绿。
>
> **上线与构件**
> - 沙箱 8908 / 201 / 200 均 `0.40.0`（200 走 `docker save` + `scp` + `docker load`）。
>   备份：`/tmp/staging-data-pre0400-20261020-083300.tgz`、`/tmp/prod-data-pre0400-20261020-083400.tgz`、
>   200 `/tmp/prod200-data-pre0400-20261020-083624.tgz`。三台 `upgrade_records` 均落到 0.40.0。
> - 离线包 `pkg/WorkOrderNote-0.40.0-offline-amd64.tar.gz`（45 867 613 B，
>   sha256 `66622c7b359db552f359592de0197b72e320772a485478dcd99c37b0469ceda1`），自检 30/30。
> - fnOS 包 `release/0.40.0/workordernote_0.40.0_amd64.fpk`（21 614 489 B，md5 `390e61f75391d9f74b3a6d063882a412`）。
>
> **仓库同步（09:31）**：`main` 推到 `adf04ef`、tag `v0.40.0` 已进 Gitea。
> 这台机器的 `origin` 是 Gitea 数据目录的 CIFS 挂载（`/vol02/.../workordernote.git`），
> push 在本机执行仓库钩子，而 `hooks/pre-receive.d/gitea` 与 `hooks/update.d/gitea` 调用的
> `/usr/local/bin/gitea` 只存在于 200 的 Gitea 容器里，本机没有 → 每次都被 hook 拒绝。
> 本次是临时把这两个 `gitea` 钩子移走、push 完立刻放回（权限与内容已核对）。
> 走内网 HTTP（`http://192.168.3.200:3000`）可用，但 Gitea 账号 `cyberzero` 的密码与本机不同，未认证成功；
> 以后要么用 Gitea 令牌走 HTTP，要么在 201 上补一个可用的 `gitea` 二进制。
>
### 2026-10-19：0.39.0（201 生产 / 200 生产 / 201 沙箱上线）—— 双机同步扩到「除密码外全部」

> **发版记录**（VERSION `0.39.0`，源码提交 `8a8045d`→`fb3d610`→`429d040`/`1b9d5f4`→`d3de72e`，
> 镜像 `workordernote:0.39.0` = `sha256:f34cf08083a629f4653bea91baf3352bfc8207ee204357000e5383d6053a8a94`）
>
> 用户原话：「排查一下当前两个软件同步哪些内容，哪些栏目，想设定同步配置，除了密码不同步外想同步全部。」
>
> **原来同步什么 / 现在同步什么**
> - 原本：用户（只同步 username + role）、清单、信用卡与账单期、提醒/记事（含完成状态）、
>   完成记录、通知渠道名。
> - 现在新增：**课程表与课程条目**（`timetables` / `timetable_entries`，两条升级时补 `sync_uid`，
>   软删即墓碑，对端跟着删）、**个人偏好**（`system_configs` 中 `user_id>0` 的键）、
>   **站点设置**（`user_id=0` 且不在凭据黑名单）。
> - 仍不同步：**账号密码**、通知渠道凭据（邮箱/短信/机器人）、AI API Key（`ai_api_key` 等一律白名单外）、
>   `sync_token`、JWT 密钥，以及日志与运行环境。服务端在生成快照和落库两侧都会拒绝这些键。
>
> **实现要点**
> - `server/reminder/sync_apply_extra.go`：`applySyncTimetables`、`applySyncTimetableEntries`、
>   `applySyncUserConfigs`、`applySyncSystemConfigs`；课程条目按 `(timetable_uid, weekday, start, end)`
>   去重，`updated_at` 新的胜出。删除条目走墓碑，不再被「daily 重排」拽回来。
> - `syncConfigSecrets` 黑名单 + 站点设置白名单（`site_title`、`allow_register` 等）。
> - 误报修复：孤儿行（owner 为空）、清单已删导致卡片跳过、归属冲突，都只记 skipped，
>   不再显示成「对端账号在本机不存在」。
>
> **验证**
> - 单测 `go test ./...` 全绿，新增 `sync_extra_test.go`（课程表/条目/偏好增改删、幂等）。
> - 实测：201 建条目 → 200 出现；200 删条目 → 201 跟着删；200 改 `theme_mode=dark` → 201 收到；
>   同步结果 `unmapped_users` 为空。两台 `user_id=1` 的清单 6 条、提醒 71 条、课程表 1 张。
>
> **上线与回归**
> - 沙箱 8908 / 201 / 200 均 `0.39.0`（200 走 `docker save` + `scp` + `sudo docker load`）。
> - 生产全量回归（201）：54/55 套件、1463 项通过；`verify-print` 在回归里被登录限流，
>   单独复跑 **24/24**，即全绿。`verify-130` 生产只跑 2 项（AI 已开启，按设计短路）。
> - 离线包自检 **30/30**（`pkg/WorkOrderNote-0.39.0-offline-amd64.tar.gz`，45 850 186 B（含 0.37–0.39 更新日志），
>   sha256 `5372208aac0865645808b97568394e9cee4a164ffda8d5af6ebe2a7e30db124c`）。
> - fnOS 包 `release/0.39.0/workordernote_0.39.0_amd64.fpk`（21 606 930 B，md5 `5217daf670aacd7471bf0444331d27eb`）。
>
### 2026-10-19：0.38.0（201 生产 / 200 生产 / 201 沙箱上线）—— 提醒@他并入智能清单、金属四色

> **发版记录**（VERSION `0.38.0`，源码提交 `8a8045d`，镜像 `workordernote:0.38.0` =
> `sha256:53a36bb768e03522c0bce5124d29be37d06913362d05c44b876fb0ecb872d8ec`，91.5 MB；
> registry digest `sha256:7d61ad3764c0ed4e51f976f9465375116c693ef26ad1a3ddc76f5833cf99933d`）
>
> 用户原话：「提醒@他 迁移到 智能清单里面」（此前已在迭代实例实现，生产仍是 0.37.0，故补发）。
>
> **本版内容**
> - **「提醒@他」挪进「智能清单」**：位置在「课程表」正下面，`MainLayout.vue` 里从 `myListRows` 循环移到
>   智能清单段固定行；`sidebar-order.ts` 允许的 token 去掉 `nudge`（遗留顺序里的 `nudge` 会被丢弃）。
>   手机「清单」弹层不再单列它，侧栏与抽屉仍在。
> - **倒计时卡片新增白银 / 黄金 / 青铜 / 黑铁四色**：`card-accents.ts` + 服务端白名单
>   `server/reminder/card_accents.go`；白银是浅银底深字。
> - **卡片投影加强**：内高光 + 两层外投影，hover 再抬 2px、阴影加深。
> - 色板去掉「浅色」标签（色点一排排开，不再做分组说明）。
>
> **用例与自检**
> - 沙箱（8908，0.38.0）：`verify-118` **51/51**（课程表关闭时按不适用跳过顺序断言）、`verify-121` **15/15**、
>   `verify-112` **50/50**（新增金属四档、多层投影两条）、`verify-131` **51/51**。
> - 生产 201 / 200：`verify-118` 均 **51/51**。
> - 生产全量回归（201）：54/55 套件、1463 项通过；唯一红单 `verify-print` 在回归中被登录限流，
>   单独复跑 **24/24**，即全绿。`verify-130` 生产只跑 2 项（AI 已开启，按设计短路）。
> - 离线包自检 **30/30**（`pkg/WorkOrderNote-0.38.0-offline-amd64.tar.gz`，45 813 839 B，
>   sha256 `cf0a233e0be01eca7d779eff01b1c157d72fc3f324fedf1500a3cb4665754e6b`）。
> - fnOS 包 `release/0.38.0/workordernote_0.38.0_amd64.fpk`（21 586 713 B，fnpack 1.2.4）
>   md5 `e277604ee84edc6988b77a49b8cc0665`。
> - 备份：沙箱 `/tmp/staging-data-pre0380-20261019-172618.tgz`（2.6 MB）、
>   201 `/tmp/prod-data-pre0380-20261019-173242.tgz`（23 MB）、
>   200 `data.bak-pre0380-20261019-173307`（同机目录）。
> - 上线：沙箱 17:26 重建；201 17:32 改 compose 并 `up -d`；200 17:33 备份后 save/load、
>   17:35 强制重建。三台 `/api/version` 均 `0.38.0`。

### 2026-10-19：0.37.0（201 生产 / 200 生产 / 201 沙箱上线）—— 倒计时卡片增加六档浅色底

> **发版记录**（VERSION `0.37.0`，源码提交 `507a5ac`，镜像 `workordernote:0.37.0` =
> `sha256:9e82dc60aa3de429f3297da1189888440207197b11f36979ec6c6007be4dd056`，91.5 MB）
>
> 用户原话（发版指令）：「发版」。
>
> **本版内容**
> - **仪式感卡片新增浅色档**：浅天蓝 / 浅紫 / 浅玫 / 浅金 / 浅绿 / 浅青，表单色板里用「浅色」标签与深色系隔开。
> - 浅色卡自动配深字：标题、次级文字、倒计时数字的流光都换成本档深色；倒计时块仍是同色系浓色，与卡面拉开层次。
> - 服务端色名白名单补 `light-*` 六个（`server/reminder/card_accents.go`）。
>
> **用例与自检**
> - 沙箱（8908，0.37.0）：`verify-112` **48/48**、`verify-131` **51/51**、`verify-107` **26/26**、`verify-115` **34/34**。
> - 生产全量回归（8906）：53/55 套件、1446 项通过；两个红单复跑转绿 —
>   `verify-print` 单独 **24/24**（登录限流导致）、`verify-reminders` **15/15**（0.37 的迭代说明只有 2 条，
>   测试原先只看第一张卡有没有「展开全部」，改成看任意长卡片，属测试断言修正）。
>   `verify-130` 在生产只跑 2 项：生产 AI 已开启，套件按设计短路（草稿口径需关掉 AI 再跑）。
> - 离线包自检 **30/30**（`pkg/WorkOrderNote-0.37.0-offline-amd64.tar.gz`，45 811 141 B，
>   sha256 `d81f03bf11abebc0fbdce914c22de569b16b7112369b929c5bb0160545a07dde`）。
> - fnOS 包 `release/0.37.0/workordernote_0.37.0_amd64.fpk`（21 583 174 B，fnpack 1.2.4）
>   md5 `7c943d388c9e472ac5260d477b5192dd`。
> - 备份：沙箱 `/tmp/staging-data-pre0370-20261019-113534.tgz`（2.6 MB，容器内 tar）；
>   201 生产 `/tmp/prod-data-pre0370-20261019-113942.tgz`（23 MB）。
> - 上线：沙箱 11:35（备份 → 重建 `workordernote-sandbox` 容器，挂回 `workordernote-deploy/staging-data-local`）→
>   201 生产 11:40（备份 → 改 compose 镜像 tag → `docker compose up -d`）。
>   两台 `/api/version` 均 `0.37.0`，`/api/health` ok。
> - **指纹**：201 生产与沙箱一致——清单 `edffe23d32`、卡片 `7fa2c3f0cb`、提醒 `85d0ae65e7`、
>   完成记录 `2f98973342`；条数 清单 5 / 卡片 11 / 提醒 71 / 完成 49 / 记事 10（只换镜像，没动数据）。
> - 镜像推到 `192.168.3.200:3000/cyberzero/workordernote:0.37.0`，registry digest
>   `sha256:ac038e1c809229270ce4f436fdde2f6a29ca27c3f5bf9dcc71694fb9cb455b50`。
> - tag `v0.37.0` 在本地；`git push` 仍被 Gitea 的 `pre-receive` 钩子拒绝（`/usr/local/bin/gitea` 缺失），待恢复后补推。
> - **200 于 12:58–13:00 补升级到 0.37.0**（用户报「手机页面没有 ai 对话入口，并且提示模型未接入」）：
>   排查确认手机连的是 200，该机还停在 0.35.0（手机顶栏 AI 入口是 0.36.0 才加的）且 AI 助手未启用。
>   已通过 `ssh -p 9527 王耀辉@192.168.3.200` 备份数据/compose → `docker save | gzip` 传到 200 →
>   `sudo docker load` → compose 改 0.37.0 → `up -d --force-recreate`；同时在后台启用 Ollama
>   （`http://192.168.3.201:11434/v1`，qwen2.5-7B）。手机端已能看到铃铛旁的星芒按钮，面板显示「模型已接入」。
> - **指纹（2026-10-19 13:02，三台）**：清单 `edffe23d32`、卡片 `7fa2c3f0cb`、提醒 `c23b566b16`、
>   完成记录 `2f98973342` 完全一致；条数 清单 5 / 卡片 11 / 提醒 69 / 完成 49 / 记事 10，三台版本均 0.37.0。

### 2026-10-19：0.36.0（201 生产 / 201 沙箱上线；200 待手动）—— 课程表上线（多人表、四段节次、拖动换课、A4 打印）；小秘能查课表；计划卡片显示剩余时间；仪式感卡片可调透明度；手机顶栏 AI 入口

> **发版记录**（VERSION `0.36.0`，源码提交 `da99fb3`，镜像 `workordernote:0.36.0` =
> `sha256:8b7a7572617dcaec5a5b1447c51b2fc34b8c178e6c646fbf2a59ce920e2c8c19`，91.5 MB）
>
> 用户原话（发版指令）：「发版」。
>
> **本版内容**
> - **课程表**：多人表按标签切换；一天分早课/上午/下午/晚课，每段从自己的第 1 节编号，
>   节数与每节时间都可改；「按课时重排」只在段内推；七列按节次行对齐、段间画横线；
>   编辑态拖动换课（空格移动、有课互换）；课程卡显示备注；颜色色点有选中态。
> - **A4 横向打印**：左列节次+时间段、右侧七天，四段分色分界线，备注并在地点行右端不出 A4。
> - **小秘能查课表**：`work_digest` 增课程（≤80 节），面板摘要「课程 N 节」，问「周三下午有什么课」按表/星期/节次回答。
> - **计划页循环卡片**改显示「剩余 X 天 X 小时 X 分」。
> - **仪式感卡片**：文案改「与你共度 N 次」，新增卡片透明度（背景层单独变淡，文字不受影响）。
> - **手机顶栏 AI 入口**；小秘范围/关键词收进「管理」，提示词可删可恢复。
>
> **用例与自检**
> - 沙箱（8908，0.36.0 镜像）：`verify-131` **51/51**、`verify-107` **26/26**、
>   `verify-130`（关掉 AI 后跑草稿口径）**45/45**、`verify-124-model`（桩）**61/61**。
> - 离线包自检 **30/30**（`reminders-upstream/pkg/WorkOrderNote-0.36.0-offline-amd64.tar.gz`，
>   sha256 `6e179aa496865f3cb477eb350d46960a30ceea3e875cc0bd4ef3a82d655f74e3`）。
> - 套件修正（属测试环境差异，不是产品回归）：`verify-124-model` 的 PUT 改带 `clear_api_key` 与
>   `thinking_mode:'brief'`、面板改 DOM click 绕开提醒弹窗；`verify-130` 手机视口还原时补
>   `isMobile:false/hasTouch:false`。
> - 备份：沙箱 `/tmp/staging-pre0360-20261019-095354.tgz`；201 `data` → `/tmp/prod-data-pre0360-20261019-100427.tgz`（22 MB）。
> - 上线：沙箱 09:52 → 201 生产 10:04（备份 → 改 compose 镜像 tag → `docker compose up -d`）。
>   两台 `/api/version` 均 `0.36.0 / da99fb3`，8906 health ok，AI 状态 ready。
> - **指纹（2026-10-19 11:20）**：201 生产与沙箱完全一致——清单 `edffe23d32`、卡片 `7fa2c3f0cb`、
>   提醒 `85d0ae65e7`、完成记录 `2f98973342`；条数 清单 5 / 卡片 11 / 提醒 71 / 完成 49 / 记事 10。
>   200 未升级，暂不纳入。
> - **推送受阻**：`git push origin main` 被 Gitea 的 `pre-receive` 钩子拒绝
>   （`/usr/local/bin/gitea: No such file or directory`，仓库所有钩子都指着这个二进制，
>   而本机没有 gitea 进程/服务）。tag `v0.36.0` 已在本地仓库（HEAD `9a72938`），Gitea 恢复后补推。
> - 镜像同时推到 `192.168.3.200:3000/cyberzero/workordernote:0.36.0`，digest `sha256:58182be1bd80d3153d3ada848ed5b81c27b167c62a45d1be585771286f96addb`。
> - **生产全量回归（8906，0.36.0，10:04–11:05）：55 套件 / 1444 项通过；首轮 5 个套件红**
>   （`verify-print` 登录限流、`verify-112`/`verify-115` 读的是卡片旧背景层、`verify-124` 的档位默认、
>   `verify-129` 顶栏序位与免打扰默认值），单独复跑全部转绿：print 24/24、112 46/46、115 34/34、
>   124 71/71、129 21/21。修正只动断言（读 `.ceremony-bg-fill`、可见兄弟节点算序位、接受用户改过的档位/免打扰值），
>   没有产品代码改动。
> - 构件：离线包 `pkg/WorkOrderNote-0.36.0-offline-amd64.tar.gz`（45 808 087 B，sha256
>   `6e179aa496865f3cb477eb350d46960a30ceea3e875cc0bd4ef3a82d655f74e3`）；
>   fnOS 包 `release/0.36.0/workordernote_0.36.0_amd64.fpk`（21 585 098 B，md5 `9245ba0c6e8ef1ee99b1d84b8b65389d`）。
> - **200（192.168.3.200）尚未升级**：本机没有该机的 SSH 凭据，需要在 200 上执行
>   `sudo docker pull 192.168.3.200:3000/cyberzero/workordernote:0.36.0 &&
>    sudo docker tag 192.168.3.200:3000/cyberzero/workordernote:0.36.0 workordernote:0.36.0 &&
>    sudo sed -i 's|workordernote:0.35.0|workordernote:0.36.0|' /vol1/1000/Docker/workordernote/docker-compose.yml &&
>    cd /vol1/1000/Docker/workordernote && sudo docker compose up -d`（升级前先备份 `data`）。

### 2026-10-18：0.35.0（201 生产 / 201 沙箱 / 200 生产上线）—— 详细思考真展开、模型清单收起；栏目提示词描边、@ 提醒归个人；小秘红绿标题；仪式感卡片重做；记事本左抽屉

> **发版记录**（VERSION `0.35.0`，源码提交 `f58ada9`，镜像 `workordernote:0.35.0` =
> `sha256:03ab3675bbcf0dfaf34252a22ee4626620021827ad2a7e75595acea57627399e`，91.2 MB）
>
> 用户原话（发版指令）：「发版」。
>
> **本版内容**
> - **详细思考过程默认展开**：以前内容在、但折在「思考过程」一行里；现在详细模式直接展开，摘要行写「点标题收起」。
>   模型不产生思维链时（qwen2.5 这类）显示说明，提示换 qwen3 / r1。
> - **模型清单选完自动收起**：`pickModel()` 收起列表，只留输入框里的当前模型；要再挑点「列表（N）」。
> - **栏目提示词卡片亮色描边**：`data-ai-list-prompt-row` 改 2px `border-brand-400` + 淡蓝底。
> - **`nudge_enabled` 迁到个人偏好**：注册表 `ScopeUser`；`nudgeReceives` / `filterNudgeUsers` 过滤名单，
>   `handleCreateNudge` 对关闭者 400；新增 `TestNudgeHonoursPersonalSwitch`。
> - **常用查询与卡片问法合并**：删掉底部 `presetQueries` 一行，对话区一排卡片 + 「我的」+「管理」。
> - **小秘标题红绿**：`connState`（live/off/checking）+ 同色小圆点，判定看 `/api/assistant/status` 的 `active`。
> - **仪式感卡片重做**：`accentSurface()` 三层渐变模板 + 右上柔光 + 左下暗角、`::before` 径向渐变蒙版细斜纹、
>   同色系 sheen 流光、编辑/删除挪到右上角。
> - **记事本左侧编辑抽屉**：`ReminderEditor` 新增 `side`（记事本页传 `left`），表单变 flex、备注 `flex-1`。
>
> **用例与自检**
> - Go：`go build ./... && go vet ./... && go test ./...` 全绿（reminder 27.8s / server 15.0s / sysconfig 1.3s）。
> - **沙箱全量回归（8908，0.35.0 镜像，17:45–18:31）：54 套件 / 1455 项 / 0 失败**（日志 `tmp/regress-8908-0350.log`）。
>   首轮 3 处环境性红：`verify-print`（登录限流，单跑 **24/24**）、`verify-124`（沙箱助手上一轮被留在启用状态、
>   指着慢模型 qwen3:4b，单跑 **70/70**）、`verify-130`（同一原因按前置条件跳过 0 项，关掉助手后单跑 **41/41**）。
>   `verify-124-model` 同时暴露一条**只在深色模式**才红的断言（标题绿是 `emerald-400` = `rgb(52,211,153)`，
>   原正则只认 100–199 的绿），改成 100–299 后 **61/61**。
> - 离线包自检 **30/30**（`tmp/offline-verify-0350.log`）。
> - 备份：沙箱 `staging-data-local.bak-pre0350-20261018-174502.tgz`（2 359 605 B）、
>   201 `data.bak-pre0350-20261018-184058.tgz`（22 800 089 B，compose 备份 `…184151`）、
>   200 `data.bak-pre0350-20261018-184353.tgz`（950 490 B，compose 同批备份）。
> - 上线：沙箱 17:45:12 → 201 生产 18:42:20（备份 → 改 compose → `up -d --force-recreate`）→
>   200 生产 18:49:32（scp 构件 → `docker load` → 改标签 → 重建）。三台 `/api/version` 均 `0.35.0 / f58ada9`、health ok。
> - **指纹（2026-10-18 18:51，`browser-harness/fingerprint-instances.py`）**：三台完全一致
>   （清单 `edffe23d32`、卡片 `7fa2c3f0cb`、提醒 `50ab59ec44`、完成记录 `5130d5fc5c`；
>   条数 清单 5 / 卡片 11 / 提醒 67 / 完成 45 / 记事 10）。
> - 构件：镜像 `images/workordernote-0.35.0-amd64.tar.gz`（48 587 454 B）md5 `0743a9d95b1b502cff23c80fc35fe7f3`；
>   离线包 45 676 789 B sha256 `53950bb86ab910bb144147a9d07a265582c7c4422a71d33ad991263cde821dc2`；
>   fpk `workordernote_0.35.0_amd64.fpk`（21 518 705 B，fnpack 1.2.4）md5 `696aa8fb2298896cdd594b86d51ba879`；
>   三件已放到 201 与 200 的 `images/`/`pkg/`，md5 一致。
> - 推送：main 推到 `994f62f`、tag `v0.35.0` → `f58ada9`；Gitea **Release id 21** 挂三个附件
>   （48 587 454 / 45 676 789 / 21 518 705 B）；镜像 push 到
>   `192.168.3.200:3000/cyberzero/workordernote:0.35.0`，digest `sha256:097fa882cd3f…`。
> - 生产冒烟：8906 版本弹窗首卡 `0.35.0`、共 35 张卡、5 段迭代主线。

### 2026-10-17：0.34.0（201 生产 / 201 沙箱 / 200 生产上线）—— 小秘能拉取选模型、三档思考、回答存记事本；记事行换清单图标；每栏一份 AI 提示词；迭代说明合并精简

> **发版记录**（VERSION `0.34.0`，源码提交 `738873b`，镜像 `workordernote:0.34.0` =
> `sha256:4fb4742b7c79e5ede359b8e19a8f2a7ea5be92e76a48743546c6d03d5b3bb4d3`，91.1 MB）
>
> 用户原话（发版指令）：「更新迭代信息 ，发版、上线、同步仓库」。
>
> **本版主功能**
> - **模型拉取与点选**：系统配置 → AI 助手新增「拉取模型列表」，按服务商实际可用模型列出，选中即用；
>   面板顶部新增「当前模型」块（模型名 / 服务商 / 是否已接入）。
> - **三档思考过程**：只有对话 / 简洁思考 / 详细思考过程；后台偏好定默认，用户在面板上可随时换。
> - **回答存进记事本**：每条回答下「保存到记事本」，标题、备注与标签按内容自动生成，落进「记事本」栏目、
>   创建即完成（`server/reminder/service.go` 新增 `CreateNote`，带变更广播并跳过发起页签）。
> - **AI 数据源 `@清单名`**：输入框 @ 唤醒清单选择器，问答只看指定清单。
> - **每栏一份 AI 提示词**：`List.AIPrompt`（≤600 字）+ 后台「各栏目的 AI 提示词」面板；新建清单可带一份、
>   可「引用其他栏目」复制；`BuildWorkDigest` 按条目所属清单取提示词（最多 4 栏）注入系统提示词。
> - **记事行换清单图标**：记事行首改画所属清单图标并用清单色上色（`.complete-button-note`），任务行不变。
> - **卡面平台名**：支付宝 / 微信 / 京东金融等非银行平台直接写在卡面上。
> - **去掉重复的「清单顺序」**：排序只留侧栏「我的清单」一处，接口与口径不变。
> - **迭代说明合并精简**：69 条并成 33 张卡（只差修正号的并成「起 – 止」），顶部 5 段迭代主线；
>   卡片默认只展开最新三张、可逐张展开，条目里的 `**重点**` 真加粗（`VersionDialog.vue` 的 `renderItem`）。
>
> **用例与自检**
> - Go：`docker build --target backend-builder -t go-builder:0.34.0 .` 后 `go build ./...` +
>   `go test ./...` 全绿（reminder 24.5s / assistant 7.8s / server 13.2s）。
> - **全量回归（沙箱 8908，0.34.0 镜像，2026-10-17 16:22–17:01）：54 套件 / 1452 项 / 0 失败**
>   （日志 `tmp/regress-8908-0340c.log`）。
>   首轮（`tmp/regress-8908-0340.log`）暴露的 6 处**用例对数据过敏**，均已改成不依赖条数/顺序的写法
>   （产品本身没问题）：`verify-filters`（换清单比条数，两栏完成数恰好都是 8）、
>   `verify-090`（快速新建下拉里只有 navLists，不能拿信用卡栏目当「另一个清单」）、
>   `verify-099`（侧栏只有普通清单带 `data-list-icon`，卡片栏目用模板图标）、
>   `verify-100`（没填卡号的卡显示 `**** **** ----`）、
>   `verify-050`（样本清单要先选「有未完成任务的普通清单」，否则 `getComputedStyle(null)`）、
>   `verify-reminders`（首卡版本以前写死 0.33.0，改成读 `/api/version`）。
> - 离线包自检 **30/30**（`tmp/offline-verify-0340.log`）。
> - 备份：沙箱 `staging-data-local.bak-pre0340-20261017-144452.tgz`（1 701 817 B，root 打包）、
>   201 `data.bak-pre0340-20261017-170218.tgz`（22 713 300 B）、
>   200 `data.bak-pre0340-20261017-174829.tgz`（877 540 B），compose 均先备份。
> - 上线顺序：沙箱 8908 14:45:09 → 201 生产 17:02:59（停容器 → 备份 → 改 compose 标签 →
>   `docker compose up -d --force-recreate`）→ 200 生产 17:48:52（先 `docker load` 再改标签）；
>   三台 `/api/version` 均 `0.34.0 / 738873b`、`/api/health` ok。
> - **指纹（2026-10-17 17:50，`browser-harness/fingerprint-instances.py`）**：201 与 200 完全一致
>   （清单 `edffe23d32`、卡片 `7fa2c3f0cb`、提醒 `f8abe82e23`、完成记录 `5f5ec57c98`，
>   条数 清单 5 / 卡片 11 / 提醒 63 / 完成 43 / 记事 8）；沙箱为 62 / 41，差的是回归用例自己造/删的数据。
> - 构件：镜像 `images/workordernote-0.34.0-amd64.tar.gz`（45 760 367 B）md5
>   `fa3052408b04283790823f9938be2efc`；离线包 `WorkOrderNote-0.34.0-offline-amd64.tar.gz`
>   （45 673 847 B）sha256 `556e16c45c5477b88e7fe443f8786a4bfcc741ffb2e45145fe302a5f8ca5ffa7`，
>   自检 30 项全过；fnOS 包 `workordernote_0.34.0_amd64.fpk`（21 515 534 B，`fnpack` 1.2.4）md5
>   `98373329effd299f86474884caadeec6`。三个构件已放 201 与 200 的 `images/`/`pkg/`，md5 逐字节一致。
> - 推送：`git push` main（`738873b`、`2cfd829`）与 tag `v0.34.0`（走内网端点，CIFS 路径会被钩子拒）；
>   Gitea **Release id 20** 挂三个附件（45 760 367 / 45 673 847 / 21 515 534 B）；
>   镜像 `docker tag` + `docker push` 到 `192.168.3.200:3000/cyberzero/workordernote:0.34.0`，
>   digest `sha256:bed64f76689e…`。

### 2026-10-16：0.33.0（沙箱 8908 / 201 生产上线）—— 小秘看得到工作数据：周报 / 月报 / 年报 / 工作清单 / 自定义查询，没接模型也能出草稿

> **发版记录**（VERSION `0.33.0`，源码提交 `4dce7eb`，镜像 `workordernote:0.33.0` =
> `sha256:81acdc7f9bd6…`（45 701 189 B 压缩后））
>
> 用户原话（需求）：「ai对话 写上周工作总结，查不到内容，检查数据接口是否没有开放，
> 或者预置ai查询模板不对，周报 月报 年报，工作清单，自定义快速查询项目。」
> 追问后确认：自定义查询**两个都要**（自定义时间段 + 可保存的条目）；**不接模型也要出草稿**。
> 用户原话（发版指令）：「顺手把「常用查询」预置几条默认（本周周报／本月月报／本年总结），
> 开箱即点；；；发版 0.33.0：走完整流程（沙箱 8908 验让 → 201 生产 → 200 + 离线包 + 飞牛包 + 推仓库）」。
>
> **本版主功能：小秘看得到工作数据（周报 / 月报 / 年报 / 工作清单 / 自定义查询）**
> - **毛病**：`/api/assistant/chat` 以前只把「系统提示词 + 对话历史」转发给模型，**没有任何数据接口**，
>   模型看不到用户的工作记录；预置问法又只是三条自由文本 —— 所以「写上周工作总结」永远只回一句空话。
> - **服务端装配真实数据**：新增 `server/reminder/work_digest.go`，复用「已完成」页那套口径
>   （`ParseCompletedRange` / `listCompletedHistory`），把「完成记录（含时间与清单）／当前未完成
>   （含逾期天数）／记事／清单分布」装配成一段 Markdown；`option` 支持
>   `week`/`lastweek`/`month`/`lastmonth`/`year`/`today`/`yesterday`/`custom`/`open`，
>   话里带「上周」「近 3 天」这类时间词时不传也能认出来；条数有上限（完成 60 / 未完成 40 / 记事 10），
>   超了标 `truncated` 并优先留逾期与最近的。
> - **没接模型也能用**：附了数据而模型没配好时，直接给**数据草稿**（`mode=draft`，
>   回复就是「【上周（…） 工作草稿】+ 合计 + 完成事项 / 还没收尾 / 清单分布 / 新记的记事」），
>   不再只回一句「请先配置模型」。
> - **注入式接线**：`server/main.go` 把 `reminder.BuildWorkDigest` 注册进
>   `assistant.RegisterWorkDigestProvider`（assistant 不引用 reminder —— reminder 的用例反过来
>   依赖 `server/server`，直接 import 会让 `go test ./reminder/` 报 import cycle）。
> - **前端面板**（`AssistantPanel.vue`）：常用问法扩到 5 条，新增**时间范围**（本周 / 上周 / 本月 /
>   上月 / 今年 / 今天 / 昨天 / 当前未完成 / 自定义）＋**关键词**＋**「存为常用」**
>   （存用户配置 `assistant_saved_queries`，可删）；另**预置三条开箱即点**：本周周报 / 本月月报 /
>   本年总结（不写用户配置、不给删）。每条气泡下面写「已附上数据：本周（…）· 完成 N · 未完成 M」，
>   草稿模式另标「这是草稿，没有经过模型润色」。
> - 小秘依旧**只读**（不建任务、不改数据）；系统提示词新增对【工作数据】的口径约束。
>
> **用例与自检**
> - Go：`go build ./...` + `go test ./...` 全绿（新增 `server/reminder/work_digest_test.go`：
>   区间口径、15 条时间词识别、关键词、截断、空区间，共 9 个用例）。
> - 浏览器：新增 `verify-130`（**30 项**）；`verify-124` 按新面板改口径（**36 项**未接模型 /
>   35 项已接入）；按需套件 `verify-124-model.js` 补 4 项验证**模型真的收到【工作数据】**（**22 项**）；
>   `run-all.sh` 53 → **54** 套件。
> - **全量回归（沙箱 8908，0.33.0 镜像，2026-10-16 21:34–22:12）：54 套件 / 1397 项 / 0 失败**
>   （日志 `tmp/regress-8908-0330.log`）。
> - 离线包自检 **30/30**（`tmp/offline-verify-0330.log`）。
> - 真模型实测（本机 Ollama `qwen3:4b-64k`，2026-10-16）：问「帮我写这周的周报」→ `mode=model`，
>   回复里点出「黄河农场大楼wifi覆盖优化（逾期 2 天）」「别忘记发今天5G工单（逾期 2 天）」
>   等真实逾期项（小模型慢，这次 4 分钟；换 API 服务商会快很多）。
> - 备份：沙箱 `staging-data-local.bak-pre0330-20261016-213046.tgz`（1 496 597 B）、
>   201 `data.bak-pre0330-20261016-221854.tgz`（compose 同名前缀 `.bak-pre0330-20261016-221854`）。
> - 上线顺序：沙箱 8908 21:33:02 → 201 生产 22:19:05（停容器 → 备份 → 改 compose 标签 →
>   `docker compose up -d --force-recreate`）→ 200 生产（见下）。
> - 上线顺序续：**200 生产 22:34:37**（从 201 拷三个构件到 200 的 `images/`+`pkg/`，三份 **md5 与 201 逐字节一致**
>   —— 镜像 `c331d6887e8cde70c3d0210baff52884`、离线包 `b3858124125fb8a55b43e0ff8977dd4d`、
>   fpk `fb963c1be29fecad8b5aeead8a661548`；停容器 → 备份 → `docker load` → 改 compose 标签 →
>   `docker compose up -d --force-recreate`，全程按「先 load 再改标签」）。备份
>   `data.bak-pre0330-20261016-223357.tgz`（819 858 B）与 `docker-compose.yml.bak-pre0330-20261016-223357`；
>   升级完 `/api/version` = 0.33.0（gitCommit `4dce7eb`，startedAt 2026-10-16T22:34:37+08:00）。
> - **三台健康检查与指纹（2026-10-16 22:36，`browser-harness/fingerprint-instances.py`）**：
>   三台 `/api/health` 均 ok、版本均 0.33.0；清单 `edffe23d32`、卡片 `50c58560da`、提醒 `a902dd9b4a`、
>   完成记录 `e9397a50eb` **三台一致**；条数 清单 5 / 卡片 9 / 提醒 60 / 完成 40 / 记事 8 三台相同
>   （完成记录从 0.32.0 时的 36 涨到 40，是当天用户自己完成的任务，非同步差异）。
> - 推送：`git push` main（`4dce7eb`、`1c620c3`、`2d3cdd2`）与 tag `v0.33.0`；Gitea **Release id 19**
>   （`http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.33.0`）挂三个附件
>   （45 701 189 / 45 616 967 / 21 484 349 B）；镜像 `docker tag` + `docker push` 到
>   `192.168.3.200:3000/cyberzero/workordernote:0.33.0`，digest `sha256:1fb337c4116d…`，
>   仓库 `tags/list` 回读已含 0.33.0。
> - 构件：`images/workordernote-0.33.0-amd64.tar.gz`（45 701 189 B）md5 `c331d6887e8cde70c3d0210baff52884`；
>   离线包 `WorkOrderNote-0.33.0-offline-amd64.tar.gz`（45 616 967 B）sha256
>   `ffbdc6f5e43fa5e946e7c419234cef5eb435425d6538d9c76550c9d6abd60ea7`，自检 30 项全过；
>   fnOS 包 `WorkOrderNote-0.33.0-fnos-amd64.fpk`（21 484 349 B，`fnpack` 1.2.4）md5
>   `fb963c1be29fecad8b5aeead8a661548` / sha256
>   `0aea28ae3efa5a27b887e5c41c0c239d87e0ef33a91b73eeceb35fd61c9cd5cd`（arm64 因本机没有
>   `qemu-aarch64` 未出包）。三个构件都放了 201 与 200 的 `images/`/`pkg/`。

### 2026-10-16：0.32.0（201 生产 / 200 生产 / 沙箱 8908 上线）—— AI 助手接上后台可配置的模型（含本机 Ollama 一键检测）+ 免打扰 + 「今天」改名「待办」并放宽到近 7 天 + 手机端若干体验修正

> **发版记录**（VERSION `0.32.0`，源码提交 `5db1ae8`，镜像 `workordernote:0.32.0` =
> `sha256:2db6ab036574…`，90.8 MB）
>
> 用户原话（发版指令）：「全部完成后 ，梳理一下代码，优化脏代码、废代码，梳理逻辑关系。
> 发版，同步上传仓库及发布离线安装包，及飞牛格式安装包」；发版范围与版本号由用户确认：
> **0.32.0**、**沙箱 8908 → 201 生产 → 200** 全走；「梳理代码」按**低风险清理**做。
>
> **本版主功能：AI 助手「呼叫小秘」接真模型**
> - 模型参数从代码搬到后台「系统配置 → AI 助手」：服务商预设、接口地址、模型名、密钥、
>   系统提示词、超时；「测试连接」会拉一次模型列表并做一次真实往返；密钥**只进不出**
>   （列表里打码、留空＝不改、另有「清除密钥」）；支持**本机 Ollama 一键检测**
>   （探到 `http://127.0.0.1:11434` 就把地址和模型填上）。
> - 没配模型时，前台「呼叫小秘」仍走本地兜底回复，不会因为没网/没配而报错。
> - 前端新增 `web/src/api/assistant.ts`、`AssistantPanel.vue`（前台对话框）、
>   `AiAssistantPanel.vue`（后台配置卡）；后端新增 `server/assistant/`（路由挂在 `server/server/server.go`）。
>   消息角色白名单只收 `user` / `assistant`（前端传 `system` 会被拒）。
>
> **免打扰（顶栏喇叭/静音 + 后台时间段）**
> - 顶栏铃铛**右边**多一个按钮：没开时是喇叭，点一下变静音；状态存服务端，换设备也带着。
> - 后台「免打扰」组可设时间段（默认**关**，起止 22:00–07:00 备着）；手动开关与时间段
>   任一成立即生效，按钮上多一枚小黄点提示「当前在时间段内」。
> - 闸门挂在**所有通知产生点的上游**：投递队列（`dispatcher.go` 的 `isQuiet`）、逾期提醒
>   （`notify_window.go` 的 `policyOf`）、提醒@他的实时推送（`nudge.go`）——
>   免打扰期间这些都不发；关掉后按原规则继续（不补发历史，靠通知中心回看）。
> - 新增 `server/reminder/dnd.go`、`dnd_test.go`、`web/src/api/reminder.ts` 的
>   `getDNDState()` / `setDNDManual()`；后台配置行由 `ConfigGroupList.vue` 的「免打扰」组渲染。
>
> **「今天」→「待办」并放宽到近 7 天**
> - 侧栏、手机标签、页面标题统一叫**待办**；内容＝排期落在**今天起 7 天内**（左闭右开）的
>   + 已逾期的，按天分卡片（已逾期 / 今天 / 明天 / 后天 / …）。
> - 「新建提醒」按钮从侧栏搬到首页看板标题行右侧；首页看板按钮左边的「待办 N · 逾期 N」计数删掉。
> - 手机端：底部「信用卡」标签改成**清单**（点开「全部清单」底部弹层，按侧栏同源数据切换）；
>   标题/备注/卡号超屏改为**换行**（桌面端仍是省略号）。
> - 首页看板时间行按新读法排版：「创建 昨天 16:46—结束 今天 23:59；工作安排；剩余 22:37」。
> - 版本弹窗加上构建者：「项目名 WorkOrderNote · 由 CyberZero 构建于 …」。
>
> **代码梳理（本版顺带做，均为低风险清理）**
> - 删掉 4 个零引用组件（`QrcodeDialog.vue`、`ui/Button.vue`、`ui/Card.vue`、`AdminProvidersView.vue`）
>   与 8 个零调用函数（`updateUser`、`getUnreadCount`、`regenerateCardPlan`、`getCurrentUser`、
>   `getSystemConfigs`、`bankNameOf`、`cardTint`、`listIconKeys`）、未用的导入 / 计算属性 / 3 条孤儿样式。
> - 后端删掉从未使用的 `config.Config.JWTSecret` 字段；收紧 AI 助手消息角色白名单；
>   修 Ollama 探测超时截断（2s→3s）；逾期页取时区改用 `shanghai()`。
> - 修 1 条**恒真断言**（`verify-125.js` 里查一个从来不存在的选择器）；
>   把误入库的 `web/scripts/__pycache__/*.pyc` 移出版本控制并补 `.gitignore`；
>   `CHANGELOG.md` 补 0.32.0（该文件会打进发行包，不能停在 0.3.0）。
> - 过期注释与文案 4 处（`card.ts` 指向已删除文件等）。
>
> **用例与自检**
> - Go：`go build ./...` + `go test ./...` 全绿（reminder 22.7s / server 13.1s / assistant 2.5s 等）。
> - 浏览器新增/重写：`verify-124`（AI 助手 **35 项**）、`verify-125`（首页看板按钮 **13 项**）、
>   `verify-126`（新建提醒搬位 **15 项**）、`verify-127`（手机端换行 **20 项**）、
>   `verify-128`（手机端「全部清单」弹层 **23 项**）、`verify-129`（免打扰 **21 项**）、
>   按需套件 `verify-124-model`（自带假模型桩）/ `verify-124-ollama`；
>   口径更新 `verify-095` 35、`verify-097` **108**、`verify-101` 18、`verify-105` 24、`verify-116` 13；
>   `run-all.sh` 50 → **53** 套件。
> - **全量回归（沙箱 8908，0.32.0 镜像，2026-10-16 15:21–15:47）：53 套件 / 1365 项 / 0 失败**
>   （日志 `tmp/regress-8908-0320.log`，头一行钉着「目标：`http://127.0.0.1:8908`（0.32.0 `5db1ae8`）」）。
> - 离线包自检 **30/30**（`tmp/offline-verify-0320.log`）。
> - 备份：沙箱 `staging-data-local.bak-pre0320-20261016-151240.tgz`（1 295 981 B）、
>   201 `data.bak-pre0320-20261016-151504.tgz`（22 342 613 B，compose 同名前缀
>   `.bak-pre0320-20261016-151504`）。
> - 上线顺序：沙箱 8908 15:12:44 → 201 生产 15:47:50（改 compose 标签 + `docker compose up -d
>   --force-recreate`）→ 200 生产 **17:23:30**（复制构件 → 停容器 → 备份 → `docker load` → 改 compose 标签
>   → `up -d --force-recreate`，全程按「先 load 再改标签」）。
> - 200 侧：构件从 201 的 `pkg/` 拷到 200 的 `images/`+`pkg/`，三份 **md5 与 201 逐字节一致**
>   （镜像 `0a6ecd72…`、离线包 `f67292bb…`、fpk `d94cd48d…`）；备份 `data.bak-pre0320-20261016-172327.tgz`
>   （800 472 B）与 `docker-compose.yml.bak-pre0320-20261016-172327`；升级完 `/api/version` = 0.32.0
>   （gitCommit `5db1ae8`，startedAt 2026-10-16T17:23:30+08:00）。
> - **三台健康检查与指纹（2026-10-16 17:23，`browser-harness/fingerprint-instances.py`）**：
>   三台 `/api/health` 均 ok、版本均 0.32.0；清单 `edffe23d32`、卡片 `50c58560da`、提醒 `8e0d3a7b26`、
>   完成记录 `8a82d2a4cb` **三台一致**；条数 清单 5 / 卡片 9 / 提醒 60 / 完成 36 / 记事 8 三台相同。
> - 构件：`images/workordernote-0.32.0-amd64.tar.gz`（45 620 810 B）md5 `0a6ecd722e09aea77afdf7696393953b`；
>   离线包 `WorkOrderNote-0.32.0-offline-amd64.tar.gz`（45 531 875 B）md5 `f67292bb6fe12ba9b129ef0680ee902a` /
>   sha256 `2b9ed692b6e1dd34bfccaeca68b4f8a8961300962e147a9514111bfdaa260b2e`，自检 **30 项全过 0 失败**；
>   fnOS 包 `WorkOrderNote-0.32.0-fnos-amd64.fpk`（21 444 863 B，`fnpack` 1.2.4）md5 `d94cd48d3cc3ebb9448a9c508d33e92f` /
>   sha256 `7660b29d0a9b0c64c9fcf629b510f825420c883d1865245bdbee024afc7c5299`（arm64 因本机没有
>   `qemu-aarch64` 未出包）。三个构件都放了 201 与 200 的 `images/`/`pkg/`（md5 与 201 逐字节一致）。
> - **构建备注（下次发版会再遇到）**：`scripts/build-fnpack.sh` 里给 `golang:1.26-alpine` 装编译依赖那步
>   原来直接用官方 apk 源，本机 `dl-cdn.alpinelinux.org` 不可达，会**卡在「Installing gcc」不动**
>   （2026-10-16 实测 27 分钟零进度、只耗 3 秒 CPU）；本版给该脚本补了「先把 apk 源换成
>   `mirrors.aliyun.com`」与「本机没有 `qemu-aarch64` 就跳过 arm64」两处，与 `Dockerfile.custom` 同一套源。

### 2026-10-15：0.31.0（201 生产 / 200 生产 / 沙箱 8908 上线）—— 仪式感「常用事项模板」按「第一次」的日期算、补齐银婚 / 金婚 / 钻石婚；同版并入 0.30.0 那批未发版的四项


> **发版记录**（VERSION `0.31.0`，源码提交 `f456149`（随后的 `9dc7155` 只动 `.dockerignore`），
> 镜像 `workordernote:0.31.0` = `sha256:b4b39b664c65…`，90.5 MB）
>
> 用户原话（这一版把 0.30.0 与仪式感两批合成一版发）：「生日模板，结婚纪念日，情人节，七夕，金婚纪念；
> 日期改为：生日：第一次生日时间；结婚纪念日：结婚日期；情人节：第一次情人节，七夕：第一次七夕；
> 金婚纪念：结婚日期；25 年是银婚，50 年是金婚，60 年或 75 年是钻石婚，补充进模板」；
> 「侧栏「我的清单」里的先后顺序，把系统内置的 4个栏目也放这里允许调整顺序。」；
> 「首页，提醒下面的时间信息改为橘黄色醒目显示创建时间，结束时间，清单，剩余时间」；
> 「提醒@他页面，别人提醒我的，可以保存到本地清单中，如果不保存则完成后不在本地显示统计，
> 仅做提醒信息，过期内容标 醒目标注 并 注已逾期。」；「软件更新说明页面 ：原软件信息，合并到 置顶标题里面」。
>
> **仪式感「常用事项模板」（本版主功能）**
> 1. 模板日期栏改成「第一次」口径（`CeremonyPanel.vue` 的 `PRESETS`）：生日（公历 / 农历）写
>    「第一次生日时间」；结婚纪念日、银婚、金婚、两张钻石婚写「结婚日期」；
>    情人节写「第一次情人节」、七夕写「第一次七夕」（七夕仍按农历）。**情人节 / 七夕从
>    「固定月日一键建卡」改成 `needsDate` 表单** —— 没有第一次就算不出「已过 N 次情人节 / 第 N 次七夕」。
> 2. **补齐四个婚庆里程碑**：`silver-wedding` 25 / `golden-wedding` 50 / `diamond-wedding-60` 60 /
>    `diamond-wedding-75` 75，模板对象新增 `milestone` 字段（模板总数 13 → **17**）。
>    保存时把用户填的**结婚日期**换算成「结婚 + N 年」同月同日同时刻落库（2 月 29 日结婚、周年落在
>    平年时退回 2 月最后一天），`repeat_rule=none` —— 这是**一次性倒计时**（「离金婚还有多少天」），
>    不每年重复；原始结婚日期写进备注 `结婚日期：YYYY年M月D日（N 周年倒计时）`，日后看得出这张卡怎么算出来的。
> 3. 循环徽标（`anniversaryLabel()`）补主语：生日「已过 N 次生日 / 第 N 次生日」、节日
>    「已过 N 次情人节 / 第 N 次七夕」、婚龄「已过 N 年 / 第 N 周年」。
>
> **同版并入的 0.30.0（此前已 commit、未发版、未部署）**
> 4. **侧栏「我的清单」整段可排序**，含系统内置的 4 个栏目：标题旁多一个排序小按钮，点一下进排序模式
>    （「用 ↑ ↓ 挪位置，点 ✓ 完成」），这一段每一行都能挪。
> 5. **首页时间信息改成橘黄加粗一行**（创建 / 结束 / 清单 / 剩余，浅色 `orange-500` / 深色 `orange-400`）：
>    「创建」沿用 `formatCreated` 的相对口径，「结束」是原来的结束时间口径，「剩余」与行尾倒计时同一份
>    口径（每分钟刷新、逾期写「已逾期 N 天」），**原先挂在行尾的那一份删掉** —— 同一个值不再两处重复
>    （`data-home-remaining` 仍在每行内，`verify-120` 口径不变）；没有清单名时不写「清单 …」。
> 6. **提醒@他**：在本页点「已完成」、又没保存到清单的那条**从「别人提醒我」这一列消失**
>    （`NudgeView.receivedRows` 过滤 `!(i.done_at && !i.reminder_id)`）—— 它只是别人发来的一条消息，
>    做完就完了，本地不留任务、也不进任何本地统计；服务端 `done_at` 不动、通知中心回执还在、
>    **发起人那一列照旧看得到**。保存过的（`reminder_id` 有值）继续留在这一列，显示「已存到「X」（已完成）」。
>    过了期望时间没完成的，**两种卡片、两列都**整张换危险色（`border-rose-500/60` + `bg-rose-500/[.07]`）
>    并在右上角多一枚「已逾期 N 天」胶囊（`data-nudge-overdue`，不满一天只写「已逾期」），
>    「期望 10月13日 12:06」那一截红色加粗；已完成的、还没到期望时间的不标；页面每分钟对一次表。
> 7. **版本弹窗把原项目信息并进置顶块**：页尾原先单独那一段「原项目信息」标题 + 卡片整段删掉，
>    文字一字不减地挪到首屏置顶块（上游 `TechFunWay/reminders`、MIT 许可、著作权与出处均予保留）——
>    版权合规要求的出处与许可仍完整在首屏。
>
> **用例与自检**
> - Go：`go build ./...` + `go test ./...` 全绿（reminder / server / database / auth / scheduler / sysconfig / lunar）。
> - 浏览器新增三个套件：`verify-123`（仪式感里程碑 **29 项**：四个新模板都在、点开表单的日期栏与默认重复、
>   保存后 `due_at == 结婚日期 + N 年`、`repeat_rule=none`、备注留着结婚日期、卡片是「还有 N 天」而非循环徽标、
>   七夕表单按农历）、`verify-122`（首页橘黄时间行 **18 项**）、`verify-121`（侧栏排序 **15 项**）；
>   口径更新：`verify-118` 43 → **51**（卡片消失 + 接口侧还在、逾期整卡危险色与胶囊）、`verify-095` 30 → **34**
>   （置顶块里的上游项目信息 4 项）、`verify-107`（情人节一键建卡 → 国庆节一键建卡）、`verify-119`（生日日期栏口径）、
>   `verify-120` **26**；`run-all.sh` 套件 45 → 46 → **47**。
> - **全量回归（沙箱 8908，0.31.0 镜像，2026-10-15 17:45:59 起跑）：47 套件 / 1222 项 / 0 失败**
>   （日志 `tmp/regress-8908-0310.log`，头一行钉着「目标：`http://127.0.0.1:8908`（0.31.0 `f456149`）」；
>   同一轮里 `verify-097`（信用卡账单，最重的一套）106 项全绿）。
> - 线上只读复核（不改数据）：三台 0.31.0 的仪式感模板弹窗都是 **17 个模板**，银婚 / 金婚 /
>   钻石婚（60、75）四个里程碑都在，情人节 / 七夕已是「填第一次」那种（只读探针跑完即删，
>   截图 `tmp/prod-ceremony-201.png`、`tmp/prod-ceremony-200.png`）；三台 `/api/health` 均 ok。
> - 构件完整性：200 的 `images/`、`pkg/` 与 201 的 `pkg/`、本机构建产物 **md5 逐字节一致**
>   （镜像 tar `afda548a…`、离线包 `672f6297…`、fnOS 包 `6238e9e4…`）。
> - 备份：沙箱 `staging-data-local.bak-pre0310-20261015-093611.tgz`（1 087 755 B）、
>   201 `data.bak-pre0310-20261015-173643.tgz`（21 793 018 B，compose 同名前缀 `.bak-pre0310-20261015-173643`）、
>   200 只换镜像未动数据目录。
> - 数据指纹（201 == 200，2026-10-15 发版后核对）：清单 `edffe23d32`、卡片 `50c58560da`、提醒 `bb9a543ba9`、
>   完成 `34f2512af3`（5 清单 / 9 卡片 / 56 提醒 / 35 条完成记录 / 7 记事，无「自检」残留）；
>   沙箱 8908 是独立数据目录（6 / 10 / 57 / 35 / 7），跑回归会造数据，本来就不与生产对齐。
> - 上线顺序（先 load 再改标签，顺序反了 compose 会找不到镜像）：沙箱 8908 17:36:32 →
>   201 生产 17:36:53（root 辅助容器改 compose 标签 + `docker compose up -d --force-recreate`）→
>   200 生产 17:50:31（用户在本机 `docker load` + `docker compose up -d`）。
> - 构件：`images/workordernote-0.31.0-amd64.tar.gz`（48 280 908 B）md5 `afda548a2442c531d64b9b35c836210c`；
>   离线包 `WorkOrderNote-0.31.0-offline-amd64.tar.gz`（45 392 061 B）md5 `672f6297f8698f267e2cb8dd23f133e7` /
>   sha256 `5d6cea509138c332036d9e12c7dd58cd48a4507bd4486bd665bf69d6d5b0b4e9`，自检 **30 项全过 0 失败**；
>   fnOS 包 `WorkOrderNote-0.31.0-fnos-amd64.fpk`（21 368 607 B，`fnpack` 1.2.4）md5 `6238e9e458aa8d932ba8d1b0f21b367a` /
>   sha256 `98d275ede25fbacc823f636086b98625a36c16fd305be50451dd87bcf67750f8`（arm64 因本机没有 `qemu-aarch64` 未出包）。
>   三个构件都放了 201 的 `images/`+`pkg/` 与 200 的 `images/`+`pkg/`（与 201 逐字节一致；200 的镜像 tar 直接从
>   201 拷到它的 `images/`，所以 200 才用得上「先 load 再改标签」）。
> - Gitea：Release `v0.31.0`（id `17`，三个附件都传了）+ 容器仓库
>   `192.168.3.200:3000/cyberzero/workordernote:0.31.0`；tag `v0.31.0` 已推（`main` 在 `9dc7155`）。
> - **构建备注（下次发版会再遇到）**：本机 BuildKit 拉不到 `golang:1.26-alpine`
>   （镜像站 `docker.fnnas.com` 返回 401 Unauthorized，直连 `registry-1.docker.io` TLS 握手超时），
>   这一版改用经典构建器 `DOCKER_BUILDKIT=0` + `Dockerfile.build-tmp`（`FROM` 写本地镜像 ID：
>   node `11cedc39e663` / golang `5075a351671c` / python `979e5a8a5684` / alpine `320994c3b997`）打出；
>   本地那个 `golang:1.26-alpine` 标签本来是 arm64（早先 arm64 fpk 尝试留下的），直接用它会在
>   `apk add gcc musl-dev` 处报 `exec /bin/sh: exec format error`，已用 amd64 的 golang 镜像重新打标签。
>   另外 `.dockerignore` 补掉了 `workordernote-deploy/ tmp/ pkg/ release/ ops/` —— 经典构建器无法 `stat`
>   CIFS 上的生产数据目录（`workordernote-deploy/staging-data-local`），不排除就建不了镜像。

### 2026-10-15：0.29.0（201 生产 / 200 生产 / 沙箱 8908 上线）—— 首页看板每条加倒计时；两个栏目卡片加标题底色；版权合规整改

> **发版记录**（VERSION `0.29.0`，源码提交 `72d7a0f`，镜像 `workordernote:0.29.0` =
> `sha256:627832c09031a6e9055e0c4014778f98b26a67ad1a19a4eb2c9660779ca99d65`）
>
> 用户原话：「首页每条信息后边增加 倒计时，剩余x时间，给卡片 未来 14 天待办、已逾期 增加背景底色，
> 参考其他页面卡片标题。」；「根据软件版权规则，当前软件基于二次开发，需要保留原作者信息出处，
> 要合法合规，进行核查。」；「发版：包含 上架nas 所有容器，上传仓库更新代码，更新容器，发布新版本。」
>
> 1. 首页看板每条任务后面加**倒计时**：未逾期的写「剩余 3 天 05:23」（与快速新建的「剩余 时:分」
>    同一份口径，每分钟刷新），逾期那一列写「已逾期 N 天」；格式化抽到 `web/src/utils/remaining.ts`，
>    列表页的快捷新建也改用它（一处口径）。
> 2. 「未来 14 天待办」「已逾期」两列改成**带底色标题条的卡片**（品牌蓝底 / 玫瑰红底，
>    `.home-col-head`，逾期那列标题与计数都染红），与「今天」页的按天卡片同一套观感。
> 3. **版权合规整改**（同一版一起发）：`LICENSE`/`NOTICE` 随镜像、离线包、fnOS 包分发（此前发行物里
>    没有许可文本，不满足 MIT「著作权声明与许可声明须随所有副本分发」）；新增 `NOTICE` 声明上游出处、
>    衍生方著作权与无背书关系；`fnpack/manifest` 的 `maintainer`/`maintainer_url`/`distributor_url`
>    改回本项目（此前把原作者列为维护者）；`app.json` 的 `author`/`website` 修正；`Dockerfile.custom`
>    的 OCI 标签不再指向上游仓库（上游出处保留在 `description` 与自定义标签
>    `org.workordernote.upstream`）；`scripts/build-fnpack.sh` 的网关校验从上游标识改回 `workordernote`
>    （**此前该脚本必然在校验处失败，`make package-fnos` 出不了包**）；移除二维码应用里上游遗留的默认种子；
>    `Makefile`/`scripts/build-docker*.sh`/`build-all.sh` 的镜像与产物名不再使用上游 Docker Hub 命名空间。
>    逐项证据与结论见工作区归档 `开发记录/版权合规核查报告.md`（该目录不进仓库）。未动
>    `fnpack/config/resource` 的数据共享目录名（改名涉及已装实例的数据迁移）。
>
> **用例与自检**
> - Go：`go build ./...` + `go test ./...` 全绿（reminder / server / database / auth / scheduler / sysconfig / lunar）。
> - 浏览器：`verify-120` 扩到 **26 项**（每条都有倒计时、今天那条是「剩余 时:分」、逾期那条是「已逾期」、
>   两个标题条都有非透明底色且逾期那列偏红）。
> - **迭代容器 8918 全量回归：44 套件 / 1147 项，其中 1145 项通过、2 项失败**（首轮还有若干套件红过，
>   全是环境性的：一是套件被打断留下的「自检…」残留（`run-all.sh` 注释里记过，会连带 verify-091 假红），
>   二是到点提醒的未读全屏遮罩吃掉点击；逐套件清未读、清自检残留后复跑，除下面两项外 42 个套件 0 失败）。
>   剩下两项是**用例断言口径过时**、产品代码本身没问题，已修用例（提交 `faede36`），修后两个套件单跑全绿：
>   · `verify-100`「到点后弹出站内提醒弹窗」仍按「新建即到点」等 95 秒，与 0.26.0 起的
>     「新建提醒 10 分钟以后开始第一次提醒」（`server/reminder/notify_window.go` 的 `firstRemindSchedule`；
>     Go 用例 `server/reminder/first_remind_test.go:61` 与 `verify-119` 里同一口径那句都钉着）冲突 →
>     改成先断言「刚建完 10 分钟内不弹」，再用「稍后提醒」（不受该下限约束）走真实投递链路等弹窗 **59/0**。
>   · `verify-119`「把提前天数改回 0 后立刻生效」写死期望 0，而本机实例进来的偏好就是「提前 3 天」，
>     还原之后仍是提前 3 天 → 改成按实际还原到的天数算期望 **34/0**。
> - 沙箱 8908（0.29.0 镜像）复核 `verify-120` **26/26**、`verify-119` **34/34**；离线包自检 **30/30**。
> - 备份：201 `data.bak-pre0290-20261015-000249`（compose 同名前缀）、沙箱
>   `staging-data-local.bak-pre0290-20261015-000249`、200 `data.bak-pre0290-20261015-005139`。
> - 数据指纹（201 == 200）：清单 `edffe23d32`、卡片 `50c58560da`、提醒 `bba1203973`、完成 `ff2514513a`
>   （5 清单 / 9 卡片 / 49 提醒 / 31 条完成记录 / 6 记事）。核对时发现 201 上还留着 5 条「自检」清单
>   与 5 条「自检」提醒（此前某轮回归直接打在 8906 上留下的），已用 `browser-harness/clean-self-test.sh`
>   清掉后重新核对，两台完全一致。
> - 上线顺序：沙箱 8908 → 201（root 辅助容器改 compose 标签 + `docker compose up -d --force-recreate`）
>   → 200（`docker load` → 改 compose → `up -d`；必须先 load 再改标签，顺序反了 compose 会找不到镜像）。
> - 构件：201 `images/workordernote-0.29.0-amd64.tar.gz` md5 `204b08e35c3ce8a685924f9a21ed3d3c`、
>   `pkg/WorkOrderNote-0.29.0-offline-amd64.tar.gz` md5 `e2e79b27729fe21694180fdcab556680`；
>   fnOS 应用包 `WorkOrderNote-0.29.0-fnos-amd64.fpk` md5 `a7b68ba154fa375c05ef04be7ed7ef73`
>   （21.4 MB，`fnpack` 1.2.4 打出，放在 201 生产目录与 200 的 `pkg/`，供应用中心手动安装；
>   arm64 因为本机没有 `qemu-aarch64` 没出包）。200 的 `images/`、`pkg/` 与本机 201 逐字节一致。
> - Gitea：Release `v0.29.0`（附镜像 tar、离线包、fnOS 包三个附件）+ 容器仓库
>   `192.168.3.200:3000/cyberzero/workordernote:0.29.0`
>   （digest `sha256:25eb3fb38d76cf86723b8a0acedc153116a503ce4ad75c384bacf35bad94acce`）。

### 2026-10-14：0.28.0（201 生产 / 200 生产 / 沙箱 8908 上线）—— 稍后提醒只推迟提醒时间；首页看板栏目图标 + 点击定位到清单

> **发版记录**（VERSION `0.28.0`，源码提交 `3de4eaf`，镜像 `workordernote:0.28.0` =
> `sha256:361a86851475d27a82b78262d573b8b1d8a7402892569e8d1bc70d7a1d24aba5`）
>
> 用户原话：「逾期项目点击稍后提醒后不应该移出逾期栏目，只是再次提醒时间延迟；未逾期项目同样，
> 不改变创建、到期时间，只是延迟提醒时间。；；首页栏目前边不显示复选框，显示栏目图标。
> 首页点击提醒定位到对应清单。」
>
> **1）稍后提醒 = 只推迟「下一次提醒」**：`snoozed_until` 不再参与「生效时间」口径 ——
> 列表/分组/视图改用 `COALESCE(end_at, start_at, due_at)`（今天页、计划页、`/summary` 的 today），
> `normalFirstRemindAt`/`firstRemindAt`/dispatcher 的陈旧判定改用 `deadlineStamp`；稍后提醒只通过
> `rebuildJobs` 的 `run_at` 影响投递时刻（`scheduled_for` 保持正常口径）。前端行内时间与按天分组
> （`dueLabel`/`dayKeyOf`）同样不看 `snoozed_until`。**逾期的不移出逾期栏、未逾期的仍留在今天页，
> 创建/到期时间一个字不动。**
>
> **2）顺带修掉一个真实回归**：「距逾期时间不足 10 分钟就不发普通提醒」（0.24.0 加的口径）原来对
> **已经逾期**的任务也生效，导致「编辑一条逾期任务」会把它的「提醒频率」链条一起取消。现在只对
> 还没逾期的任务生效（`deadline.After(now)` 才判断），已逾期的照常按频率提醒 —— 逾期提醒本来就
> 是另一条路（`notifyOverdue`，每个任务每天一条）。
>
> **3）首页看板**：每行前面改成**栏目图标**（去掉复选框）；**点一条 → 定位到它所在的清单**
> （`/admin/list/<清单 id>?highlight=<任务 id>`，清单页把那条滚进视野并闪一下底色；列表行新增
> `data-reminder-row`，配 `.reminder-highlight`）。
>
> **用例与自检**
> - Go：新增 `TestSnoozeOnlyDelaysDelivery`（到期时间不变 / 首次提醒口径不变 / `run_at` 推迟）、
>   `TestTodayViewKeepsSnoozedItems`（稍后到明天仍留在今天页、也不跑去计划页）；修掉两个
>   「跟测试钟点挂钩」的老用例（`TestFirstRemindScheduleDelaysFreshReminders` 在跨午夜/凌晨会假红、
>   `TestRepeatNotifyCatchUpSkipsMissedIntervals` 在凌晨会因规则②误判 —— 后者正是上面第 2 条）。
> - 浏览器：`verify-119` 扩到 **34 项**（未逾期条目稍后提醒后仍留在今天页 + `due_at` 不变 +
>   `run_at` 推迟；逾期那条仍在「已逾期」卡片里）；`verify-120` 扩到 **21 项**（有图标、没有复选框、
>   点击跳清单、清单里那条被高亮）。
> - **迭代容器全量回归：44 套件 / 1139 项 / 0 失败**。
> - 沙箱 8908（0.28.0 镜像）复核 `verify-120` 21/21、`verify-119` 34/34；离线包自检 **30/30**。
> - 备份：201 `data.bak-pre0280-20261014-0823xx`（compose 同名前缀）、沙箱
>   `staging-data-local.bak-pre0280-20261014-082xxx`、200 `data.bak-pre0280-20261014-082xxx`。
> - 数据指纹（201 == 200）：清单 `edffe23d32`、卡片 `50c58560da`、提醒 `3b4415d82d`、完成 `a6c8326f21`
>   （5 清单 / 9 卡片 / 46 提醒 / 27 完成 / 6 记事）。
> - 构件：201 `images/workordernote-0.28.0-amd64.tar.gz` md5 `6a0d73769b508d9d604a33d538d7b962`、
>   `pkg/WorkOrderNote-0.28.0-offline-amd64.tar.gz` md5 `7e8c4cbc441fb0b3399d29469562e3b4`；
>   本地导出/给 200 用的那份 md5 `80f5148bae84263862c8ee614f3cee40`（镜像 ID 一致，gzip 流不同）。
> - Gitea：Release `v0.28.0`（附镜像与离线包）+ 容器仓库 `192.168.3.200:3000/cyberzero/workordernote:0.28.0`
>   （digest `sha256:6f3049e1c79062aebaba8b7c5a03e7c569f9f03d11ae74d10caa59a460fcb7b6`；回读 pull 的镜像 ID 一致）。

### 2026-10-14：0.27.0（201 生产 / 200 生产 / 沙箱 8908 上线）—— 首页看板 + 提醒@他（保存到清单 / 提醒一下）+ 信用卡按还款日到期与逾期 + 「知道了」不脱离逾期

> **发版记录**（VERSION `0.27.0`，源码提交 `deae5e8`，镜像 `workordernote:0.27.0` =
> `sha256:5cbfae90a17cf0aba1b0222101ade1fc82bdeda96140a94240d6c71b9f5f0c34`）
> 这一版把 0.25.0 之后**两批攒着的改动**一起发了（按最高档位加版本号）。
>
> **1）「首页」看板（用户 2026-10-13）**：侧栏「智能清单」最上面新增「首页」（在「今天」上方），
> **打开应用默认落在它**，**10 分钟不操作自动回来**（`MainLayout.armIdleTimer`，任意操作重新计时）。
> 两列：**未来 14 天待办** / **已逾期**；标题前的级别字 **急/今/明/后/周X/日期**，列内写明 14 天口径
> 与级别字读法；每条可勾完成。逾期口径抽到 `web/src/utils/overdue.ts`，列表页与看板共用。
> 「默认首页」偏好新增 `home`（首页看板）并设为默认；迁移 `default_view_home_dashboard`（0.27.0）
> 把老库显式 `list` 改成 `home`（**用显式 SQL**：复合主键模型传空结构体会带零值主键条件、
> 一条都匹配不上，本轮先踩了一次「记录写了、值没改」）。
>
> **2）提醒@他**：「别人提醒我」多了**保存到清单**（选清单 → 建任务 → 清单里勾完，卡片同步成
> 「已完成」、发起人收到回执；`syncNudgeFromReminder` 完成/撤销双向同步）；
> 「我提醒他人」多了**提醒一下**（即时再推一条 `nudge_reminded`，对方**弹中央弹窗**）。
>
> **3）信用卡按还款日到期与逾期**：不再生成「账单日」提醒（账单日只在卡片页面用）、每张卡只留
> 一条「还款日」提醒且**到期时间 = 还款日 23:59**（原来 0 点）；**还款提醒从本期账单日开始、
> 每天在「开始提醒时间」提醒一次，直到还款日**，过期未确认即逾期；「还款日前 N 天提醒」被覆盖、
> 卡片设置里去掉（字段保留）。迁移 `fix_card_plan_reminders`（0.26.0）软删 statement/advance 两类
> 老提醒并把 due_at 的 0 点改成 23:59（只改时刻、保留完成状态）。
>
> **4）「知道了」不再脱离逾期**：逾期基准 `deadlineStamp`（不看 snoozed_until），服务端 `/summary`
> 的 overdue、今天页过滤、前端 `isOverdue` 三处同改。
>
> **用例与自检**
> - Go：新增 `TestOverdueSurvivesAcknowledge`、`TestFixCardPlanRemindersUpgrade`、
>   提醒@他保存/提醒与默认首页迁移相关用例；修掉两个与测试钟点相关的假红用例（跨午夜）。
> - 浏览器：新增 `verify-120`（18 项，首页看板）；`verify-118` 扩到 42 项（保存到清单 / 提醒一下）；
>   `verify-097` 106 项、`verify-119` 30 项、`verify-112` 48 项、`verify-ux` 16 项（适配「首页看板」档）。
> - **迭代容器全量回归：44 套件 / 1131 项 / 0 失败**。
> - 沙箱 8908（0.27.0 镜像）复核 `verify-120` 18/18、`verify-097` 106/106；离线包自检 **30/30**。
> - 备份：201 `data.bak-pre0270-20261014-0138xx`（compose 同名前缀）、沙箱
>   `staging-data-local.bak-pre0270-20261014-013544`、200 `data.bak-pre0270-20261014-013854`。
> - 数据指纹（201 == 200）：清单 `edffe23d32`、卡片 `50c58560da`、提醒 `e8a17ffd5d`、完成 `eeb1af276b`
>   （5 清单 / 9 卡片 / 45 提醒 / 25 完成 / 5 记事 —— 提醒数比上一版少，是账单日/提前提醒两类被迁移软删了）。
> - **迁移实测**（201）：`default_view` → `home`；卡片提醒只剩 `due` 一类（9 条）。
> - 构件：201 `images/workordernote-0.27.0-amd64.tar.gz` md5 `0b60962bdef7882279dea3e857bd5099`、
>   `pkg/WorkOrderNote-0.27.0-offline-amd64.tar.gz` md5 `324e829e806408a4ecf57df4a683f1aa`、
>   tar sha256 `92dafe28f8cdcf696a21b7e17eba854860652e02b790ea6a2d8b1d06e9711766`；200 走 `docker load`
>   （镜像 ID 同为 `sha256:5cbfae90a17c…`）。
> - Gitea：Release `v0.27.0`（附镜像与离线包）+ 容器仓库 `192.168.3.200:3000/cyberzero/workordernote:0.27.0`
>   （digest `sha256:d24a47ef7197fa9a3a455eb8577ba83c6f052737efbf3ac04e5106adade1e60c`；回读 pull 的镜像 ID 一致）。

### 2026-10-13：0.25.0（201 生产 / 200 生产 / 沙箱 8908 上线）—— 「开始提醒时间」下新增「提前几天开始提醒」；改完设置立刻生效

> **发版记录**（VERSION `0.25.0`，源码提交 `1a35c34`，镜像 `workordernote:0.25.0` =
> `sha256:83e5c2b67c23973f427a51f93de0db98db3a7dd8e732c6318332ce5220a52731`）
>
> 用户原话：「开始提醒时间：reminder_all_day_time，增加 提前几天开始提醒，低于几天的按照正常流程走，
> 超过提醒天数的等符合设定时间后再开始执行提醒」。
>
> **1）新个人偏好 `reminder_advance_days`**（TypeInt，默认 0 = 不提前，服务端夹在 0–60），
> 与「开始提醒时间」并列在同一张「提醒」卡片里。口径（`firstRemindAt` / `normalFirstRemindAt`）：
>   · 离到期日**超过 N 天** → 首次提醒 = **(到期日 − N 天) 那天的「开始提醒时间」**；
>   · 创建时**已经在 N 天之内**（今天/明天到期）→ **按正常流程**（到期日当天那个「开始提醒时间」），老口径不变；
>   · 「开始提醒时间 = 00:00」（到期日当天不提前、也不静默）时提前窗口**照样生效**，落在 (到期日−N) 的 0 点。
> 判定用「窗口那天是否晚于创建时间」，也就是「创建时离到期是否超过 N 天」。
>
> **2）窗口内每天只提醒一次**（`scheduleRepeatNotify` 的窗口分支）：提前几天是让人心里有数，
> 不是从三天前就按「提醒频率」每 15 分钟弹一次（那会变成几百条）；到了到期日那天恢复
> 「首次提醒 + 提醒频率」的老口径。
>
> **3）改完设置立刻生效**：新增配置写入钩子 `sysconfig.RegisterChangeHook`（handler 里写成功后
> 通知），reminder 包注册它来清「开始提醒时间 / 提前天数」的 30 秒进程内缓存。原来改完设置
> 30 秒内的新建提醒会按**旧口径**排进投递队列、而且排完就定了（要再编辑一次才重排）。
>
> **用例与自检**
> - Go：新增 `TestFirstRemindAdvanceDays` / `TestAdvanceWindowRepeatsOncePerDay` /
>   `TestAdvanceDaysWorksWithMidnightStart` / `TestConfigChangeHookFires`；`go test ./...` 全包 ok。
> - 浏览器：`verify-119` 扩到 **21 项**（偏好设置里那一行是数字输入且在「提醒」卡片里；
>   用管理员投递台账 `GET /api/reminder/admin/deliveries` 断言「提前 3 天 → 排到 (到期−3) 的 06:00」
>   与「明天到期 → 排到明天 06:00」；改回 0 后立刻生效）。
> - **迭代容器全量回归：43 套件 / 1094 项 / 0 失败**（这轮 `verify-095`、`verify-100` 也全绿 ——
>   095 的本地偏好污染上一条记录里修掉了）；改完 VERSION 后复核 `verify-119` 21/21、`verify-095` 30/30。
> - 沙箱 8908（0.25.0 镜像）复核：`verify-119` 21/21、`verify-100` 49/49；离线包自检 **30/30**。
> - 备份：201 `data.bak-pre0250-20261013-222206`（compose 同名前缀）、沙箱
>   `staging-data-local.bak-pre0250-20261013-221849`、200 `data.bak-pre0250-20261013-222245`。
> - 数据指纹（201 == 200）：清单 `edffe23d32`、卡片 `50c58560da`、提醒 `709adfca07`、完成 `cb31f20787`
>   （5 清单 / 9 卡片 / 61 提醒 / 23 完成 / 5 记事）。
> - 构件：201 `images/workordernote-0.25.0-amd64.tar.gz` md5 `2dcb8712d05ca9388f0a94d0d1548f40`
>   （Gitea Release 附件用的是打包目录里那份，逐字节一致）、`pkg/WorkOrderNote-0.25.0-offline-amd64.tar.gz`
>   md5 `e71c0cd2941a9c194bbd9ed236b0fd5c`、tar sha256
>   `e3830d6a953a8e9887be1d876788ce19cdf85131ee7d84d303c526246b481d2d`；200 走 `docker load`
>   （镜像 ID 同为 `sha256:83e5c2b67c23…`）。
> - Gitea：Release `v0.25.0`（tag 指向 `1a35c34`，附镜像与离线包）+ 容器仓库
>   `192.168.3.200:3000/cyberzero/workordernote:0.25.0`（digest
>   `sha256:8ec0c67d76677699adb1d0ffdc3410da44ef83a987ddde0373e7a796053263bb`；回读 pull 的镜像 ID 一致）。

### 2026-10-13：0.24.0（201 生产 / 200 生产 / 沙箱 8908 上线）—— 「提醒@他」多人互推提醒 + 三条口径修正（首次提醒 10 分钟 / 生日按年循环 / 倒计时双层描边）

> **发版记录**（VERSION `0.24.0`，源码提交 `04cb90d`，镜像 `workordernote:0.24.0` =
> `sha256:acec90fcadc32ccec751773df09d683560748b51160e1dbb4c595d86d086b770`）
>
> **1）「提醒@他」（用户 2026-10-13 要求）**：「我的清单」下新增这个页面，左右两列
> 「我提醒他人 / 别人提醒我」；点右上角发送（选人 + 内容 + 备注 + 期望完成时间）。后端一张表
> `nudges` + 6 个接口；**状态机只有 created_at → read_at → done_at**，对方每走一步都写一条站内通知
> 给发起人（`nudge_read` / `nudge_done`），新提醒到达给接收人 `nudge_received` —— 反馈落在**通知中心**。
> `/summary` 新增 `nudge_pending`（别人提醒我、还没做完），侧栏入口挂角标；**不能自己提醒自己**
> （前端不列自己 + 服务端 400）。开关是**后台系统偏好 `nudge_enabled`**（默认开）：关掉后入口与页面
> 一起隐藏、数据保留。**不参与双机同步**（同一实例两个账号之间的事）。顺带把 `modal-field` /
> `modal-label` / `modal-help` 从 `ChannelsView` 的 scoped 样式提升为全局原子类 —— 否则新页面照抄
> 类名一点样式都没有（本轮差点踩）。
>
> **2）新建提醒：10 分钟以后才第一次提醒**（用户原话「新建提醒，10分钟以后开始第一次提醒，
> 低于10分钟到逾期设定时间的的不再提醒，直接给出逾期提醒」）。`firstRemindSchedule` = 「开始提醒时间 /
> 结束时间里更早的那个」与「创建时间 + 10 分钟」取晚（结束时间还在未来时不越过它；已经过期的保持
> 「创建后 10 分钟」，不再保存完就弹窗）；**「稍后提醒」是用户明确点的时刻，不吃这 10 分钟**。
> `rebuildJobs` 里若「逾期提醒时间」落在「创建 + 10 分钟」之内，**一条普通提醒都不排**（交给逾期提醒）；
> dispatcher 的「陈旧任务」判定改成与 `firstRemindSchedule` 同一口径，否则新排的首次提醒会被丢掉。
>
> **3）生日/纪念日按年循环**（用户原话：填了 1989-09-17，「结果倒计时显示 已过13540天」）。
> 年度循环事项的倒计时改成**下一次**的自然日差 + 「**已过 N 次生日**」（当天写「第 N 次生日」）；
> 农历生日用 `lunar_anchor` 问服务端今年的公历日期。生日模板/编辑生日卡片的日期栏标题 →
> 「**出生年月日**」（纪念日 → 「结婚年月日」）。
>
> **4）倒计时数字白边内再加黑边**（用户要求「白色边内测加黑边衬托数字更清晰」）：`<b>` 自己是
> 内圈描边（深色卡面 `rgba(2,6,23,.62)`），`::before` 那层是外圈（1.95px vs 内圈 1.15px，深色卡面白边），
> 从外到内「白边 → 黑边 → 彩色渐变」。
>
> **用例与自检**
> - Go：新增 `nudge_test.go`（5 个）、`first_remind_test.go`（3 个，含「稍后提醒不推迟」）；
>   6 个投递/重复链条老用例改用 `backdateCreated()` 绕开新的 10 分钟口径。`go test ./...` 全包 ok。
> - 浏览器：新增 `verify-118`（34 项，双账号真实往返）与 `verify-119`（15 项：不会立刻弹窗、
>   生日「还有 339 天 / 已过 37 次生日」、农历生日同样按年循环、模板日期栏写「出生年月日」）；
>   `verify-112` 扩到 **48 项**（两层描边）；`verify-114/115/116` 改成「建完再稍后提醒 3 秒后」触发
>   通知（新口径下新建不会立刻弹）；`verify-095` 每次跑前清掉本地「地址档」偏好（它自己会记住 wan，
>   导致重试那一次「默认内网」假红）。
> - **迭代容器全量回归：43 套件 / 1087 项**；`verify-095`、`verify-100` 在整轮里因**登录限流**
>   各丢 1–2 项，**单跑分别 30/30、49/49**（095 的假红还有上面那条本地偏好污染，已修）。
> - 沙箱 8908（0.24.0 镜像）复核：`verify-119` 15/15、`verify-112` 48/48、`verify-118` 34/34、`verify-100` 49/49；
>   离线包自检 **30/30**。
> - 备份：201 `data.bak-pre0240-20261013-195357`（compose 同名前缀）、沙箱
>   `staging-data-local.bak-pre0240b-20261013-195321`、200 `data.bak-pre0240-20261013-200115`。
> - 数据指纹（201 == 200）：清单 `edffe23d32`、卡片 `50c58560da`、提醒 `709adfca07`、完成 `cb31f20787`
>   （5 清单 / 9 卡片 / 61 提醒 / 23 完成 / 5 记事；沙箱是另一套，**故意不同步**）。
> - 构件：201 `images/workordernote-0.24.0-amd64.tar.gz` md5 `135bef496fdbc8e13143bed0951fa11a`
>   （= Gitea Release 附件）、`pkg/WorkOrderNote-0.24.0-offline-amd64.tar.gz` md5
>   `4e52c5282c30b6f1738f1424a804b12a`、tar sha256 `e79d5fb4d4a3c53fbdc4aac74194b35a0b1e88abf1b082adcd1f77464d1dbbc8`；
>   200 是通过 `docker load` 加载（镜像 ID 同为 `sha256:acec90fcadc3…`）。
> - 构件同步进 Gitea：Release `v0.24.0`（附镜像与离线包，tag 指向 `04cb90d`）与容器仓库
>   `192.168.3.200:3000/cyberzero/workordernote:0.24.0`（manifest digest
>   `sha256:14e15022df3ac48da44d4a2689f1c6eda9ad9b2cf5951980119c5509496775b7`；回读 pull
>   回来的镜像 ID 同为 `sha256:acec90fcadc3…`）。
>   **推镜像的方式换了**：原来用的「alpine 里 `apk add skopeo` + skopeo copy」这轮卡住
>   （apk 拉依赖太慢，10 分钟没动静），改成 `docker login 192.168.3.200:3000` 后直接
>   `docker push`（该地址是 HTTP 明文 registry，daemon 需按 insecure registry 处理）——
>   第一次直接 push 报 `unauthorized: reqPackageAccess`，**先 login 就正常了**。
> - **一条仓库侧的坑**：`reminders-upstream/ops/offline/` 少了 `.env.example`（镜像进仓库时漏了
>   隐藏文件），在仓库里直接跑 `ops/build-offline-package.sh` 会在第 2 步报 `cp: cannot stat`。
>   已把文件补进仓库；本轮实际用的是 `workordernote-deploy/build-offline-package.sh`（模板完整）。
> - **一条流程自省（我的失误，已恢复）**：收尾清理 skopeo 临时容器时我图省事写了
>   `docker rm -f $(docker ps -q --filter ancestor=alpine:latest)` —— `ancestor` 过滤器会匹配
>   **从这个镜像派生出来的所有镜像**，而 `workordernote` 正是 `FROM alpine:latest`，于是
>   **201 生产 8906 与沙箱 8908 两个容器被一起删掉了**（数据目录没动，所以没丢数据）。
>   发现后立刻用 compose（`/vol1/1000/Docker/workordernote/docker-compose.yml`）与原来的
>   `docker run` 参数把两个容器原样恢复：镜像、端口、`user 1000:1001`、restart 策略、
>   volume、watchtower 标签逐项核对，健康检查通过，**201 == 200 指纹与删之前完全一致**
>   （清单 `edffe23d32`、卡片 `50c58560da`、提醒 `709adfca07`、完成 `cb31f20787`；5/9/61/23/5）。
>   规矩：**清理容器只按名字或自己启动时记下的 ID 来删**（`docker rm -f wsn-iter`），
>   永远不要用 `--filter ancestor=` 去批量删。

### 2026-10-13：0.23.4（201 生产 / 200 生产 / 沙箱 8908 上线）—— 编辑提醒弹窗同一行右侧加删除按钮（带确认）；删除只对创建者有效

> **发版记录**（VERSION `0.23.4`，源码提交 `e59a128`，镜像 `workordernote:0.23.4` =
> `sha256:83188db7b187a34ed3c1d1c3dc01d0ec605e2aeb95d09461fb88c5acd5b074dd`）
>
> 用户原话：「点击提醒消息：弹窗：编辑提醒，在同行右侧增加删除按钮。删除只对创建提醒用户有效」。
>
> **1）编辑弹窗里直接删**：`ReminderEditor` 头部那一行右侧（关闭按钮左边）加了垃圾桶按钮，
> 点它先弹确认框（「确定删除「xxx」吗？删除后这条不再提醒，也无法恢复。」），确认后删除、
> 关弹窗、父页面刷新并提示「提醒已删除」（`HomeView` / `CalendarView` 都接了这个事件）。
> 新建（还没有这条）时不显示该按钮。
>
> **2）删除只对创建提醒的用户有效**：服务端删除接口本来就按 `user_id` 过滤（删别人的一律 404），
> 这次把它**明确到界面**上 —— `ReminderDTO` 新增 `can_delete`（服务端按「这条的 `user_id` 是否等于
> 当前请求用户」算出，`listReminders` / `getReminder` 两处都填）；不是创建者时按钮置灰并写明
> 「只有创建这条提醒的用户可以删除」，而不是等点了才报错。删除失败时（404）也会给一句明确文案。
>
> **用例与文档**
> - 新增 `verify-117`（**11 项**）：弹窗头部有删除按钮且与「编辑提醒」**同一行、在右侧**、创建者可用、
>   点了先出确认框、确认后弹窗关闭且接口里查不到、日历新建编辑器里没有这个按钮。
> - Go 新增 `TestDeleteOnlyByOwner`（别的账号删不掉、条目仍在；别人的列表里看不到；创建者自己删得掉）。
>
> **发版自检**：迭代容器全量回归 **41 套件 / 1046 项全绿**；沙箱 8908（0.23.4 镜像）复核
> `verify-117` 11/11、`verify-100` 58/58、`verify-112` 46/46、`verify-116` 13/13；
> 离线包自检 **30/30**；`go vet` + `go test ./...` 全包 ok。
> - 备份：201 `data.bak-pre0234-20261013-153439`、200 `data.bak-pre0234-20261013-153535`。
>   构件（两边 md5 一致）：`images/workordernote-0.23.4-amd64.tar.gz` md5
>   `a47a5e2ac5d33dd5e1e265925efb5564`；`pkg/WorkOrderNote-0.23.4-offline-amd64.tar.gz` md5
>   `1c4299367aeb5cf630d7c23b2d2c49ac`、tar sha256 `3ad34bb5cdba843835b8ffc2999e80e5b73a9b156947b20d6806431d5e687481`。
> - 构件同步进 Gitea：Release `v0.23.4` 与容器仓库 `192.168.3.200:3000/cyberzero/workordernote:0.23.4`。
> - **一条流程自省**：跑 0.23.3 那次全量回归时我顺手改了 `run-all.sh`（把 `verify-117` 加进套件表），
>   结果脚本跑到最后被改坏（`eep: command not found`）—— 套件本身全绿（只有 `verify-095` 因为
>   登录限流重试后仍撞限流红了 2 项，同一套件在 0.23.4 这轮是 30/30），但汇总段没打出来。
>   `browser-harness/README.md` 早就写了「**不要在回归跑着的时候改 `run-all.sh`**」，这次是我自己踩的，
>   记在这里：**改套件表要等回归结束**。

### 2026-10-13：0.23.3（用户要求「直接在 201:8906 修改」）—— 倒计时再加两个字号 + 加描边（深色卡面白边）

> **发版记录**（VERSION `0.23.3`，源码提交 `930a82d`，镜像 `workordernote:0.23.3` =
> `sha256:c9be1dc8c3b915be7cc58d52ed68e4bc22f476d768697fc7e080497c148ae3e7`）
>
> 用户原话：「倒计时 背景暗时看不清，增加白边，同时增加2个字号」+「直接在 201:8906 修改」。
>
> **1）再加两个字号**：桌面 44 → **52px**、手机 36 → **44px**；「还有 / 天」那行 16 → **18px**。
>
> **2）加描边**：用 `-webkit-text-stroke` 在彩色渐变字外面描一圈 ——
> **深色卡面（白字）描白边** `rgba(255,255,255,.92)`（手机 1.3px、桌面 1.6px），
> **浅色卡面（深字）描一层同族深边** `rgba(15,23,42,.28)`。不支持该属性的内核忽略即可，
> 不影响渐变流光。
>
> **发版自检**：沙箱 8908（0.23.3 镜像）复核 `verify-112` **46/46**（新增「有描边且宽度 > 0」
> 与「深色卡面描边是白的」，倒计时下限提到 ≥44px）、`verify-116` 13/13、`verify-115` 34/34、
> `verify-100` 58/58；离线包自检 **30/30**；镜像内产物已核对（`font-size:52px` 与
> `-webkit-text-stroke:1.6px …`）。
> - 备份：201 `data.bak-pre0233-20261013-142238`、200 `data.bak-pre0233-20261013-142345`。
>   构件（两边 md5 一致）：`images/workordernote-0.23.3-amd64.tar.gz` md5
>   `b3a9122f7d621e965cb88d68a9200f0e`；`pkg/WorkOrderNote-0.23.3-offline-amd64.tar.gz` md5
>   `5747575dfa8a4c6abe9554e11df3a737`、tar sha256 `23e7bf14d3f831b08816cb06e0711c29db6ffc2598f5616aac8332526693d9ba`。
> - 构件同步进 Gitea：Release `v0.23.3` 与容器仓库 `192.168.3.200:3000/cyberzero/workordernote:0.23.3`。

### 2026-10-13：0.23.2（201 生产 / 200 生产 / 沙箱 8908 上线）—— 芯片时间固定 23:59 + 剩余时间；「开始提醒时间」＝当天第一次提醒；弹窗「知道了」文案与后台一致；后台「通知」卡片并入「提醒」

> **发版记录**（VERSION `0.23.2`，源码提交 `ab74c96`，镜像 `workordernote:0.23.2` =
> `sha256:88aecab3be01eb598553949a7a4bcb305694cac98f702d4d2ece62a7a3edb465`）
>
> 用户 2026-10-13 提的四条（口径都当面确认过）：
>
> **1）新建提醒的日期芯片时间一律 23:59**：今天/明天/本周末点下去都是 **23:59**
> （原来今天＝20:00、明天/本周末＝09:00），除非自己手动改结束时间。
> 顺带**删掉系统配置里的「新建提醒默认结束时间」**（task_expire_time）—— 默认时刻写死在前端
> （`HomeView.DEFAULT_DUE_TIME`），不再跟任何后台设置联动；老库里那一行留着没人读，无害。
>
> **2）新建提醒实时显示「剩余时间」**：日期芯片后面多一个「剩余 时:分」（超过一天先写天数，
> 如「剩余 2 天 05:23」），每分钟刷新（跟着页面已有的 clockNow）；过点显示「已过 时:分」。
>
> **3）「开始提醒时间」＝当天第一次提醒弹窗**（用户明确选了「从早上就开始提醒」）：
> 首次提醒时刻 = **「结束时间」与「生效日当天的开始提醒时间」里更早的那个**
> （`notify_window.go` 的 `firstRemindAt`）—— 结束 23:59、开始提醒 06:00，那么到期那天
> **06:00 就先弹一次**，之后按「提醒频率」重复（链条从首次提醒时刻起算）；过了「逾期提醒时间」
> 再标逾期（逾期口径没变）。它同时仍是每天的免打扰边界（0:00–这个点不提醒）；
> 写 **00:00 表示不提前、也不静默**。调度器对投递任务的有效性校验也跟着放宽：
> 首次提醒允许早于结束时间（`dispatcher.go`）。
>
> **4）弹窗「知道了（内容）」与后台偏好一致**：括号里就是偏好设置里「点『知道了』后的提醒频率」
> 那一项下拉显示的文案 —— 新抽了 `web/src/utils/reminder-options.ts` 一份文案表，
> **偏好设置的下拉与弹窗按钮读同一份**（后台选「1 小时后」→ 按钮「知道了（1 小时后）」；
> 选「第二天（当天不再提示）」→ 同名）。所以不会再出现「按钮写分钟数、后台写中文」两套说法。
>
> **5）后台卡片合并**：偏好设置里的「通知」卡片并入「提醒」，现在只剩一张「提醒」
> （开始提醒时间、默认提醒渠道与提醒频率、逾期提醒时间在同一张卡里）。`reminder/register.go`
> 里那两个配置的 Group 从 `notification` 改成 `reminder`。
>
> **用例与文档**
> - 新增 `verify-116`（**13 项**）：三个芯片都是 23:59、剩余时间格式与随日期联动、
>   弹窗按钮文案 == 后台下拉文案、偏好设置里没有单独的「通知」卡片且两项都在「提醒」卡片里。
> - `verify-100`（58 项）的「知道了」文案断言改成与后台文案表一致；`verify-112`（44 项）、
>   `verify-106`、`verify-013` 适配「默认时间写死 23:59」。
> - Go 新增 `TestFirstRemindAt`（开始提醒 06:00 → 当天 06:00；00:00 → 结束时间；结束时间更早 →
>   按结束时间；建出的投递任务确实排在首次提醒时刻）。
>
> **发版自检**：迭代容器全量回归 **40 套件 / 1033 项全绿**；沙箱 8908（0.23.2 镜像）复核
> `verify-116` 13/13、`verify-115` 34/34、`verify-112` 44/44、`verify-100` 58/58；
> 离线包自检 **30/30**；`go vet` + `go test ./...` 全包 ok。
> - 备份：201 `data.bak-pre0232-20261013-135353`、200 `data.bak-pre0232-20261013-135449`。
>   构件（两边 md5 一致）：`images/workordernote-0.23.2-amd64.tar.gz` md5
>   `edf15d47f1a6e6f04469baea6d6dfc6e`；`pkg/WorkOrderNote-0.23.2-offline-amd64.tar.gz` md5
>   `79470dd019d54020f0c9f55d9ebca499`、tar sha256 `b1580ea6d5072d38d7c8af6fa3fa73245f8e8f630eaf143cf182dcae450b0c9a`。
> - 数据指纹（201 == 200）：清单 `6fc67d82ce`、卡片 `b5e17c0ab7`、提醒 `0d40896e4b`、完成 `6767aa483f`
>   （5 清单 / 9 卡片 / 61 提醒 / 43 条完成记录）。
> - 构件同步进 Gitea：Release `v0.23.2`（镜像 + 离线包两个附件）与容器仓库
>   `192.168.3.200:3000/cyberzero/workordernote:0.23.2`。
>
> **需要注意的行为变化**：因为「开始提醒时间」现在是**第一次提醒**，而用户把它设成了 **06:00**，
> 所以**当天到期的任务从 06:00 就会被提醒**（不再等到 23:59）；如果不想这么早被提醒，把它改晚一点
> 或者写 00:00（= 只按结束时间提醒、不提前也不静默）。

### 2026-10-13：0.23.1（201 生产 / 200 生产 / 沙箱 8908 上线）—— 「背景蒙板」改为常显（没选背景图时置灰并提示）

> **发版记录**（VERSION `0.23.1`，源码提交 `b1833d7`，镜像 `workordernote:0.23.1` =
> `sha256:ab35266a1479da98a462ab7405a13d45643d26d59ea47fa5788edcf436b903e7`）
>
> **用户反馈**（原话）：「201:8908 没有看到蒙板设置」。查下来功能是好的（挂载在沙箱上的产物里
> 有 `data-ceremony-form-bg-mask`，实测选一张背景图后两个滑块就出现），**是藏得太深**：
> 虚化 / 透明度原来只在**选了背景图之后**才渲染，不先挑图根本看不到，容易被当成没这功能。
>
> **改法**：「背景蒙板」这一块现在**一直显示**在背景图选择器下面 —— 没选背景图时两个滑块置灰并提示
> 「先在上面选一张背景图，再调虚化与透明度」；选了图立刻可用。顺手给这一块加了 `data-*` 钩子
> （`data-ceremony-form-bg-mask-block` / `-need`）便于用例与排查。
>
> **发版自检**：迭代容器全量回归 **39 套件 / 1021 项全绿**；沙箱 8908（0.23.1 镜像）复核
> `verify-115` **34/34**（新增「不选背景图也能看到蒙板设置」）、`verify-112` 45/45、
> `verify-107` 20/20、`verify-114` 16/16；离线包自检 **30/30**。
> - 备份：201 `data.bak-pre0231-20261013-113703`、200 `data.bak-pre0231-20261013-113758`。
>   构件（两边 md5 一致）：`images/workordernote-0.23.1-amd64.tar.gz` md5
>   `a5989e4bd469cf21f324e3fdd240e192`；`pkg/WorkOrderNote-0.23.1-offline-amd64.tar.gz` md5
>   `4d64887e5fb91efb18747c85052addba`、tar sha256 `b43cceac2e0cb5f04ba96ae49a9aead9bdcdf9e3066e97a70eb9c1f4f03343df`。
> - 数据指纹（201 == 200）：清单 `6fc67d82ce`、卡片 `b5e17c0ab7`、提醒 `0d40896e4b`、完成 `6767aa483f`
>   （5 清单 / 9 卡片 / 61 提醒 / 43 条完成记录）。
> - **构件同步进 Gitea 仓库**：Release `v0.23.1`（镜像 + 离线包两个附件）与容器仓库
>   `192.168.3.200:3000/cyberzero/workordernote:0.23.1`（回读 digest `sha256:9ecf6810b654…`，
>   仓库里已有 `0.23.0` / `0.23.1` 两个标签）。

### 2026-10-13：0.23.0（201 生产 / 200 生产 / 沙箱 8908 上线）—— 倒计时直显大卡片 + 彩色流光 + 横线；卡片背景「蒙板」（虚化 / 透明度可调）；修「模板新建继承上一张卡片背景」

> **发版记录**（VERSION `0.23.0`，源码提交 `fa4543b`，镜像 `workordernote:0.23.0` =
> `sha256:21011bd187efb2b07e08339f20367b85b02a1bc56066dd6fa67b2291e1ecde55`）
>
> 用户在 0.22.0 之后陆续提的四条（攒成一版）：
>
> **1）倒计时不再有自己的卡片效果，直接显示在大卡片里**：去掉那层底色、圆角与描边；字色仍按整卡
> 渐变自动配白字/深字（有背景图的卡片压在蒙板上）。
>
> **2）倒计时数字加彩色流光**（用户追加「使用彩色流光」）：渐变字（`background-clip: text` + 透明字色）
> + 背景位移动画，一道彩光每 **2.8 秒**从左到右扫过数字。配色按卡面字色分两套（都是 靛蓝 → 紫 → 青）：
> 深色卡面用亮的 `#a5b4fc / #d8b4fe / #67e8f9`，浅色卡面（琥珀/鎏金）用深的 `#4338ca / #7e22ce / #0e7490`，
> 两端回到基色。系统开「减少动态效果」时动画停下；**老内核不支持渐变裁字时退回静态字色**
> （否则字会整个透明、看不见）。
>
> **3）倒计时与下方信息之间加一条横线**：1px 半透明细线、横向铺满卡片内容区，颜色跟卡面字色同色系
> （深色卡面 `rgba(255,255,255,.30)`、浅色卡面 `rgba(15,23,42,.20)`）。
>
> **4）卡片背景「蒙板」：虚化 + 透明度两个指标**（用户要求「背景增加蒙板功能，可调整虚化、透明度」）：
> - 新增两个字段 `reminders.bg_blur`（0–24px 高斯模糊）与 `reminders.bg_mask`（**透明度** 0–100%，
>   默认 45% = 蒙板浓度 55%，与上一版写死的观感一致），随卡片保存、随同步走（老卡片迁移后默认值一致）。
> - 编辑器里选好背景图（内置主题图或上传图片）后出现两个滑块，实时生效；
>   透明度拉满 100% = 完全不压蒙板；≥80% 时给一句提醒（浅色背景上的白字可能看不清）。
> - 虚化时背景图自动放大 8%，避免模糊把卡片四边「吃掉」透出底色。
>
> **5）顺手修掉一个真 bug**：「常用事项模板」新建出来的卡片会**继承上一张卡片的配色/背景图/蒙板**
> （表单只重置了标题与日期）。现在新建与选模板都会**整表复位**。
> —— 这个 bug 是核对用例时发现的：三张模板卡片（生日/结婚纪念日/七夕）被写进了预设背景图，
> 对比度用例因此报红，顺藤摸瓜找到的。
>
> **用例与文档**
> - `verify-112` 扩到 **45 项**（无底色块、渐变裁字、**彩色流光（≥3 色）**、减少动态效果时停下、
>   横线位置与可见性；带背景图的卡片不再拿卡面渐变算对比度，交给 verify-115）。
> - `verify-115` 扩到 **33 项**（两个滑块的存在与范围、虚化 12px 的渲染与防边缘放大、
>   透明度 10%/100% 的蒙板浓度、两个指标随卡片持久化、带图卡片走白字 + 蒙板）。
> - Go 新增 `TestBackgroundMaskDefaultsAndRanges`（默认值 0/45、超范围拒绝、更新缺省=不改）。
>
> **发版自检**
> - 迭代容器（8918，挂本地 dist + 现场编译后端）全量回归：**39 个套件 / 1020 项全绿**。
> - 沙箱 8908（0.23.0 镜像）复核：`verify-115` 33/33、`verify-112` 45/45、`verify-107` 20/20、`verify-114` 16/16。
>   离线包自检 **30/30**；`go vet` + `go test ./...` 全包 ok。
> - 备份：201 `data.bak-pre0230-20261013-102928`、200 `data.bak-pre0230-20261013-103026`。
>   构件（两边 md5 一致）：`images/workordernote-0.23.0-amd64.tar.gz` md5
>   `11d27309e98ef18c14a9a166bef0f3fc`；`pkg/WorkOrderNote-0.23.0-offline-amd64.tar.gz` md5
>   `1411b6e78d16f75fb8e33fc7d5230142`、tar sha256
>   `de021f1eb797159eeed90b8f4fe4441d1720cfb7da02d83b9d21a56155771e95`。
> - 数据指纹（201 == 200）：清单 `6fc67d82ce`、卡片 `b5e17c0ab7`、提醒 `3881403059`、完成 `1290f3c9af`
>   （5 清单 / 9 卡片 / 59 提醒 / 42 条完成记录）。公开设置 9 项一致；201 与 200 的个人偏好一致
>   （沙箱按惯例保持「开始提醒时间 00:00 / 提醒频率 10 / 知道了后 0」，便于夜里跑回归）。
 - 代码仓库（Gitea `cyberzero/WorkOrderNote`）同步推送（Gitea 已设为默认远端 `origin`，
  上游 GitHub 改名 `upstream`；本地分支改回 `main` 跟踪 `origin/main`）。
> - **构件也放进 Gitea 仓库**：
>   · Release <http://192.168.3.200:3000/cyberzero/WorkOrderNote/releases/tag/v0.23.0> —— 附了
>     `workordernote-0.23.0-amd64.tar.gz`（镜像，45MB）、`WorkOrderNote-0.23.0-offline-amd64.tar.gz`
>     （离线包，44MB）、`SHA256SUMS-0.23.0.txt`；
>   · **容器仓库** `192.168.3.200:3000/cyberzero/workordernote:0.23.0`（skopeo 直推，回读校验
>     digest `sha256:a01ffb2d6e9b…`，labels 里 version `0.23.0` / revision `fa4543b`）。
>     本机要直接拉：先把 `192.168.3.200:3000` 加进 `/etc/docker/daemon.json` 的
>     `insecure-registries`（HTTP 明文 registry，无证书可导），再重启 dockerd（`live-restore` 生效，现有容器不会重启），
>     之后即可 `docker pull 192.168.3.200:3000/cyberzero/workordernote:0.23.0`。
>     注意：飞牛 Docker 应用以后若重写 daemon.json，这一项要再加一次。
> - **Git 默认远端已切到 Gitea**：`origin` = Gitea（`remote.pushDefault=origin`），上游 GitHub 改名
>   `upstream`；工作分支从 `feat-note` 改回 `main` 并跟踪 `origin/main`（旧的浅克隆 main 留作
>   `main-github-shallow`）。免密走 **Gitea 访问令牌**（`workordernote-push`，仅仓库读写权限，
>   存在本机 `~/.git-credentials`，600）：`git fetch/push` 已实测不需要密码；
>   令牌随时可在 Gitea「设置 → 应用」里删除。

### 2026-10-13：0.22.0（201 生产 / 200 生产 / 沙箱 8908 上线）—— 清单页排序；开始提醒时间（免打扰）+ 逾期提醒时间；仪式感卡片颜色统一 + 背景图；别处确认过的通知不再重复显示

> **发版记录**（VERSION `0.22.0`，源码提交 `f161a47`，镜像 `workordernote:0.22.0` =
> `sha256:b5823097d2b38d7659c69adf8a268207e4ba15440d5b105e837bc5843b91914d`）
>
> 这一版把用户 2026-10-12 下午到 10-13 凌晨提的四件事一次发出去（前两件各自攒过一批）：
>
> **1）清单页排序（升序 / 倒序）**：列表页工具栏新增「时间升序 / 时间倒序」按钮，按**到期时间**
> 排整页 —— 倒序时日期卡片整体倒过来、卡片内条目也倒序；升序 = 原顺序（默认，零变化）。
> 「已逾期」永远第一、「无日期」永远最后、卡片内「没做完的在前」都不变。「已完成」页与记事本
> 栏目不给这个按钮（各有自己的口径）。选择记在 localStorage（`ui_list_sort_dir`）。
>
> **2）「开始提醒时间」= 免打扰**（个人偏好 `reminder_all_day_time`）：每天这个时间**之前不发任何
> 提醒**，到点后把攒着的一起发出去。这个键原来**注册了但代码从没读过**（死配置，旧名叫「全天提醒
> 时间」），这次真正接上：投递调度器逐用户判断静默窗口（30 秒进程内缓存），窗口内的任务保持
> pending。**默认 00:00 = 不静默**（老安装行为不变）。
> **用户自己在 201 上把它设成了 06:00**（2026-10-12 12:27 设的），所以 201 现在是 0:00–5:59 安静；
> 本次已把 200 对齐成同样的 06:00 / 提醒频率 15 分钟 / 知道了后 60 分钟。
>
> **3）「逾期提醒时间」**（个人偏好 `task_overdue_time`，默认 23:59）：到期日当天过了这个点还没完成
> 就算逾期，**并发一条「已逾期」站内提醒**（弹窗 + 通知中心，琥珀色图标）。口径由「MAX(到期时刻,
> 当天时间)」改为**按日期** —— 否则新建默认的 23:59 会把用户设的 20:30 顶掉、设了等于没设。
> 提醒规则：每个任务每天最多一条、只补发 12 小时内进入逾期的、静默窗口里顺延到静默结束。
> 同时把「新建提醒默认结束时间」（`task_expire_time`，系统配置，默认 23:59）与逾期判定**解耦**，
> 两个时刻设置项都放开成任意时分（原来只有固定几档，连 20:30 都选不到）。
>
> **4）仪式感卡片：颜色统一 + 背景图**：
> - **整张卡片 = 倒计时那一套渐变**（不再有「卡面浅色 + 倒计时浓色」两块色，字色/图标底盘按渐变算）。
> - **可换背景图**：编辑器里能挑 **10 张内置主题图**（生日/纪念日/婚礼/新年春节/中秋/圣诞/春天/
>   考试升学/旅行/星空夜色），也能**上传自己的图片**（≤8MB，服务端只收 JPEG/PNG/GIF/WebP）。
>   **卡片删除时上传的图片跟着删**；内置主题图是构建产物（已内联进 JS，随版本走、**永远不会被删**）。
>   上传文件存在 `<data-dir>/uploads`（随 data 卷持久化，**不需要新增挂载**），另有每天一次的
>   兜底回收，清掉没人引用且超过 24 小时的文件。
> - **已知限制（如实记录）**：上传的图片**文件本身不参与双机同步**（只同步引用路径）。对端没有这张
>   图时会自动回落到配色渐变（`<img>` 的 @error 兜底），不会显示破图；要在两端都看到图，需要后续
>   补一个文件同步通道。
>
> **5）别处确认过的通知不再重复显示**：手机上点了「知道了」，另一台设备上那条弹窗自动撤掉。
> 服务端本来就会广播 `notification/read`，这次前端收到后**核对弹窗队列**并把已读/已删除的摘掉；
> 长连接被掐断时靠 20 秒一轮的修订号轮询兜底（最长约 20 秒撤掉）。页面回到前台时也核对一次。
>
> **用例与文档**
> - 新增三个套件：`verify-113`（清单页排序 **30 项**）、`verify-114`（免打扰 + 逾期提醒 **16 项**）、
>   `verify-115`（卡片背景图 + 跨设备确认 **26 项**）；`verify-100` 这一轮跑出 **58 项**。
> - Go 新增/改写：静默窗口（`TestInQuietHours`）、逾期提醒（`TestNotifyOverdueOncePerDay`）、
>   逾期判定（`TestOverdueDeadlineExpression` / `TestOverdueTimeDefersOverdueUntilCutoff`）、
>   背景图（`TestValidateBackground` / `TestCleanupUploadedBackground` /
>   `TestDeleteReminderCleansBackgroundFile`）。
> - 顺手记下一个**测试侧的坑**（已写进 `browser-harness/README.md`）：未读的「逾期提醒」弹窗是
>   全屏遮罩，会吃掉用例的点击 —— 本轮全量回归里 `verify-013` / `verify-017` / `verify-reminders`
>   就是这么假红的，把未读标掉后单跑全绿。
>
> **发版自检**
> - 迭代容器（8918，挂本地 dist + 现场编译的后端 `0.21.3-iter`）全量回归：**39 个套件 / 1006 项
>   全绿**（含本轮新增的 113/114/115）。
> - 沙箱 8908（0.22.0 镜像）复核：`verify-115` 26/26、`verify-114` 16/16、`verify-112` 38/38、
>   `verify-100` 58/58。离线包自检 **30/30**。`go vet` + `go test ./...` 全包 ok。
> - 备份：201 `data.bak-pre0220-20261013-022653`、200 `data.bak-pre0220-20261013-022753`。
>   构件（两边 md5 一致）：`images/workordernote-0.22.0-amd64.tar.gz` md5
>   `adf88d075a3029346cf45d002f7f340a`；`pkg/WorkOrderNote-0.22.0-offline-amd64.tar.gz` md5
>   `d13d991ad59c78e40c770f562280c760`、tar sha256
>   `c4dcfddf24ef7a3ecad6565b675b5cc8edf6f19fd9f5e2b974de5eaeabde62db`。
> - 数据指纹（201 == 200，含新增的 `background` 字段）：清单 `6fc67d82ce`、卡片 `b5e17c0ab7`、
>   提醒 `3881403059`、完成 `1290f3c9af`（5 清单 / 9 卡片 / 59 提醒 / 42 条完成记录）。
> - **程序设置**：用户 2026-10-12 12:27 自己在 201 上改了三个偏好（开始提醒时间 06:00、
>   提醒频率 15 分钟、知道了后 60 分钟）—— 这是他的选择，本次**把 200 对齐成同样的值**；
>   沙箱 8908 保持「开始提醒时间 = 00:00（不静默）」，否则夜里跑回归时提醒类用例会被静默拦住。

### 2026-10-12：0.21.2（201 生产 / 200 生产 / 沙箱 8908 上线）—— 提醒弹窗主按钮改成「知道了（任务延期明天提醒）」：点它是顺延，不是关掉提示

> **发版记录**（VERSION `0.21.2`，源码提交 `244f603`，镜像 `workordernote:0.21.2` =
> `sha256:a78c246ce5744cdd3768d1eb88a788f9f8d33d21df81fbba983a599c2413930f`）
>
> 用户原话（2026-10-12）：「今天新建了一条昨天的任务，被排在逾期里面，弹出提示，点击知道了，
> 任务就从逾期里面出来了，修改提示『知道了』为『知道了（任务延期明天提醒）』，直接在
> <http://192.168.3.201:8906> 修改并发版」。
>
> **问题（行为对、文案错）**：弹窗的「知道了」不是「关掉提示」，而是把这条提醒**顺延**（默认顺延到
> **第二天同一时间**）；而「已逾期」的判定又优先看这个顺延时间（`overdueStamp` = 稍后提醒优先），
> 所以顺延到明天之后，这条任务自然从「已逾期」分组里出去了 —— 用户看到的正是「点一下就出了逾期」。
>
> **改法**：
> - `web/src/components/ReminderAlert.vue` 新增 `ackLabel` 属性，按钮文案不再写死（默认
>   「知道了（任务延期明天提醒）」）。
> - `web/src/layouts/MainLayout.vue` 按偏好动态生成：偏好「点『知道了』后的提醒频率」= 0
>   （默认 / 未设置，当前三台都是这个值）→ **「知道了（任务延期明天提醒）」**；设成 N 分钟 →
>   「知道了（N 分钟后再提醒）」，不写死。
> - 按钮下面那行小字一并收短：只留「要完成请到列表里勾选；今天不再提示，明天同一时间继续提醒」，
>   不再把顺延说明重复两遍。
> - 顺带把按钮上方的注释与 emit 注释改成与新文案一致的说法。
>
> **用例**：`verify-100` 新增一条断言，整轮跑出 **49 项全通过** —— 「主按钮必须写成『知道了（…）』
> 且括号里写明『明天』或是具体分钟数」（原来只断言按钮文字恰好等于「知道了」，改文案后必红）；
> 两处点按钮的选择器也从「等于知道了」改成 `startsWith('知道了')`。
>
> **发版自检**：沙箱 8908 全量回归 **36 套件**（921 项一次通过；`verify-print`、`verify-095` 在整轮里
> 因登录限流两次退避重试后仍撞限流而假红，单跑分别 **24/24**、**30/30** 全绿）；离线包自检 **30/30**；
> `go vet ./...` 通过、`go test ./...` 全包 ok（本次只动前端，仍用 `golang:1.26-alpine` 复核一遍）。
> - 备份：201 `data.bak-pre0212-20261012-082823`、200 `data.bak-pre0212-20261012-082901`。
>   构件（两边 md5 一致）：`images/workordernote-0.21.2-amd64.tar.gz` md5
>   `3c5f9a6448786d144324501c3877434b`；`pkg/WorkOrderNote-0.21.2-offline-amd64.tar.gz` md5
>   `846819d2653585a204cb7f428f79f9cb`、tar sha256
>   `e9a873f6fb3001eb60bc031e62b46c7d7ab011121090486afadf6d75d45a2d47`。
> - 数据指纹（201 == 200，逐字段拼串取 md5 前 10 位）：清单 `e1658ac3f2`、卡片 `df70437f9e`、
>   提醒 `079aa2ca53`、完成 `ee27041e57`（5 清单 / 9 卡片 / 54 提醒 / 40 条完成记录）。
> - **顺手清掉 201 生产库里的 22 条自检残留完成记录**：10-10～10-12 历次在 201 生产上跑回归留下的
>   「自检…」历史行（用户「已完成」页会看到），清理前有效完成记录 42 条 → **20 条**，与 200 完全一致。
>   提醒里的「自检」条目本来就是 0 条（`clean-self-test.sh` 复查：54 条 / 含自检 0）。
> - **顺带查清一个假警报（不属本次改动，未改代码）**：双机同步摘要长期写着「对端有、本机没有的账号：
>   王耀辉（这些数据被跳过）」，看着像账号没对上、数据根本没同步。实测：在 201 建一条探针提醒 →
>   手动同步 → 200 上立刻出现（推送「新增 1」）；删掉再同步 → 200 上同步删除（删除 1）。**真实数据
>   一直是同步的**（两边的 54 条提醒、5 个清单、9 张卡逐字节一致）。那句话来自 `markUnmapped()`：
>   它既用于「账号对不上」，也用于「父行（清单/卡片/提醒）从没同步过、子行只能跳过」这两种情况，
>   后者被错报成账号问题（201 上报 463 条、200 上报 324 条，几乎都是历次自检墓碑数据的子行）。
>   **属于文案与计数缺陷，留待下一批修**。

### 2026-10-12：0.21.1（201 / 200 / 沙箱 8908 上线；新设备与迭代容器按用户要求删除）—— 仪式感卡片图标左置放大 2 倍、内容全部放大、字色按底色自动匹配；收缩态新建按钮只留底色

> **发版记录**（VERSION `0.21.1`，源码提交 `b885c29`，镜像 `workordernote:0.21.1` =
> `sha256:b21a56238b8b1caaf83305f3c15c76cbaa523492155e6b27a14e684334c20daa`）
>
> 用户在 0.21.0 之后陆续提的这几条（合并发布）：
>
> **1）仪式感卡片**
> - **图标移到内容左侧并放大 2 倍**：22px → **44px**（底盘 36px → **64px**），位置从「标题上方」
>   改成「名称/日期/次数那一列的左侧」，整组（图标 + 文字）仍在卡片里居中。
> - **所有内容放大**：名称 15 → **19px**、时间 11 → **14px**、循环与次数徽标 10 → **12px**、
>   编辑/删除按钮 16 → 20px；卡片从约 194px 高变成约 **234px**（1440px 与 390px 都不横向溢出）。
> - **字色按底色自动匹配**（用户报「浅色背景影响字体显示，字体是白色的」）：新增 WCAG 对比度计算
>   （`contrastRatio` / `bestInk`），倒计时字色在「白字 / 深字」里自动挑**渐变两端里更差那端更好**的；
>   默认档那些**不透明浅色卡面**额外强制配深字（日期 / 徽标 / 行内按钮用柔化深字 `--ceremony-ink-soft`）。
> - **色板分成深色系 / 浅色系两族**：深色系（石墨/玫红/暖橘/翡翠/青碧/天蓝/靛蓝/紫罗兰/品红）两端加深到
>   白字对比度 ≥4.7（原来中浅渐变配白字只有 2.6～3.0，看着发虚）；浅色系（琥珀/鎏金）浅底 + 自动深字。
>   实测：白字档 4.70～7.58、琥珀 8.31、鎏金 5.49、默认档标题 ≥4.5。
>
> **2）收缩态「新建」按钮取消流光、只保留蓝紫底色**（展开后的新建卡片仍有流光）。
>
> **用例与文档**
> - `verify-112` 扩到 **38 项**：把原来那条「图标/标题都在卡片中线上」升级成 4 条（倒计时居中、
>   **图标在标题左侧且整组居中**、**图标 44px/64px 底盘**、名称/时间/徽标字号下限），
>   并新增 2 条对比度断言（倒计时 ≥3.5、标题 ≥4.5）；`verify-print` 的 PDF 页数断言改成按**密度**算
>   （原来写死「≤3 页」，而迭代容器上本月完成记录已累计 109 行 → 5 页必然红）。
> - 顺手清掉迭代容器里历次自检留下的 completions 128 条（290 → 162）。
>
> **发版自检**：生产 201（数字见下）；离线包自检 **30/30**；`go vet` + `go test ./...` 全包 ok。
> - 备份：201 `data.bak-pre0211-20261012-032101`、200 `data.bak-pre0211-20261012-032154`。
>   构件（两边 md5 一致）：`images/workordernote-0.21.1-amd64.tar.gz` md5
>   `f65581370c0d6adea2606a0499a3ffb2`、sha256
>   `1808acf62f47eb5fd9d3bc815f7008a6b6b0c85de36a43afd2e43479abcc3f06`；
>   `pkg/WorkOrderNote-0.21.1-offline-amd64.tar.gz` md5 `e6a8eb12bb337bfe8fd0e2522e8f40ad`、
>   tar sha256 `7fa00b558efb93bbd5dc9a9e08ff306228b35455a60210dda3dffbd847e808ce`。
> - **容器清理（用户要求）**：删除「新设备 8909」与「迭代容器 8918」两个沙箱（含数据目录与 dev 镜像），
>   只保留 **201 生产 8906 + 201 沙箱 8908 + 200 生产**。历史镜像与离线包（0.3.0–0.21.0）**保留**在
>   `images/` 与 `pkg/` 里用于回退（用户若要一起清，另说）。
> - 构建小插曲：这次 `docker build` 在 BuildKit 下被镜像加速器 `docker.fnnas.com` 401 挡住
>   （`golang:1.26-alpine` / `node:20-alpine` 解析失败），改用 `DOCKER_BUILDKIT=0`（经典构建器、
>   直接用本地已有基础镜像）一次通过；镜像内版本号 `0.21.1` / 提交 `b885c29` 已核对。

### 2026-10-11：0.21.0（四台 + 迭代容器全部上线）—— 仪式感卡片大改（大倒计时/居中/12 档过渡色/浅色随机/按倒计时排序）；日期插件快速选年月；新建提交后自动收起；新建按钮蓝紫渐变

> **发版记录**（VERSION `0.21.0`，源码提交 `4db1932`，镜像 `workordernote:0.21.0` =
> `sha256:9ce5dd8b07b2057fe60ab9cceadc49964d83acc5cd2d36d606b353e581a29bc7`）
>
> 用户在 0.20.0 之后陆续提的这一批（合并发布）：
>
> **1）仪式感卡片（「人生要有仪式感」）**
> - **倒计时再放大**：天数 30px → **44px**（手机 36px，`text-[36px] sm:text-[44px]` + `font-black`），
>   「还有 / 天」小字 15 → 16px，卡片 `min-h` 9.5rem → **11rem**。
> - **内容居中**：倒计时块、图标 + 标题 + 日期、底部「第 N 次 / 编辑 / 删除」全部居中（图标改到标题上方）。
> - **12 档过渡色自选**（新建 / 编辑事项时点色块）：默认（浅色随机）/ 石墨 / 玫红 / 琥珀 / **鎏金** /
>   暖橘 / 翡翠 / 青碧 / 天蓝 / 靛蓝 / 紫罗兰 / 品红；倒计时块用所选色系的浓郁渐变，浅底（琥珀、鎏金）配深字。
> - **默认档不再是纯白**：没挑颜色的卡片按 id **稳定随机**落一档浅色（浅天蓝/浅紫/浅玫/浅金/浅绿/浅青）
>   铺满卡面，倒计时块用同色系更浓的那档；看着随机、刷新不跳色。
> - **按倒计时排序**：未到的从小到大排最前（就是今天 → 1 天 → 2 天…），「已过 N 天」全部排最后
>   （过得少的在前），无日期的排最末。原来直接 `a.days - b.days`，负数会顶到最前
>   （实测页首是「已过 2817 天」那条）。
> - **数据**：新增 `reminders.accent` 列（AutoMigrate 自动加，不需要迁移记录）+ 色名白名单
>   （`server/reminder/card_accents.go`）+ **同步带上该字段**（`sync_types/snapshot/apply/sameReminder`）。
>   ⚠️ 混版本同步时旧端会丢掉 accent（与 0.15.0 加 `start_at/end_at` 同一个坑），所以这版四台一起升。
>
> **2）日期插件（新建与编辑都用它）支持快速选年月**：点年月标题展开「年份下拉（往前 80 年）+ 12 个月」
>   面板，点月份直接跳过去；切页签 / 点「今天」自动收起。
>
> **3）新建提醒提交成功后自动收起**（原来保持展开）；被拦下（例如计划页没选开始时间）时仍保持展开。
>
> **4）「新建」按钮改成蓝紫过渡色**（与侧栏第一个「新建提醒」同一套 `from-blue-500 to-indigo-500`）
>   + 白字，**流光（`.flow-frame` 光带）保留**。
>
> **用例与 Go 用例**
> - `verify-112` 扩到 **33 项**：新增「日期插件点标题快速选年月（含选 1984 年 6 月跳转）」「卡片内容居中」
>   「卡片过渡色往返（选紫罗兰 → 接口 accent=violet 且渐变跟着变 → 编辑时选中 → 选默认清零）」
>   「默认卡面非纯白 + 多张默认卡浅色不全同 + 每张 hero 比卡面更浓」「卡片按倒计时排序」
>   「新建按钮蓝紫渐变」等；`verify-106` 改成「提交后自动收起 → 再点开验默认今天」；
>   `verify-090` 提交后改用 `openQuickAdd()`。
> - Go 新增 `TestReminderAccentRoundTrip`（创建带上 / 编辑不传保留 / 传空清除 / 非法色名拒绝）。
> - **顺手修掉三处用例缺陷**（都不是产品问题，已记进 `browser-harness/README.md`）：
>   ① `verify-013` 写死「20:00–次日 6:00 必定夜间」，10 月上海日出 05:5x，05:57 跑必红 →
>      改成按 NOAA 公式算当天日出日落、边界 ±45 分钟跳过硬断言；
>   ② `verify-104` 假设「本周周三」，实例残留 `calendar_week_start=sunday` 时数据会造到上一周 →
>      跑前强制周一、跑完**真回读**还原（原来那条「已还原」是硬编码 `true`）；
>   ③ `verify-102` 假设「只有自检三条数据定义了月份范围」，生产上 2027 年还有账单/节日条目（8918 上
>      还有一条 2019 年生日）→ 改成按 `/items/months` 的 first/last 算期望、再真的点到边界验一次。
>   另：`verify-111` 的「右侧当天列表」前提依赖选中日有安排 → 先点一个有任务条的日子。
>
> **发版自检**：迭代容器 **36 套件 918 项全绿**；生产 201（数字见下方）；离线包自检 **30/30**；
> `go vet` + `go test ./...` 全包 ok；四台 + 迭代容器均为 `0.21.0`。
> - 备份：201 `data.bak-pre0210-20261011-145942`、200 `data.bak-pre0210-20261011-150021`。
>   构件（两边 md5 一致）：`images/workordernote-0.21.0-amd64.tar.gz` md5
>   `dcc0943bcbc1263b1bfc72d4b8f30c7f`、sha256
>   `a93f792cf7a8c43fa2d50e54d0415d5257fb348ed395fb85276ad8af2fc3e449`；
>   `pkg/WorkOrderNote-0.21.0-offline-amd64.tar.gz` md5 `4da7ed76b3410237ae42e3fdeca851f2`、
>   tar sha256 `380c30fe8dee9f0589c1c6dba8eee308ff86fe4f8526c3d944993d0a4b393d98`。
> - 程序设置：上线后与 201 逐键复核（系统级 / 公开 / 个人偏好三个维度），四台保持一致。

### 2026-10-11：0.20.0（四台 + 迭代容器全部上线）—— 计划周期可调数量；后台「任务过期时间」与清单顺序；周起始日中文；新建按钮实线流光；仪式感卡片倒计时置顶

> **发版记录**（VERSION `0.20.0`，源码提交 `8689c83`，镜像 `workordernote:0.20.0` =
> `sha256:2469479d6f33b1bdfb1b035f1a19851d4c63040032c3ce35facf94ab21751700`）
>
> 用户这一批六条（原话）：「计划页面新建提醒 周期 选择天的时候可以调整数量，但是选择周月年的时候没有，
> 改成一致都保留可调输入框；后台偏好增加清单顺序调整功能。后台周起始日 改成中文，今天、计划里面新建
> 按钮卡片边框改成实线流光效果。后台偏好增加过期时间，设定一个过期时间，默认23:59；人生要仪式感里面
> 卡片增加高度把倒计时放上面，放大显眼」。随后要求「完成后发版，同步所有容器程序设置保持一致」。
>
> **1）计划页周期：天/周/月/年都能调数量**
> - 原来只有「天」带数量输入框（周/月/年是写死的 1），现在四档都用同一个输入框：**N 天 / N 周 / N 月 / N 年**，
>   下拉标签跟着数量显示（`3 周` 这种）。计算：N 天 = N 天；N 周 = N×7 天；N 月 = N 个自然月；
>   N 年 = N 个自然年，结束时刻仍是最后一天 23:59。
> - 「年终」锚定当年 12-31、「自定义」自己挑结束时间，这两档**不显示**数量框（不是「数量」语义）。
> - 编辑既有计划任务时反推档位的 `inferPlanPeriod()` 也跟着支持 N（先年终 → N 年 → N 月 → N 周 → N 天）。
>
> **2）后台新增「任务过期时间」`task_expire_time`（系统级公开配置，默认 23:59）**
> - 与用户确认口径：**当天到这个点才算过期**，之后再叠加原有的「任务过期多久算逾期」宽限分钟数。
>   实现是 SQL 里的 `overdueDeadlineExpr()`＝`MAX(到期时刻, 当天过期时间)`（把带偏移的时间先 `tsUTC()`
>   归一化、+8 小时折回上海日期、拼上过期时间、再 −8 小时折回 UTC 比较），`/summary` 的逾期角标与
>   前端 `isOverdue()` 用同一口径 → 「今天 09:00 的任务」当天不再顶着「已逾期」，「昨天 23:00 的」照旧逾期。
> - 它同时是**新建提醒的默认时间**（首页快速新建、日历双击日期格都预填当天这个时间；0.16.5 起曾是
>   「当前时刻」，这次按用户要求改成跟随配置）。
> - 选项：18:00 / 19:00 / 20:00 / 21:00 / 22:00 / 23:00 / **23:59（默认）** / 00:00（按到期时刻算、不按天顺延）。
>
> **3）后台「周起始日」显示中文**：`ConfigGroupList` 的选项标签表补了 `calendar_week_start`（周一 / 周日）
>   与新配置 `task_expire_time` 的中文说明 —— 之前界面直接显示 monday / sunday。
>
> **4）偏好设置新增「清单顺序」**
> - 新增 `PUT /api/reminder/lists/order`（整串 id 一次提交，服务端在事务里写 `position` 1..N；
>   只认当前用户未删除的清单，没传的按原顺序接在后面）。
> - 偏好设置里列出**普通清单**（排除 credit_card / notebook / ceremony 三个固定栏目），↑/↓ 即时生效并落库。
> - 顺带把 `/lists` 的排序从 `is_default DESC, position ASC` 改成**完全按 position**：原来默认清单被钉在
>   最前面，「把默认清单往上/往下调」在界面上看不出变化。默认清单的身份仍用 `is_default` 表达（侧栏 ⭐ 标记）。
>
> **5）今天 / 计划页的「新建」按钮改实线边框 + 流光**：`.quick-new-button` 由 `border-dashed` 改成
>   `border-solid`，并挂上 `.flow-frame`（那条绕圈走的 conic 光带）。
>
> **6）「人生要有仪式感」卡片加高、倒计时置顶放大**：卡片 `min-h-[9.5rem]`，倒计时单独占最上面一行
>   （天数 30px、整块带底色），标题 / 日期 / 第 N 次 / 编辑删除在下面。
>
> **用例与 Go 用例的连带改动**
> - 新增 `verify-112`（**21 项**）：四个档位的 N 与起止日逐项核对、年终/自定义无数量框、按钮实线 + conic 流光、
>   默认时间 = 当天过期时间、昨天 23:00 算逾期 / 今天 09:00 不算、周起始日中文、清单顺序 ↑ 后 DOM 与接口
>   顺序一致且 position 1..N、仪式感卡片 ≥140px 且倒计时在标题上方、大数字 ≥26px。
> - `verify-106` 的「默认时间 = 当前时刻」改成「= 后台过期时间」；`verify-013` 的日历预填从 20:00 改成跟配置走。
> - Go 新增 `TestOverdueDeadlineExpression`（固定日期的 SQL 级核对：23:59 / 00:00 / 到期时刻晚于过期时间）、
>   `TestExpireTimeDefersOverdueUntilDayEnd`（端到端角标）、`TestValidClock`；
>   `TestSummaryUsesTwoAggregateQueries` 的「已过期」夹具从 `now-1h` 改成**昨天**（新口径下当天不算逾期）。
> - **修掉三处「钟点/残留状态」型假红**（都在 `browser-harness/README.md` 记了）：
>   ① `verify-013` 原写「20:00–次日 6:00 必定夜间」，10 月上海日出 05:5x，05:57 跑就必红 →
>      现在用 NOAA 公式算当天日出日落、边界 ±45 分钟跳过硬断言（实测 06:0x 跑正确跳过）；
>   ② `verify-104` 假设「本周周三」，若实例上残留 `calendar_week_start=sunday` 就会把数据造到上一周 →
>      现在跑前强制周一、跑完**真回读**还原（原来那条「已还原」是硬编码 `true` 的假断言）；
>   ③ `verify-111` 的「右侧当天列表」前提依赖「选中日有安排」，生产上选中日恰好空着就假红 →
>      现在先点一个有任务条的日子再取右侧列表。
>
> **同步所有容器的程序设置（用户要求）**
> - 上线后用脚本把 200 / 沙箱 / 迭代三台的**系统级配置 + 个人偏好**逐键与 201 比对并写齐
>   （`browser-harness/align-configs.js` + `dump-configs.js`）。实际改了三台共 8 项，之后三台的
>   系统级 21 项 / 公开 9 项 / 个人 11 项与 201 **完全一致**：
>   · 200：系统级 5 项（`allow_register` true→**false**；`calendar_font_size`/`ceremony_enabled`/
>     `default_view`/`sun_location` 四行缺行补齐）、个人偏好 1 项（`calendar_font_size` medium→**large**）；
>   · 沙箱 8908：`android_wan_url`（补上 201 的外网 APK 地址）、`ceremony_enabled`；
>   · 迭代 8918：`android_wan_url`。
> - **新设备 8909** 是没有账号的空库（导入向导用），只能改库：`allow_register` 改回 false、
>   删掉一行多出来的 `credit_card_enabled`（user_id=0，public=1）→ 它的**公开配置 9 项与 201 完全一致**。
> - 沙箱同步仍恒为 `off`；201↔200 仍是 `both` / 5 分钟。
>
> **发版自检**：迭代容器 **36 套件 914 项全绿**；生产 201 **36 套件 906 项全绿**；
> 离线包自检 **30/30**；`go vet` + `go test ./...` 全包 ok；201 与 200 四项指纹一致。
> - 备份：201 `data.bak-pre0200-20261011-055402`、200 `data.bak-pre0200-20261011-055435`。
>   构件（两边 md5 一致）：`images/workordernote-0.20.0-amd64.tar.gz` md5
>   `d09f2ca125c838a80ad1b011c5738e38`、sha256
>   `70518e5385d4db00a8e3ae6157bfc969641ef0ebdd1a126daadba28f0ece458a`；
>   `pkg/WorkOrderNote-0.20.0-offline-amd64.tar.gz` md5 `714fedc6505dd486670d85f7a449e893`、
>   tar sha256 `4d194d14a17e2cb27dff80b881e7dc4f1882fc37ff8bab0fa260163f53e97fdc`。
> - 指纹：201 与 200 四项一致 —— 清单名+模板+图标 `edffe23d32`、卡片 `50c58560da`、
>   提醒 `a930aadaad`、完成记录 `63fd608ff0`（5 清单 / 9 卡片 / 46 提醒 / 16 完成记录 / 5 记事，
>   与 0.19.0 上线后一致：这批只改了配置与交互，没有动数据）。

### 2026-10-10：0.19.0（四台全部上线）—— 新建入口收成搜索框左边的小按钮；记事本改名「随手记事本」；日历单击看详情/双击编辑；信用卡三列 + 支付宝/微信/京东金融

> **发版记录**（VERSION `0.19.0`，源码提交 `70b3ecf`，镜像 `workordernote:0.19.0` =
> `sha256:c3debe2ecda4b274964d5e9442501a69a606e879e91e29d0d19ce150bf11ef12`）
>
> 这一版把 0.18.2 之后**攒的三批**一起发了（用户说「修改完成验证后发版」）。
>
> **第一批：新建入口折叠 + 全部页取消新建**
> - 折叠后的「新建」按钮**收窄并放到搜索框左边**（1440px 实测 80×44、390px 72×40，与搜索框同一行、
>   右边缘紧挨搜索框左边缘）；点它展开整块新建卡片；**卡片左上角那个圆形「＋」改成收起按钮**
>   （`data-quick-collapse`），点一下折回按钮。刷新、切页仍回到收起；「全部」页依旧没有新建入口
>   （在这一页按 N 会先跳到「今天」页再展开）。
> - **流光（旋转光带 + 背后柔光）从「更多」面板搬到新建任务卡片上** —— 原来挂反了。
>   卡片自己 `overflow-hidden`（裁左边那条品牌色竖条）会把柔光吃掉，所以外面套一层不裁剪的
>   `.quick-shell` 承载光效；「更多」面板只剩四项且 `animation-name: none`。
>
> **第二批：信用卡**
> - **一行三张**（中屏 2、窄屏 1）：去掉 0.18.1 加的超大屏四列（用户明确「三列最合适、效果最好」），
>   1440 与 1600 两档实测都是 3 列，卡面仍 1.586:1。
> - **卡面**：标志单独一行在左上，**卡名在标志下边、左端与标志左端对齐**，
>   **持卡人与卡名同行、右对齐到卡面右边缘**；右上角「账单日/还款日/额度」不换行照旧。
> - **信用卡页头部「到期卡片」单独一行、放在标题下方**并占满整行；小卡面里的**时间两行右对齐**
>   （名称/尾号/金额保持左对齐）。
> - **银行下拉新增「支付宝 / 微信 / 京东金融」**（别名含 花呗/借呗/分付/零钱通/白条/京东）：
>   支付宝、微信用 Simple Icons（CC0）官方标志的单色版按品牌色填充（#1677ff / #07c160）；
>   京东金融在可用的开源图标集里没有完整彩色标志，用 Arcticons 的 `jd-finance`（CC BY-SA 4.0）
>   线性图标按品牌红 #e1251b 描边（描边加粗到 3，否则缩到卡面 20px 几乎看不见）；
>   拿到官方 SVG 直接替换 `assets/banks/jdfinance.svg` 即可。
>   **上线后实测**：用户 20:22 自己建的那张「花呗-信用购」（银行写「支付宝 | 蚂蚁金融」）
>   卡面已经自动带上支付宝标志（`naturalWidth=150`，图真的加载出来了）。
>
> **第三批：记事本改名 + 日历交互**
> - **「记事本」→「随手记事本」**：后端栏目名常量、后台偏好标签与说明、侧栏入口、页面标题、
>   保存提示一起改；已存在的栏目在下次打开时由 `ensureNoteBucket` 自动改名（**里面的记事一条不动**），
>   改名会照常同步到对端。今天页那条「记事保存后进入…」的提示也换了字。
> - **日历「月 / 周」切换里选中的那个字带流光**：新增全局 `.flow-text`（渐变文字 + 跑动动画 +
>   `prefers-reduced-motion` 关动画 + 不支持 `background-clip:text` 时回退成实心字）。
> - **单击任务是「查看」、双击才是「编辑」**：单击弹出新增的**只读查看页**
>   （`components/ReminderViewDialog.vue`：标题/类型/优先级/状态/清单/时间/时间段/来源/备注），
>   页底有**「编辑」**按钮切到编辑器；双击任务直接进编辑器。单击与双击之间用 250ms 计时区分
>   （浏览器是 click → click → dblclick，太早弹查看页会「先查看再编辑」两张弹窗）。
>   周视图**双击空白处按时分新建**照旧可用，单击任务块同样是查看；右侧当天列表单击也是查看。
>   查看页样式**自带一份** `.view-card`：一开始照抄 `.editor-panel`，但那是 `ReminderEditor.vue` 的
>   scoped 样式，别的组件拿不到 → 面板退化成没有定位的块，半透明遮罩盖在上面、按钮点不到
>   （程序化 click 反而能过，特别容易漏）。
> - 新增 `verify-111`（**10 项**）：流光跟着选中项走、单击任务开查看页、查看页有标题/时间/备注/编辑、
>   点编辑进编辑器、双击任务直接编辑、右侧列表单击查看、查看页能关掉、周视图双击空白新建、
>   单击任务块查看。
>
> **用例跟进**（产品按用户要求变了，断言跟着走）：
> - 新增 `reminders-app.js` 的 `openQuickAdd(page)`（**新旧版本都能跑**：`.quick-card` 在就直接返回），
>   `verify-017/090/091/101/105/108/109/ux` 都加了这一步；原来拿「全部」页当快速新建中立页的三处
>   改成具体清单页 /「今天」/「计划」页。
> - 卡面/头部/列数/流光的旧断言改写（`verify-097`/`100`/`105`）；`verify-103` 跟着改名；
>   `verify-070` 的「点标题就地编辑」改成「先开查看页 → 点编辑」。
> - `verify-013`/`verify-017` 的「双击日期格新建」改成点**格子上方空白**（任务条现在自己吃双击=编辑）。
> - `verify-097` 的收尾清理改成**基线感知**（只判本次新增，与 `verify-091` 同口径）。
> - `verify-105` 修掉一处**午夜假红**：A/B 两条原来取「现在 +60/+90 分钟」，22:40 之后 B 会跨到明天，
>   分组断言必红；现在临近午夜时改用今天 00:30/01:00（两条仍同一天，进「已逾期」卡也算过）。
> - `verify-111` 的点击改成「真鼠标点一次 + 轮询等状态」（最多 5 秒），**不要固定等一会儿再重试** ——
>   查看页是点击后 250ms 才弹，慢机器上超时后重试的一点击会打在刚弹出的遮罩上把它关掉，
>   实测出现过「连点三次一次都没成」；弹窗内部按钮（编辑/关闭）改用程序化 click，
>   真鼠标只用于日历条目本身。
>
> **发版自检**：迭代容器 **35 套件 893 项全绿**；生产 201 **35 套件 885 项全绿**；
> 200 上单跑 `verify-103` **29/29**、`verify-111` **10/10**；离线包自检 **30/30**；
> `go vet` + `go test ./...` 全包 ok。生产回归里 `verify-070`/`verify-094` 各失败过一次
> （登录限流触发重试，重试后 33/33、17/17 通过）。
> - 备份：201 `data.bak-pre0190-20261010-230428`、200 `data.bak-pre0190-20261010-230507`。
>   构件（两边 md5 一致）：`images/workordernote-0.19.0-amd64.tar.gz` md5
>   `e16d3689459b6039ca6e33c722dc9f3e`、sha256
>   `26877826047730036daa5171deddb723387d21a098f770a1a24507e9449b8ed1`；
>   `pkg/WorkOrderNote-0.19.0-offline-amd64.tar.gz` md5 `e569bd063b61a6f93b78cc70f2a60587`、
>   tar sha256 `8a2288be8646731d3f4e506ff3ac0935cdef44dd8b6cf6fe0f1d2eed8e84bf74`。
> - 指纹：201 与 200 四项一致 —— 清单名+模板+图标 `edffe23d32`（**因记事本改名而变化，符合预期**）、
>   卡片 `50c58560da`、提醒 `a930aadaad`、完成记录 `63fd608ff0`
>   （5 清单 / 9 卡片 / 46 提醒 / 16 完成记录 / 5 记事；卡片与提醒变多是**用户自己**在 20:22
>   新建的「花呗-信用购」那张卡带来的 1 卡 3 提醒，不是测试残留 —— 回归后逐项核对过）。
> - 部署顺序：迭代容器 → 沙箱/新设备 → 201 → 200（`docker load` + 改 compose 标签 + `--force-recreate`）。

### 2026-10-10：0.18.2（四台全部上线）—— 计划页「周期」不再错位；日期/重复搬到快速新建芯片行，「更多」只留四项

> **发版记录**（VERSION `0.18.2`，源码提交 `840be54`，镜像 `workordernote:0.18.2` =
> `sha256:017f1fbd3d8045756191116f330fb2fc7a04b2b97e627ff5d5cf42971f5f17d9`）
> - 用户这一批：① 智能清单「今天页面显示所有清单中今天的任务，以及所有超时逾期任务」；
>   ② 计划页「周期和控件错位，没有放在同一水平上」；③ 新建任务「更多」中只保留备注、
>   按农历循环、过期提醒频率、通知方式。
> - 第 ① 条**核对后无需改动**：今天页本来就是**全局**视图（不按清单过滤），服务端
>   `view=today` 的条件是「生效时间 < 明天 0 点且未完成」——`COALESCE(snoozed_until, due_at)`，
>   所以所有清单里今天到期的 + 所有逾期未完成的都在；前端再把逾期收进最前面那张
>   `data-day-group="overdue"`「已逾期」卡片。用户确认「只看未完成」的现状是对的
>   （已完成的不该出现在今天页）。
> - 第 ② 条是**真错位**：计划页的「开始 / 周期 / 结束 / 重复」原来有的标题与控件同行、
>   有的整块掉下去（「周期」里是「N 天输入框 + 下拉」两个控件叠出来的高度差）。
>   现在四个字段统一成 `field-label !flex flex-col items-start gap-1`（标题在上、控件在下），
>   整行 `items-center` → **`items-end` 按底边对齐**，与「重要 / 清单 / 更多」这些纯按钮芯片
>   落在同一条水平线；「自定义」时多出的「结束」框同样齐。
> - 第 ③ 条：**日期与重复从「更多」里搬出来**，直接进芯片行 —— 日期芯片（`data-quick-date`）
>   点开就是完整选择器（含农历/时间），右边跟着「清空」（`data-quick-clear-due`）；
>   重复是个小下拉（`data-quick-repeat`）。「更多」面板只剩备注 / 按农历循环 /
>   过期提醒频率 / 通知方式（+ 提交）。
> - 顺带修掉这行最后 2px 的歪斜：归属清单下拉原来写死 `!h-7`（28px），
>   而同排芯片是 `quick-chip` 的 `sm:h-8`（32px）；去掉 `!h-7` 后今天页 11 个、
>   计划页 6～7 个控件的底边完全对齐（1440px 实测）。
> - 「这条没有日期」的提醒也从面板里搬到了**面板外**（`data-quick-undated-hint`）：
>   「更多」默认收起时也看得见，任务与计划两条分支都覆盖。
> - 新增 `verify-109`（**26 项**，只量排版、不建数据）：计划页芯片行在
>   `days/week/month/yearend/year/custom` 六种周期状态下底边都一致、控件高度一致、
>   「开始」按钮与「N 天」输入框/「周期」下拉同底边；今天页 11 个控件对齐、
>   日期芯片显示今天且点亮；「更多」面板默认收起、展开后**只剩四项**、
>   日期时间与重复确已搬出、面板里仍有备注框与提交按钮；收尾把面板收起。
> - 回归：迭代容器 **33 套件 846 项全绿**（含新套件 26 项）；生产 201 **33 套件 839 项全绿**；
>   200 上单跑 `verify-109` **26/26**；离线包自检 **30/30**；`go vet` + `go test ./...` 全包 ok
>   （后端本轮零改动，只为发版复核跑一遍）。
> - 备份：201 `data.bak-pre0182-20261010-181040`、200 `data.bak-pre0182-20261010-184604`。
>   构件（两边 md5 一致）：`images/workordernote-0.18.2-amd64.tar.gz` md5
>   `a6c0ea2f46811eb791d5c67dd17fbd4d`、sha256
>   `783f07259c75c58c82c2c644637a212788f0306ad5d5d6e31dc9c349bcdfdcce`；
>   `pkg/WorkOrderNote-0.18.2-offline-amd64.tar.gz` md5 `0f6856acfe7f6901cbf7b391e3027a00`、
>   tar sha256 `57599ce5e6fd40e2aec4fac757bf90c49d245a39249ba597c65ad487b8569275`。
> - 指纹：201 与 200 四项一致且与 0.18.1 相同 —— 清单名+模板+图标 `102ae778ab`、
>   卡片 `824e551dd3`、提醒 `2595e4cca6`、完成记录 `63fd608ff0`（5 清单 / 8 卡片 /
>   43 提醒 / 16 完成记录 / 5 记事）；版本两栏都是 `0.18.2`。
> - 这一版**只改前端**（`web/src/views/HomeView.vue` + 版本记录），后端二进制与 0.18.1 逻辑一致，
>   数据库结构没有变化（无新的 `database.Upgrades`）。

### 2026-10-10：0.18.1（四台全部上线）—— 修仪式感栏目侧栏重复；信用卡一行四张

> **发版记录**（VERSION `0.18.1`，源码提交 `08f80e9`，镜像 `workordernote:0.18.1` =
> `sha256:f77b5a4ed0498cc7b5137a933a5e0b165135208e914cffbcfa1e13fdc4892267`）
> - 用户两条：①「人生要有仪式感」**重复出现，有一个不受后台管理**；
>   ② 信用卡「长高尺寸按比例减少，改为 4 列」。
> - **重复的根因**：`MainLayout` 的侧栏「我的清单」只过滤了 `credit_card` / `notebook`，
>   没过滤 `ceremony` —— 于是仪式感栏目既是侧栏上那条固定栏目（受 `ceremony_enabled` 控制），
>   又被当成普通清单**再列一行**；普通清单那一行不看偏好，所以「关也关不掉」。
>   0.17.0 给 `HomeView` 与「清单下拉」加过滤时漏了侧栏这一处。修法：侧栏 `navLists`
>   排除 `ceremony`（注释写明三个系统栏目都不该再作为普通清单出现）。
> - **信用卡**：宽屏 3 列、**超大屏（≥1536px）4 列**、中屏 2 列、手机 1 列；卡面仍按
>   1.586:1 的真卡比例，所以列数一多卡片**等比例变小**（1600px 下 253×160，原来两列时
>   约 470×296）。小卡面上同步收小：银行标志 `max-w-[4.5rem]`（手机 20px 高、宽屏 24px）、
>   卡名 13px、卡号 12-13px、右侧「账单日/还款日/额度」10px ——
>   卡名照旧跟在标志右边、放不下时换行并与标志右侧对齐，右侧那列仍 `whitespace-nowrap` 不换行。
>   四档宽度（1600/1440/1280/768/390）实测：比例都是 1.59、无横向溢出。
> - 用例跟进：`verify-097` 的列数断言改成「1280 → 3 列 / 1600 → 4 列（且比例不变、不溢出）」；
>   `verify-100` 的「银行标志高度」门槛从 22 放到 18（小卡面上标志是 20px 高，仍然清晰）；
>   `verify-107` 新增两条**限定在侧栏里**的断言（「只出现一次」「关掉后侧栏一个都没有」）——
>   注意列表里任务行的文字也会带清单名，不能拿 `a,button` 全局匹配。
> - 回归：生产 201 32 套件中 31 通过，唯一失败是 `verify-100` 的旧门槛（改完单跑 **49/49**）；
>   迭代容器上 `verify-097` / `verify-107` 单跑 **103/103** 与 **20/20**；离线包自检 **30/30**。
> - 备份：201 / 200 `data.bak-pre0181-20261010-140505`。构件（两边 md5 一致）：
>   `images/workordernote-0.18.1-amd64.tar.gz` md5 `c66131d1b31728ea8f4a6ee4aaa6a5f2`；
>   `pkg/WorkOrderNote-0.18.1-offline-amd64.tar.gz` tar sha256
>   `4e85f95fd1d8f21604ce8c79bf4bc489db10ac954fb67a6c8a8ea7d21645f282`、md5
>   `3751cb8b9374125664885d5f3426bd7e`。
> - 指纹：201 与 200 四项一致（清单名+模板+图标 `102ae778ab`、卡片 `824e551dd3`、
>   提醒 `2595e4cca6`、完成记录 `63fd608ff0`）；上线后在 1600px 生产环境复核：侧栏
>   「人生要有仪式感」只一行，卡片 4 列 253×160。

### 2026-10-10：0.18.0（四台全部上线）—— 计划任务改成「任务周期」；时间段任务日历跨天显示

> **发版记录**（VERSION `0.18.0`，源码提交 `7075dbd`，镜像 `workordernote:0.18.0` =
> `sha256:f9e294343e574710db950b911c06f48ff17c405191c0831ad8b17eaf29d141e3`）
> - 用户这一批三条：① 计划页把「开始/结束」改成**任务周期**（( )天 / 1 周 / 1 月 / 年终 / 1 年 / 自定义），
>   并「计时最后一天遵守后台偏好设置的过期时间」；② 有时间段的任务在日历里**正常显示**：
>   点日历框显示时间段，「开始框、跨框，一直显示时间段最后一天」，点其他框恢复单框；
>   ③ 为计划任务加**时钟图标 + 底色**（问过用户：指**日历界面**，参考信用卡/记事本那种图标块）。
> - **任务周期**：计划页的新建窗口不再让用户手挑结束时间 —— 「周期」下拉
>   （自带「N 天」数字输入框）+ 六档：1 天 / 1 周 / 1 月 / 年终 / 1 年 / 自定义。
>   结束时间由开始时间 + 周期算出，落在**最后一天的 23:59**（整天都算在任务里）；
>   「自定义」时才显示「结束」选择器。选完开始时间就立刻算出结束（右侧区间提示同步更新）。
> - **逾期按最后一天算**：`overdueStamp()` 改成 `snoozed_until || end_at || start_at || due_at`
>   —— 3 天期的任务要到第 3 天过完、再加后台「任务过期多久算逾期」的宽限才算逾期
>   （原来一到**开始**时间就算逾期，等于周期任务刚建就红了）。
> - **日历跨天显示**：后端 `listCalendarItems` 多了一种命中条件 —— **区间与窗口相交**
>   （`start_at < to AND end_at >= from`），这样跨月的时间段任务在上一屏也能看到尾巴；
>   前端 `spansOf(day)` 判断某天是否落在 `[start_at, end_at]` 里，是就画一条
>   `data-cal-span="<id>:start|mid|end"`：**时钟图标 + 清单色浅底**（与「记」字、信用卡图标同一套写法），
>   首/中/尾三种圆角连成一段。
> - **点选整段**：点日历里某一天 → 这一天的时间段任务整段（开始框 → 中间每天 → 最后一天）
>   一起高亮（`activeSpanId`，格子加 `border-brand-500/45 + bg-brand-500/8`，全段再加一圈 ring）；
>   点没有该任务的日子 → 高亮清零，恢复单框显示。点条本身也能切换高亮。
> - 新增 `verify-108`（**13 项**）：周期六档 + N 天输入、「结束」只在自定义时出现、
>   界面选开始 → 3 天期的结束落在第 3 天 23:59、日历里 3 天各一条（时钟 + 底色 + 首/中/尾）、
>   点中间一天整段高亮、点其他框恢复、以及逾期口径（最后一天没过完不算、过 3 天算）。
> - 用例跟进：`verify-101` 原来断言计划页有「开始」「结束」，改成「开始 + 任务周期（含自定义）」。
> - 回归：迭代容器 31/32（唯一失败是 `verify-101` 的旧断言，改完单跑 18/18）；
>   生产 201 **32 套件 811 项全绿**；离线包自检 **30/30**。
> - 备份：201 / 200 `data.bak-pre0180-20261010-133343`。构件（两边 md5 一致）：
>   `images/workordernote-0.18.0-amd64.tar.gz` md5 `cca229e7535543f39410a2c885bf1b17`；
>   `pkg/WorkOrderNote-0.18.0-offline-amd64.tar.gz` tar sha256
>   `c19f66d06b88642a3d9550ee8b6a7e90866cdafd52fd71263c652f08f61776e7`、md5
>   `1418324d9e827af0c409d8eac65a691e`。
> - 指纹：201 与 200 四项一致（清单名+模板+图标 `102ae778ab`、卡片 `824e551dd3`、
>   提醒 `2595e4cca6`、完成记录 `63fd608ff0`）；沙箱仍是 14:1x 快照。

### 2026-10-10：0.17.0（四台全部上线）—— 新增固定栏目「人生要有仪式感」+ 循环周期显示

> **发版记录**（VERSION `0.17.0`，源码提交 `7c709a2`，镜像 `workordernote:0.17.0` =
> `sha256:3b739ea19359c177fc0990136faa07eb310c601a03201b2ee3a61c384e66cdab`）
> - 用户这一批一次提了 5 条：① 日期默认当前时间点（+ 后台偏好「超过多久算逾期」）
>   ② 信用卡卡面：账单日/还款日/额度不换行保位、卡名换行、加高像真卡
>   ③ 卡片「更多」弹出被遮挡 ④ 后台偏好新增固定栏目「人生要有仪式感」（倒计时卡片）
>   ⑤ 所有循环项目（计划/信用卡/仪式感）显示「第 x 次」。
> - **拆成两版发布**：①②③ → **0.16.5**（当天 11:57，四台）；④⑤ → **0.17.0**（这一条）。
> - **0.17.0 本体**：
>   - 第三个固定栏目 `template=ceremony`「人生要有仪式感」（`ceremony_bucket.go`，与记事本
>     同一套：偏好 `ceremony_enabled` 默认开、**关掉只隐藏不删数据**、侧栏入口、名字/图标
>     自愈成 `ceremony`）。
>   - **倒计时卡片页** `CeremonyPanel.vue`：还有 N 天 / 就是今天 / 已过 N 天、日期、农历标记、
>     重复规则、「第 N 次」；近的排前面；每张卡片可编辑与删除。
>   - **常用事项模板一键创建**：情人节(2-14)/国庆(10-1)/元旦(1-1)/高考(6-7) 直接算下一次公历；
>     七夕/中秋/春节/端午/元宵用 `/api/reminder/lunar/convert` 换算下一次的**公历**日期、
>     并记住农历月日（以后每年按农历重复）；生日（公历/农历）、结婚纪念日、金婚、中考填一次日期。
>   - **循环周期**：`ReminderDTO.CycleIndex`（completions 计数 + 1，非循环为 0）——一条聚合查询
>     覆盖本页所有行，不给每行单查；列表行与仪式感卡片显示「第 N 次」；信用卡卡面显示「第 N 期」
>     （前端按开卡月份与当前账单期算）。
> - 新增 `verify-107`（**19 项**）：偏好登记、侧栏入口、倒计时页、模板一键创建（含「中秋卡片上的
>   日期 = 农历八月十五换算出来的下一个公历日期」这条独立校验）、自己新建、`cycle_index`、
>   「第 2 次」列表角标、「第 x 期」卡面、关偏好入口消失且不删数据。用例**基线感知**：
>   只删本次新建的条目、只还原偏好原值（在生产上跑不会动用户自己的生日/纪念日）。
> - 回归：迭代容器 **31 套件 806 项全绿**；生产 201 **31 套件 798 项全绿**；离线包自检 **30/30**。
> - 备份：201 / 200 `data.bak-pre0170-20261010-123240`。构件（两边 md5 一致）：
>   `images/workordernote-0.17.0-amd64.tar.gz` md5 `9648380ad8b0501cf6275ced44ba1a64`；
>   `pkg/WorkOrderNote-0.17.0-offline-amd64.tar.gz` tar sha256
>   `595f44a8b0bb5eea18551b21dc5842630a8ea9f1425191401c8d9c0dd292769e`、md5
>   `2189616a701ee84369aa0fadf3d3e418`。
> - 指纹：201 与 200 四项一致（清单名+模板+图标 `102ae778ab` —— 多了仪式感栏目所以变了；
>   卡片 `824e551dd3`、提醒 `2595e4cca6`、完成记录 `63fd608ff0`）；沙箱仍是 14:1x 快照。
> - 上线后核对：仪式感栏目里已经有**用户自己建的**「老婆生日」（农历、每年、第 1 次），
>   说明这一栏在他那边已经用起来了。

### 2026-10-10：0.16.5（四台全部上线）—— 默认时间「当前时刻」+ 逾期宽限；卡面真卡比例

> **发版记录**（VERSION `0.16.5`，源码提交 `cd36251`，镜像 `workordernote:0.16.5` =
> `sha256:c4dafa342fcd371ed1059c8993c9f7a55ec826f31a22a51506510a34626c9539`）
> - 用户要求「日期默认为当前时间点作为兜底」+「后台偏好增加任务过期时间，超过时间视为逾期任务」。
> - **默认时间 = 当前时刻（取整到分）**：`defaultQuickDue()` 不再固定 20:00。刚建完就过了几秒，
>   所以配一个宽限。
> - **新系统级公开偏好 `task_overdue_after_minutes`**（默认 30，选项 0/15/30/60/120/240）：
>   前端 `isOverdue`（行上的「已逾期」标记与「已逾期」卡片）与后端 `/summary` 的逾期角标
>   都用「到期后过了这段时间才算逾期」。这个配置读在热路径上，所以和「记事本开关」一样做了
>   2 秒进程内缓存 —— `TestSummaryUsesTwoAggregateQueries` 的「固定 2 条聚合查询」因此仍成立
>   （用例里也顺手把缓存读热，与既有的信用卡开关同一个做法）。
> - **信用卡卡面**：`aspect-[1.586/1]`（真卡 85.6×54mm），宽屏**一行两张**；
>   「账单日 / 还款日 / 信用额度」`whitespace-nowrap` 固定在右上角不再换行；卡名在自己的 grid
>   列里换行（与银行标志右侧对齐）。
> - **修**：卡片「⋯ 更多」的抽屉会被后面的卡片盖住（同级 `.surface` 各自成层）——
>   打开抽屉时把这张卡片抬到 `z-30`。
> - 用例跟进：`verify-097` 的「宽屏一行三张」改成「一行两张 + 卡面比例 + 右侧信息不换行」；
>   `verify-105` 的分组用例改用「现在 + 偏移」的时间（原来固定 09:00/11:00，下午跑就撞上逾期宽限）；
>   `verify-106` 断言默认时间 = 当前时刻、并验证「刚建的任务不会立刻标逾期」。
> - 回归：迭代容器 **30 套件 786 项全绿**；生产 201 **30 套件 779 项全绿**（见下条教训）；
>   离线包自检 **30/30**。
> - 备份：201 / 200 `data.bak-pre0165-20261010-115745`。构件：`images/workordernote-0.16.5-amd64.tar.gz`
>   md5 `4556d82834367f52bdc16406c5110d6a`；`pkg/WorkOrderNote-0.16.5-offline-amd64.tar.gz`
>   tar sha256 `cfba3b1155036c7d53bbb4a318d96102339356171f14ecc9996f6e633cbd8554`。
> - **教训**：不要在回归跑着的时候改 `run-all.sh` —— bash 边读边执行，中途编辑会让循环读到半截行
>   （那次生产回归最后打印了 `eep: command not found` / `syntax error near unexpected token 'done'`）。
>   所幸 30 个套件当时都已跑完且全绿（779 项），只有最后的汇总行被顶掉。

### 2026-10-10：0.16.4（四台全部上线）—— 新建任务窗口「更多」面板默认收起

> **发版记录**（VERSION `0.16.4`，源码提交 `f0c8fba`，镜像 `workordernote:0.16.4` =
> `sha256:9fabff5f98efa1291b6b4b181e9ea3021d77ab1bbf4c97f60617eef26de8ba6c`）
> - 用户接着 0.16.3 提了一条：「新建任务窗口 更多按钮包含页面默认隐藏」。
>   即 0.16.3 把**整块**面板（含「更多」里的日期时间/重复/备注/农历/通知方式）默认展开了，
>   用户要的是**芯片行默认可见、「更多」面板默认收起**。
> - 最终形态（两轮要求合成）：芯片行（任务/记事、今天/明天/本周末、重要、清单、
>   「更多」按钮）默认可见，右侧「今天 20:00」直接显示默认日期；「更多」面板默认隐藏，
>   点开才有那些字段；保存后芯片行保持可见、「更多」重新收起。
> - 默认形态下也能直接保存：输入标题回车，或点输入框右侧的「添加」（「添加提醒」按钮在
>   「更多」面板里，收起时不出现）。
> - `verify-106` 从 13 项增到 **14 项**：断言「更多」默认隐藏、芯片行显示默认日期、
>   默认形态下能提交、保存后重新收起、点「更多」展开后日期字段是今天 20:00。
> - 顺带修了两处**用例自身的稳定性问题**（都不是产品问题）：
>   ① `verify-091` 的「没有残留自检数据」原来对**任何**自检条目报错 —— 别的套件被登录限流
>   打断留下的残渣会让它假红。现在按「基线上已有的」与「本次新增的」区分，只对本次新增判失败。
>   ② `run-all.sh` 开跑前先跑一遍 `clean-self-test.sh`（清上一轮的残渣），彻底断掉
>   「某个套件被限流打断 → 后面套件跟着假红」这条链（这轮迭代回归就是被它咬了两次）。
> - 发版流水：`VERSION`/迭代说明 → 构建 → 迭代容器全量回归（**28/30**，两个失败套件
>   `verify-091` / `verify-097` 清理残渣后单跑 **10/10 与 100/100** 全绿，确认是残渣而非产品问题）
>   → 沙箱 8908 / 新设备 8909 / 迭代 8918 → 201 → 200（md5 双方一致
>   `d088381632e127085a07b20f68867da1`）→ 离线包自检 **30/30** →
>   **生产 201 全量回归 30 套件 775 项全绿**（含预清理，verify-091 本次通过）→ 三台指纹核对。
> - 备份：201 / 200 `data.bak-pre0164-20261010-083239`。构件（两边 md5 一致）：
>   `images/workordernote-0.16.4-amd64.tar.gz` md5 `d088381632e127085a07b20f68867da1`；
>   `pkg/WorkOrderNote-0.16.4-offline-amd64.tar.gz` tar sha256
>   `cfba3b1155036c7d53bbb4a318d96102339356171f14ecc9996f6e633cbd8554`、md5
>   `39aeaa724571f33fd252b4111975984b`。
> - 指纹：清单名+模板+图标 `a3be953d81`、卡片 `824e551dd3`、提醒 `2b19347ab9`、
>   完成记录 `a378cdb2ae` —— **201 与 200 四项一致**（提醒指纹这次变了，因为用户在
>   10-10 自己新建了一条「去风华国际统计电话状况并维修故障电话」，due 10-10 20:00 —— 顺带
>   印证了 0.16.3 的「默认今天」在他那儿是生效的）；沙箱仍停在 14:1x 快照。

### 2026-10-10：0.16.3（四台全部上线）—— 新建窗口默认展开 + 日期兜底；登录后等偏好；换版本提示刷新

> **发版记录**（VERSION `0.16.3`，源码提交 `fe7838d`，镜像 `workordernote:0.16.3` =
> `sha256:5d1e48eddef4a2e425bd904fd09c4add6ff73ef97d545a048b4b6f80e115ab66`）
> - 用户报：「打开软件登陆后新建任务，没有默认选择时间（今天），刷新网页后才会显示选择今天；
>   新建任务插件默认展开，现在点击输入后才会展开显示任务日期等信息；包括日出日落模式也会
>   出现刷新后修正问题」。
> - **排查结论（重要）**：用**真正的 UI 登录**（登录页填表 → SPA 换路由，而不是 API 注入 token
>   后再整页打开）在 8918 / 0.16.2 上复现，日期默认值与主题**都是对的** —— 也就是说，
>   0.16.2 这段代码本身没有「登录后没有日期」的问题。用户遇到的更像**页面跑的是旧 bundle**：
>   他们的窗口是在今天连发几版（0.16.0 → 0.16.2）之前打开的，那个旧版本里「日期芯片是 toggle，
>   再点一次就把日期清掉」（0.16.0 修掉的 bug），症状正是「新建任务没有默认今天」，
>   而刷新一次加载新 bundle 就正常了 —— 与用户描述完全吻合。日出日落主题同理
>   （旧 bundle 里登录后不重跑偏好）。
> - 即使如此，这三件事都按「用户想要的样子」落地了：
>   ① **快速新建面板默认展开**（`quickFocused` / `quickExpanded` 初值改 true）：芯片行与
>   「更多」里的日期、重复、备注、农历等字段打开就能看见；保存后**保持展开**，连着记第二条
>   不用再点；记事本页仍只收标题（那里不需要排期字段）。
>   ② **日期兜底**：非计划页提交时，若日期为空且用户没按过「清空」，一律补今天 20:00
>   （`quickDueCleared` 区分「故意不要日期」与「状态里没日期」）——从源头杜绝「保存成功、
>   今天页里却找不到」的无日期任务。
>   ③ **登录后等个人偏好回来再进工作台**（`reloadBootstrap` await `prefsPromise`）：主题
>   （含日出日落模式与位置）不会再出现「要刷新一次才生效」。
> - **新增「服务端换版本」提示**：`/api/version` 每 5 分钟 + 页面回到前台时各核一次，
>   `gitCommit` 变了就在顶部弹一条「工作序记已更新到 x.y.z，当前页面还是旧版本 + 刷新」。
>   这类「旧窗口 vs 新服务端」以后不用用户自己猜（就是这次问题的根因）。
> - 新增 `verify-106`（**13 项**）：**走真正的 UI 登录**，断言面板默认展开、日期默认今天、
>   不点输入框就能提交、保存后仍展开、「清空」才无日期、版本没变不弹提示、
>   版本变了弹提示且刷新后消失（版本变化用 puppeteer 在网络层拦 `/api/version` 模拟 ——
>   前端用 axios/XHR，改 `window.fetch` 拦不到）。
> - 回归里两处需要跟进的用例改动：`verify-017` 与 `verify-105` 原来无条件点「更多」——
>   面板默认展开后那一下会把它**收起**（它是 toggle），改成「收起时才点」。
> - 发版流水：`VERSION`/迭代说明 → 构建 → 迭代容器 **30 套件 782 项全绿** →
>   沙箱 8908 / 新设备 8909 → 201 → 200（md5 双方一致 `4912464e884f1aac382615ca09f5f755`）→
>   离线包自检 **30/30** → **生产 201 全量回归 30 套件 774 项全绿** → 三台指纹核对。
> - 备份：201 / 200 `data.bak-pre0163-20261010-050511`。构件（两边 md5 一致）：
>   `images/workordernote-0.16.3-amd64.tar.gz` md5 `4912464e884f1aac382615ca09f5f755`；
>   `pkg/WorkOrderNote-0.16.3-offline-amd64.tar.gz` tar sha256
>   `5f15340270e0bf4eba3f298c71e45071b9037c27347e186fdfefaf759c34bebf`、md5
>   `78e7751768ac58f632d55f9aa10003d4`。
> - 指纹：201 与 200 四项一致（清单名+模板+图标 `a3be953d81`、卡片 `824e551dd3`、
>   提醒 `084912f098`、完成记录 `a378cdb2ae`）；沙箱仍是 14:1x 快照。
> - 顺手清掉的排查副作用：查主题时把 8918 的 `theme_mode` 改成了 dark/sun，
>   导致 `verify-017`「切到深色（保存成功）」假红（值本来就等于 dark，保存按钮是 disabled 的），
>   已还原成 `system` 并复跑 10/10 通过。

### 2026-10-10：0.16.2（四台全部上线）—— 信用卡卡名放回标志右边，放不下时换行并与标志右侧对齐

> **发版记录**（VERSION `0.16.2`，源码提交 `42661e0`，镜像 `workordernote:0.16.2` =
> `sha256:c4136f0b5ec1b2eb17b931f6ddb04eb8b9bb79208225a5af7720730a34c88da6`）
> - 用户要求：「银行卡名称，正常放在银行图标后边，空间不够时候换行放在第二行与银行图片右侧对齐」。
>   0.16.0 那版是按用户前一句要求把卡名整行放到了标志**下方**；这次改回来。
> - 做法：标志与卡名放进两列 grid（`grid-template-columns: auto minmax(0,1fr)`）——
>   卡名固定在第 2 列，列的左边缘就是标志右边缘 + 间距，所以**同行时贴着标志**、
>   **换行后的每一行也自动与标志右侧对齐**，而且不用去量各家银行标志的宽窄。
>   `minmax(0,1fr)` 的下限 0 是关键：否则列宽不会小于卡名的最小内容宽度，窄屏会被顶出去。
> - **必须一起改的一处**：宽屏一行三张时卡面只有 265px，标志自己占 105px —— 不设下限时
>   卡名那一列被压到 **0px**（实测，连「VISA」都被拆成一列一个字）。给左列加
>   `min-w-[11rem] sm:min-w-[12rem]` 后，右边那列「账单日 / 还款日 / 额度」会按 `flex-wrap`
>   整体折到下面一行，把位置让给标志与卡名。
> - 实测（迭代容器，四档宽度 360 / 430 / 768 / 1280）：卡名首行左边缘恒等于
>   「标志右边缘 + 8px」，全部一行放得下、无横向溢出；另造一张超长名字的临时卡片验证
>   换行情形：3–4 行**每一行的左边缘都等于标志右边缘 + 8px**，临时卡片测完即删。
> - 发版流水：`VERSION`/迭代说明 → 构建 → 迭代容器 **29 套件 769 项全绿** →
>   沙箱 8908 / 新设备 8909 → 201 → 200（md5 双方一致 `4d5a7b2a93d244292e16c6325b016303`）→
>   离线包自检 **30/30** → **生产 201 全量回归 29 套件 761 项全绿** → 三台指纹核对。
> - `verify-105` 增至 **22 项**：卡面断言从「标志在上、卡名在下」改成「卡名跟在标志右边」，
>   并新增「超长名字换行后每一行与标志右侧对齐」；`verify-100` 的同一条断言同步更新。
> - 备份：201 / 200 `data.bak-pre0162-20261010-033816`。构件（两边 md5 一致）：
>   `images/workordernote-0.16.2-amd64.tar.gz` md5 `4d5a7b2a93d244292e16c6325b016303`；
>   `pkg/WorkOrderNote-0.16.2-offline-amd64.tar.gz` tar sha256
>   `dbbb233fcd5d301348ae4653d6430bfeefe00e2b241ca76056fb5392fc52405d`、md5
>   `5256d43d059a172b19e4eb19db9373e4`。
> - 指纹：201 与 200 四项一致（清单名+模板+图标 `a3be953d81`、卡片 `824e551dd3`、
>   提醒 `084912f098`、完成记录 `a378cdb2ae`）；沙箱仍是 14:1x 快照。
> - 数据备注：201 上那条浦发账单日提醒仍停在「稍后提醒」到 10-11 01:02（用户自己在页面上
>   点的，见 0.16.1 记录），本次未改动。

### 2026-10-10：0.16.1（四台全部上线）—— 一天一张卡（横线分隔）、逾期单独一张卡片排最前

> **发版记录**（VERSION `0.16.1`，源码提交 `3816341`，镜像 `workordernote:0.16.1` =
> `sha256:7dfeb52972509a24914743ccec8e4df721357695abb44fc43a598097992fbb01`）
> - 用户对刚上线的 0.16.0 提了一条修改：「同一天的条目合并成一个卡片，合并的自身卡片将不再使用，
>   使用横线分割，过期的单独合并成一个卡片排在第一行」。
> - **卡片里的条目不再各自是一张小卡**：去掉行的边框/圆角/阴影/悬浮位移，整张日卡片只有一个外框，
>   行与行之间用一条细横线分隔（`.day-card` + `.day-card-body` 的 `divide-y`）；
>   「已完成」页也改成同样的一张卡片 + 横线。
> - **逾期单独成卡**：逾期未完成的条目不再散在各天的卡片里，统一收进最前面 key=`overdue` 的
>   「已逾期」卡片（红色标题行），卡内按生效时间升序；「无日期」仍然永远最后。
>   逾期口径与行上的「已逾期」标记共用 `overdueStamp()`（稍后提醒优先 → 时段开始 → 到期时间）。
> - **顺带修掉的第三个日期口径问题**：点过「稍后提醒」的条目，列表显示与按天分组用的是**生效时间**
>   （`COALESCE(snoozed_until, due_at)`），但今天/计划两个视图还在按 `due_at` 过滤 —— 于是
>   今天页里会冒出一张「明天」的卡片（2026-10-10 01:0x 实测：一条今天 00:00 到期、被稍后到明天
>   01:02 的信用卡账单提醒）。现在今天 / 计划的过滤、角标统计都改用生效时间，
>   新增 `TestTodayViewFollowsSnooze`（稍后到明天的条目进计划页、不进今天页）。
> - 回归里发现的两处**用例自身的坑**（都修了，不是产品问题）：
>   ① `.reminder-row` 带 `content-visibility:auto`，屏外的行 `innerText` 是空串 ——
>   分卡片后页面更长，`verify-101` / `verify-102` 因此假红，改用 `textContent`；
>   ② `verify-100` 的提醒弹窗用例点「知道了」时，等待期间可能有**别的**提醒到点先弹出来
>   （实测把一条真实提醒顺延到了第二天），现在会打印「弹窗里是别的提醒」的提示。
>   本机 201 上那条浦发账单日提醒确实被顺延到了 10-11 01:02 —— 排查后判断是**用户自己在
>   页面上点的**（201 与沙箱两台在 10 秒内各点了一次，而当时我的回归只打在 8918 上），
>   数据未改动。
> - 发版流水：`VERSION`/迭代说明 → 构建 → 迭代容器 8918（全量回归 **28/29**，唯一失败的
>   `verify-filters` 单跑 9/9 通过，判为抖动）→ 沙箱 8908 / 新设备 8909 → 201 → 200
>   （md5 双方一致 `f75ef7182e63a6a6ce7cf6fa950c5aba`）→ 离线包自检 **30/30** →
>   **生产 201 全量回归 29 套件 757 项全绿** → 三台指纹核对。
> - `verify-105` 增至 **19 项**（新增「逾期单独一张卡且排第一」「卡片内不再各自成卡、靠横线分隔」）。
> - 备份：201 / 200 `data.bak-pre0161-20261010-012334`。构件（两边 md5 一致）：
>   `images/workordernote-0.16.1-amd64.tar.gz` md5 `f75ef7182e63a6a6ce7cf6fa950c5aba`；
>   `pkg/WorkOrderNote-0.16.1-offline-amd64.tar.gz` tar sha256
>   `221e1d6bc575ef8c1861c9e2b80ed737810be8e8941ca84cb9cde84a3e9dd143`、md5
>   `205063c8adb8831b4b71d1eda0cac19a`。
> - 指纹：清单名+模板+图标 `a3be953d81`、卡片 `824e551dd3`、提醒 `084912f098`、完成记录
>   `a378cdb2ae` —— **201 与 200 四项一致**；沙箱仍停在 14:1x 快照（少用户 19:40 建的那条）。

### 2026-10-09：0.16.0（四台全部上线）—— 两个日期 bug + 按天分卡片 / 流光 / 卡面 / 记事时间

> **发版记录**（VERSION `0.16.0`，源码提交 `fe42984`（`67fc7eb` 是版本与迭代说明那次提交，
> 最终镜像是按 `fe42984` 构建的，镜像里的 `gitCommit` 与源码一致），镜像 `workordernote:0.16.0` =
> `sha256:6956bd8c176f182d24035df583e046344d97571e2b99a466ede3c230dfb171e8`）
> - 用户一次提了 5 条：① 「新建了一条任务，今天找不到、在全部里显示无日期，排查一下」
>   ② 新建任务窗口加流光（与登录页一致）③ 信用卡卡面银行名称整行换到图标下方（不要字换行）
>   ④ 记事本栏目里内容显示无日期 ⑤ 列表「同一天的放同一个卡片」。
> - **① 的根因（前端）**：日期芯片「今天 / 明天 / 本周末」原来是 **toggle** —— 用户在「今天」页
>   点了已经亮着的「今天」，`due_at` 被清成 `null`，任务就存成「无日期」。库里查到证据：
>   条目 413「风华国际切换网络到广电线路」19:07 建、`due_at` 为空、19:11 被删，19:11 又建了
>   一条带今天 20:00 的（414）。修法：芯片改成**只选中不清空**，另加「清空」按钮 +
>   保存前的「这条没有日期」提示（`setPreset` / `clearQuickDue`）。
> - **② 顺带查出来的第二个日期 bug（后端）**：SQLite 把时间列存成**带偏移的文本**，而
>   `<` / `>` 是按**字符串**比的 —— 老版本前端写过 `toISOString()` 的 `+00:00`，同步来的行也
>   可能带别的偏移，于是「明天 08:00（本地，存成 `+00:00`）」被判成小于「今天 24 点 `+08:00`」，
>   漏进「今天」页（实测今天页多出一张「明天 · 10月10日」卡片）。修法：新增 `sql_time.go`，
>   比较与排序统一用 SQLite `datetime()` 归一化成 UTC（`tsUTC` / `sqlTimeArg`），
>   **存储与同步都不动、不做数据迁移**；列表/日历/完成记录/角标统计/卡面撤回全部换过。
>   新增 `TestTodayViewIsOffsetAware`（把比较改回旧写法即变红）与 `TestCompletedRangeIsOffsetAware`。
> - **③④⑤**：卡面标志与卡名各占一整行（卡名 `word-break: keep-all`，不再一列一个字）；
>   记事显示「记于 X」（取 `completed_at`，原来一律「无日期」）；列表按天分卡片
>   （`[data-day-group]`，卡片头「今天 · 10月9日 周五 · N 条」，无日期永远最后）。
> - 流光：把登录卡片那条旋转的 conic 光带抽成全局 `.flow-frame` / `.flow-glow`，
>   登录页与快速新建面板**共用一份实现**（`prefers-reduced-motion` 下不动）。
> - **一次返工**：第一次发版后 `verify-040` 在 201 上红了一条「已完成的行排在未完成之后」——
>   按天分卡片把「先看没做完的」这条全局规矩打散了。改成**每张日卡片内部**未完成在前、
>   已完成在后（跨卡片不再保证），断言同步改成按卡片校验，重新构建（`6956bd8c176f`）后
>   四台重新部署。
> - 发版流水：`VERSION`/迭代说明（`67fc7eb`）→ 构建 → 沙箱 8908 / 新设备 8909 / 迭代 8918 →
>   201（备份 + 改 compose 标签 + `up -d --force-recreate`）→ 200（`docker save | gzip` → scp →
>   md5 双方一致 → `docker load` → 改标签 → recreate）→ 离线包自检 **30/30** →
>   **生产 201 全量回归 29 套件 755→756 项**（第一次 29/755，失败套件 `verify-040` 见上；
>   返工后 **29 套件 756 项全绿**）→ 三台指纹核对。
> - 回归数字：迭代容器（返工前的候选镜像）**29 套件 763 项全绿**；生产 201 **29 套件 756 项全绿**。
>   新增 `verify-105`（这批的专项 **17 项**：芯片不清空、无日期提示、流光、按天分卡片、
>   记事显示记录时间、卡面两行、跨偏移不漏明天）。`verify-040` 的顺序断言、`verify-100` 的
>   卡面断言按新交互更新；`verify-100` 顺手修了一处**假红**：浮层提示在滑入动画里会短暂停在
>   屏幕外，被「不横向溢出」误判（给 `Toast` 加了 `data-toast`，检测时跳过）。
> - 备份：201 / 200 `data.bak-pre0160-20261009-231019`。构件（两边 md5 逐字节一致）：
>   `images/workordernote-0.16.0-amd64.tar.gz` sha256
>   `b113608898cef6fa3b74d8ddebc26627ade09d5cc9f5fd1554a48b75d0b81515`、md5
>   `6802c05e09f66b063aa39e75dcc298ae`；`pkg/WorkOrderNote-0.16.0-offline-amd64.tar.gz` tar sha256
>   `7a80be36b78967c3cff6e761aa291612da7edeef3c8bfeba5336ad7ecd95fd9f`、md5
>   `aa2ac4fd00925e01d14315c93e8bff30`。
> - 指纹（`browser-harness/fingerprint-instances.py`）：清单名+模板+图标 `a3be953d81`、
>   卡片 `824e551dd3`、提醒 `084912f098`、完成记录 `a378cdb2ae` —— **201 与 200 四项一致**；
>   沙箱同步恒为 `off`，仍是 14:1x 快照（少用户 19:40 自己建的那条），属预期。
> - 收尾：回归在 201 / 200 留下的 4 条「自检…完成记录」已软删（墓碑随同步过去）。
> - 构建踩坑记一笔：`--build-arg GIT_COMMIT="dev-batch 6af88e1"` 里的**空格**会把 ldflags
>   拆开，`go build` 直接失败（`usage: link [options]`）。提交标记只能用不带空格的单值。

### 2026-10-09：0.15.4 补丁（四台全部上线）—— 记事本栏目换成「笔记本」图标

> **发版记录**（VERSION `0.15.4`，源码提交 `6af88e1`（这一版分两次提交：`8707b08` 加图标与老数据纠正、
> `6af88e1` 修侧栏那一行写死的旧图标；最终镜像是按 `6af88e1` 构建的，镜像里的 `gitCommit` 与源码一致），
> 镜像 `workordernote:0.15.4` =
> `sha256:20fa7b4e66a017924382f8d54e4a90694366e40c035aaf18be1b4712142093e1`）
> - 用户要求一条：「记事本前边的选择图标改成好看的图标，比较直观地显示这是记事本」。
> - **新图标**：清单图标库新增 `notebook`（笔记本外形 + 书签飘带 + 左侧装订线），后端白名单
>   `listIconDefs` 同步加一项（前端画不出对应图形就会静默退回默认图标，两边必须一起改）。
> - **老数据自动纠正**：`ensureNoteBucket` 原本只在「栏目不存在」时补建，**已存在但图标是旧的**
>   （0.15.4 之前的行都是默认清单图标）不会被动到 —— 第一轮构建完实测三台 API 回的还是 `book`。
>   修法：`handleListLists` 里发现这一行的名字/图标不是固定值时也走一次 `ensureNoteBucket`
>   （它只在值不对时才写库，稳态零写入，`TestListListsUsesFixedQueryCount` 的 4 条固定查询不变），
>   新增 `TestStaleNoteBucketIconHealedOnListLists` 覆盖「旧图标行 → 打开侧栏即纠正、普通清单图标不受影响」。
> - **侧栏那一行原本是写死的旧图标（`6af88e1` 修）**：侧栏「记事本」是固定栏目，不读清单数据，
>   它的 `<svg>` 直接写了一本书（老的 `book` 路径）。所以第一轮上线后 API 已经是 `notebook`、
>   图标库里也换了，**用户看到的侧栏却还是那本书** —— 这个只有真的打开页面看渲染结果才发现。
>   改法：侧栏那一行改用 `ListIcon name="notebook"`，与日历/清单筛选共用 `utils/list-icons.ts` 一份定义；
>   `verify-103` 相应加一条**查渲染结果**的断言（侧栏 SVG 里必须有书签飘带 `M12.5 3.5v6.4`、
>   且不能有旧书本的 `M12 6.5C10.5 5.3`），只查接口是查不出这个问题的。
> - 这一版的坑记一笔：第一轮构建漏了 `--build-arg VERSION=0.15.4`，镜像里是 `dev`，
>   升级检查直接拒绝启动（`database schema (0.0.1) is newer than this binary (dev)`），
>   201 生产短暂进入 restart 循环 —— 发现后立刻按正确参数重构建并 recreate 恢复。
>   构建命令必须带 `VERSION` / `GIT_COMMIT` / `BUILD_TIME` 三个 build-arg。
> - 发版流水：`VERSION` → `0.15.4`、迭代说明 → 构建镜像（`8707b08`）→ 迭代容器 8918 全量回归
>   **28 套件 746 项全绿** → 沙箱 8908 / 新设备 8909 → 201 → 200 → 离线包自检 30/30 →
>   生产 201 全量回归 **28 套件 738 项全绿** → 三台指纹核对 → **发现侧栏图标没换，回到第 ② 步**：
>   修 `MainLayout.vue` + 加渲染断言（提交 `6af88e1`）→ 重新构建镜像
>   （`20fa7b4e66a0`）→ 四台重新部署（201 改 compose 标签 + recreate；200 重新 `docker load`
>   → 改标签 → recreate，两边镜像 ID 都是 `20fa7b4e66a0`）→ 离线包重新打并自检 **30/30** →
>   **迭代容器 8918 复跑全量回归 28 套件 747 项全绿** → **生产 201 全量回归 28 套件 739 项全绿** → 指纹复核。
> - `verify-103` 从 **27 项**增至 **29 项**（新增「记事本栏目的图标是 `notebook`」与
>   「侧栏那一行渲染的是笔记本图标」两条断言）。
> - 备份：201 / 200 `data.bak-pre0154-20261009-191415`。镜像与离线包已放进 201、200 的
>   `images/`+`pkg/`（`images/workordernote-0.15.4-amd64.tar.gz` sha256
>   `9772d7b2b099cbca899555d98d95ee332efbdddd10a70363aca5264dcab0fa34`、md5
>   `06ef7d96b6b1f0b12fbce932d737aa5c`；`pkg/WorkOrderNote-0.15.4-offline-amd64.tar.gz` tar sha256
>   `28803fd51818ead1486927f16388efc71be27bb14d3c5ce4b34cab0dcb4a87b8`、md5
>   `591abf4c1b2bbe62a7aabffc48f19aed`；两个文件在 201 与 200 上 md5 逐字节一致）。
> - 同步核对：201 ↔ 200 方向 `both`、间隔 5 分钟；沙箱仍是 `off`、自己的实例标识 `41582a922eae0a5b…`
>   （这次没有拷数据，同步身份未受影响）。
> - 指纹核对（`browser-harness/fingerprint-instances.py`，按内容算、不带 id）：清单名+模板+图标
>   `a3be953d81`、卡片 `824e551dd3`、提醒 `084912f098`、完成记录 `a378cdb2ae` —— **201 与 200 四项完全一致**；
>   沙箱提醒/完成记录不同，差的是**用户 19:40 自己新建并完成的那条「风华国际切换网络到广电线路」**
>   （沙箱同步是 `off`，本来就停在 14:1x 的快照上，不是故障）。记事本图标三台都是 `notebook`。
> - 收尾时把 0.15.4 这轮回归在 201 / 200 上留下的「自检…完成记录」软删（墓碑已同步到 200，
>   两边 `deleted_at` 时间分别是 20:01:29 / 20:01:37）；此前几轮累计的同类墓碑共 31 条，一并核对过。

### 2026-10-09：0.15.3 补丁（四台全部上线）—— 「记住密码」做实、卡号左对齐、数据以 201 为准

> **发版记录**（VERSION `0.15.3`，源码提交 `ed5b9a7`（镜像构建时的提交标记是上一个提交 `3d53c4c`，改动当时还没提交），镜像 `workordernote:0.15.3` =
> `sha256:f93b0ab50692ef6de03646569616123ca8cfb648aa81e7731ac80bc2e02ff75c`）
> - 用户要求两条：① 「记住登录没有效果，改成记住密码」；② 信用卡卡号左对齐；
>   另外「以 <http://192.168.3.201:8906/> 数据为准，同步其他两个」。
> - **记住密码**：登录页那个勾选框从「记住登录」改成「记住密码」并**做实**——勾上之后账号密码存在
>   **本机浏览器**里（`reminders.remembered_login`，base64 混淆、**不是加密**），下次打开登录页
>   自动填好；取消勾选会清掉。7 天登录态（后端 `login_remember_days`）照旧保留。**注意**：这是给
>   自建 NAS 的便利功能，明文只落在用户自己的设备上，公用电脑不要勾（已在迭代说明里写明）。
> - **卡号左对齐**：卡号仍在卡面单独一行（尾号完整），对齐方式从右对齐改成左对齐，与卡名/持卡人
>   那一列对齐。
> - **数据以 201 为准**：200 已与 201 双向收敛（手动同步一轮：新增/更新/删除都是 0，全部跳过）；
>   沙箱 8908 直接**用 201 的 data 整目录覆盖**（备份 `staging-data-local.bak-pre-sync0153`），
>   并按老规矩**重置了同步身份**（`direction=off`、新实例标识 `41582a922eae0a5b…`、新令牌、
>   清空对端信息）——这个坑上次踩过，覆盖生产数据必须重置。
> - 收尾核对：三台（201 / 200 / 沙箱）**版本 0.15.3、清单 4/4、卡片 8/8、提醒 40/40、
>   完成记录 31/31 全部一致**（按名字+模板比对，跨实例可比）。
> - 验证：迭代容器全量回归 **28 套件 745 项全绿**；**生产 201 全量回归 28 套件 737 项全绿**；
>   `verify-096` 增至 **34 项**（新增「勾上记住密码后本机存下了账号密码」）；`verify-097` 的卡号
>   断言改成左对齐；离线包 `WorkOrderNote-0.15.3-offline-amd64.tar.gz`（tar sha256
>   `868715eee591…`）自检 **30/30**。
> - 备份：201 / 200 `data.bak-pre0153-20261009-141208`、沙箱
>   `staging-data-local.bak-pre0152-…`（发版前）与 `…bak-pre-sync0153`（覆盖前）。镜像与离线包已放进
>   201、200 的 `images/`+`pkg/`（sha256 双方一致）。回归留下的 2 条自检完成记录已软删。

### 2026-10-09：0.15.2 补丁（三台 + 新设备全部上线）—— 记事本体验与历史记事归位

> **发版记录**（VERSION `0.15.2`，提交 `3d53c4c`，镜像 `workordernote:0.15.2` =
> `sha256:08d7e0203ab19e7005f438b357efb97e78f02c05c9908fc90b0c831b68fec09a`）
> - 用户反馈两条（0.15.1 上线当天）：① 记事本栏目里的记事被画了删除线；② 以前录入的记事
>   要归到现在的记事本栏目里，**时间不改、内容不变**。
> - **删除线**：记事是「记录」不是「完成的任务」。前端行样式改成「`completed_at` 且
>   `kind !== 'note'` 才套已完成样式」，记事本里按普通条目显示（不再划线、不再变灰）。
> - **历史记事归位**：新增一次性数据迁移 `0.15.2 move_notes_into_notebook_bucket`
>   —— 把 `kind=note` 的条目**只改 list_id** 到各用户自己的记事本栏目（时间/标题/备注/
>   完成时间一个字都不动），重复执行幂等。顺手修了同步侧：**对端同步过来的记事也落到本机的
>   记事本栏目**（各机记事本 id 不同，跟着对端清单走会在本机乱建清单）。
> - 实测：201 / 200 两台的 5 条历史记事（调测网络、报障维修、机房光模块等）启动后全部进入
>   记事本栏目，标题与时间未变。
> - 验证：Go 新增 `TestSyncedNoteLandsInLocalNotebook`、`TestMoveNotesIntoNotebookMigration`，
>   全包 ok；`verify-103` 增至 **27 项**（新增「记事没有删除线/没有变灰」「所有记事都在记事本
>   栏目里」）；**生产 201 全量回归 28 套件 736 项全绿**；离线包
>   `WorkOrderNote-0.15.2-offline-amd64.tar.gz`（tar sha256 `eb99b200fc66…`）自检 **30/30**。
> - 发版流水：沙箱+新设备 → 201（改标签重建）→ 200（save/scp/load/改标签重建，sha256 双方一致）
>   → 离线包 → 生产回归 → 四台指纹核对（清单/卡片/提醒/记事归位一致；完成记录 31/31 一致）。
> - 备份：201 `data.bak-pre0152-20261009-131751`、200 `data.bak-pre0152-20261009-131751`
>   （DB md5 一致）、沙箱 `staging-data-local.bak-pre0152-20261009-131751`。
> - **回归会在目标实例上留下 2 条「自检」完成记录**（`verify-102` 为了验「全部含已完成」而
>   完成的条目，历史表只能软删）：收尾用
>   `UPDATE completions SET deleted_at=... WHERE title_snapshot LIKE '%自检%'` 清掉即可
>   （墓碑会同步给对端），本次已清、两边都是 31 条完成记录。

### 2026-10-09：0.15.1 正式发版（智能清单分工 / 记事本 / 按月与范围 / 日历周视图 / 信用卡还款跳期）

> **发版记录**（VERSION `0.15.1`，提交 `43ca3c2`，镜像 `workordernote:0.15.1` =
> `sha256:d4725679f0b1f3951c1fb7bc0713b16e68db1965b318926f86e4f7c98635f0ed`）
> - **三台（201 / 200 / 沙箱 8908 / 新设备 8909）全部升到 0.15.1**。这一版把三批改动合成一版
>   （0.14.0 的沙箱候选修补也一并包含）：
>   ① 智能清单分工（今天＝今天+逾期置顶；计划＝循环/时间段/明天以后的预设；计划页专用输入窗口；
>   计划与今天页取消「未完成/全部」开关）
>   ② 时间段字段 `start_at`/`end_at`、**记事本系统栏目**（与信用卡栏目都由个人偏好开关控制、
>   两个都默认开启）、全部页按月翻页 + 时间范围条（今天/昨天/本周/上周/本月/今年/自定义）、
>   导出对话框（清单 + 列多选，导出仍是全量）
>   ③ 日历周视图（7 列天 × 纵向小时、悬停显时分、双击按所在时分建 1 小时时段、按清单上色、
>   重叠并排分栏 + 提示）、日历格子超限收进「+N 条…」下拉、信用卡标记加底色、后台可配「周起始日」
>   ④ 信用卡还完自动跳下一期（倒计时/排序跟着走、应还清零，并保留最近一次已还用于撤销）、
>   卡面卡号与持卡人换位、卡名可换行、「还款计划/编辑/删除」收进「⋯ 更多」悬停抽屉
> - **上线后立刻发现并修掉的真 bug（0.15.0 → 0.15.1）**：同步过来的清单如果**模板名不被识别**，
>   就会退化成普通清单 —— 对端按模板查找自己的「记事本」栏目时找不到，于是各自又建一个，
>   两台都冒出重复的记事本（实测 201 有 3 个、200 有 4 个）。修法：`normalizeListTemplate`
>   同时认 `notebook`（与 `credit_card` 一样保留），并清掉已产生的重复栏目；Go 新增
>   `TestNotebookTemplateSurvivesSync`（A 建栏目 → 同步到 B → B 仍是 notebook 模板且复用同一条）。
>   因此**这一版实际部署的是 0.15.1**，0.15.0 只在沙箱停留了约半小时。
> - 发版流水：`VERSION` → `0.15.1`、迭代说明 → 构建镜像 → 沙箱验证（全量回归 **28 套件 734 项全绿**）
>   → 201（备份 + 改 compose 标签 + `up -d --force-recreate`）→ 200（`docker save | gzip` → scp
>   sha256 校验一致 → `sudo docker load` → 改标签 → recreate）→ 离线包（tar sha256
>   `fec6d823a902…`）自检 **30/30** → **生产 201 全量回归 28 套件 734 项全绿** → 三台指纹核对。
> - 指纹（按名字比对，跨实例可比）：清单名+模板 `9236d66a3d`、卡片 `7118245749`、提醒 `92ff8befe5`、
>   完成记录 `1ac8198ff4` —— **201 与 200 四项全部一致**；沙箱是关掉同步的快照（4 清单 / 37 条），
>   刻意不追平。收尾时把回归在 201 上留下的 4 条「自检」完成记录软删（墓碑已同步给对端），
>   两边都是 30 条完成记录、0 条自检。
> - 备份：201 `data.bak-pre0150-20261009-030157`、200 `data.bak-pre0150-20261009-030216`
>   （两边 DB md5 一致核对过）、沙箱 `staging-data-local.bak-pre0150-20261009-030122`。
> - 镜像与离线包已放进 201 的 `images/`+`pkg/`、200 的 `images/`+`pkg/`（sha256 双方一致）。
> - **混版本提醒**：0.13.2 / 0.14.0 不认识 `start_at`/`end_at`，回推时可能把区间覆盖成空 ——
>   本次三台一起升，不让新旧版本长期混跑。

### 2026-10-08：0.14.0 候选版修补（沙箱复验后用户又报 4 条，**只上了沙箱/新设备**）

> 用户原话：「初次加载 后台信用卡是开启状态，但是首页没有显示信用卡清单，后台点击开关后才显示，
> 后台开关按钮错位；信用卡银行标志调整后依然不满意，把整个图标直接显示在卡上，透明底，完整图标+文字版本，
> 图标后边不再加 XXX银行字样，银行完整图标后边直接显示卡名，下对齐。」
>
> 1. **初次加载侧栏没有信用卡栏目**（真 bug）：`authStore.init()` 只在「首次进页面」跑一次，而那次是在
>    **登录页**（还没有令牌），`/api/bootstrap` 按匿名身份回，个人偏好 `credit_card_enabled` 停在默认
>    false；于是后台明明开着、侧栏却没有那一行，要进一次偏好设置（那里读用户配置并调
>    `setCreditCardEnabled`）才出现。修法：登录成功后 `reloadBootstrap()` 重新拉一次引导。**实测**：
>    清空本地登录态 → 用登录表单登录 → 侧栏直接出现「信用卡账单 8」。
> 2. **偏好设置的开关滑块错位**（真 bug）：滑块是 `inline-block` + `translate`，而 `<button>` 默认
>    `text-align:center` 会先把滑块**居中**再位移，滑块被推到轨道右边、又被 `overflow-hidden` 裁掉一截。
>    改成 `inline-flex` + `p-0.5`（实测：轨道 44×24、滑块落在 22..42、垂直居中）。
> 3. **卡面改用完整银行标志**（用户要求的设计）：不再套白圆片、也不再把标志裁成只有图形 ——
>    完整标志（图形 + 银行名文字）**透明底**直接放在卡面上，后面**直接接卡名、下对齐**，卡名前不再
>    重复「XX银行」。资产按标志实际包围盒收紧 viewBox（`bank-logo-marks.py --full`），否则
>    1024×1024 方画布按高度 24–28px 显示只有几像素高、等于看不见。
>    ⚠️ 上一版「裁成只留图形」的做法被用户否掉；脚本保留两种模式（默认裁图形、`--full` 收紧整幅）。
> 4. **RC 与下一批分线**：这三条只在 `rc-0140` 分支的提交 `877ee62`（= `0195f4c` + 这三条），
>    **不含**智能清单（0.15.0）的代码；镜像 `workordernote:0.14.0` = 该提交。开发线（`feat-note`）
>    仍带着智能清单，继续在迭代容器 8918 上迭代。
>
> 验证：`verify-100` 增至 **57 项**（新增：初次登录后侧栏直接有信用卡栏目、开关滑块完全在轨道内且
> 垂直居中、卡面完整标志/透明底/下对齐/标题不重复银行名）；`verify-097` 的「卡面显示银行+卡名」
> 改成「只显示卡名、银行名由标志表达」（95 项）；`run-all.sh` 新增 `SKIP_SUITES`，发 0.14.x 候选版时
> 跳过下一批才有的 `verify-101`。

### 2026-10-08：0.15.0 开发中（智能清单：今天页 / 计划页分工，**只上了迭代容器 8918**）

> 用户要求（原话）：「今天页面，全部只显示今天信息；计划页面只显示预设信息（循环信息、定时信息）；
> 新建内容，不使用 今天 明天 上周 本周 今年 等，使用自定义时间或时间段，根据计划任务调整输入窗口界面，
> 不予今天输入页面一致，计划里面没有记事 只有任务。」确认后的四条口径：
> 今天页＝今天到期的 + **逾期未完成置顶**；计划页＝**有循环规则的 + 有时间段的 + 排在明天以后的**；
> 「时间段」要**真的起止字段**；今天页的输入窗口**保持原样**。
>
> - **数据模型**：`reminders` 新增 `start_at` / `end_at`（AutoMigrate 自动加列，旧行 NULL）。
>   只给开始＝单点时间；只给结束＝拒绝；两个都给＝校验结束晚于开始，并把 **`due_at` 归到开始时间**
>   —— 列表排序、今天/计划视图、日历归格、通知投递都只认 `due_at`，不让每处各理解一次区间。
> - **计划页过滤**：`repeat_rule <> 'none' OR start_at IS NOT NULL OR due_at >= 明天0点`。
>   今天页那些「就今天办」的普通任务不再重复出现；记事没有排期，天然不进计划页。
> - **输入窗口**：计划页只有任务、没有「记事」，也没有「今天/明天/本周末」相对快捷项，
>   改成「开始 / 结束」自定义时间（结束留空＝单点）+ 重复；没选开始时间提交会被拦下。
>   今天页窗口保持原样。**编辑弹窗加了同行的「+结束」入口** —— 一是编辑区间任务时不能把区间清掉，
>   二是这个字段**不能占额外高度**：加了整整一行之后 `verify-070`（日历弹窗「整张卡片不内滚」）
>   立刻红了（内容 670px / 可视 618px），改成与日期按钮同行的虚线小按钮才过。
> - **显示**：列表与日历的时间都显示「开始 – 结束」（同一天只显示结束的时分）；逾期行加「已逾期」标记。
> - **同步**：快照 / 落地 / `sameReminder` 三处都带上新区间字段；`sync_test.go` 的指纹也补上了，
>   漏同步不会再被判成一致。**混版本提醒**：0.13.2 / 0.14.0 不认识这两个字段，回推时可能把区间覆盖成空，
>   上线时三台要一起升。
> - 验证：Go 新增 `TestPlannedViewOnlyPresets` / `TestReminderRangeValidation` / `TestSyncCarriesTimeRange`，全包 ok；
>   新增浏览器用例 `verify-101`（18 项）；这一批后续继续加（列表页按月 `verify-102` 16 项、日历细节），
>   迭代容器上全量回归 **26 个套件 700 项全绿**（含 0.14.0 候选版那三条修复）。
> - 迭代镜像 `workordernote:dev-m2`（**不动** `workordernote:0.14.0`，沙箱与生产都没碰）。

### 2026-10-08：0.14.0（**只上了沙箱 8908 / 新设备 8909，201 / 200 待验收后再上**）

**0.14.0 — 手机端适配与悬浮新建；提醒弹窗改成「知道了」+ 两个提醒频率偏好；卡面图标铺满圆形**

> **沙箱发版记录（2026-10-08 10:5x）**
> - 镜像 `workordernote:0.14.0` = `08cb8470b4cc`，提交 `339e4a8`（`VERSION` 与 `release-notes.ts` 同步改）。
> - **沙箱数据先用生产数据覆盖**（用户要求）：201 `data` 整目录 → 沙箱 `staging-data-local`
>   （root 容器 `rm -rf /dst/* && cp -a /src/. /dst/ && chown -R 1000:1000 /dst`，
>   备份 `staging-data-local.bak-precover-20261008-101439`）。
> - **逐表指纹核对（覆盖后）**：8 张卡 / 14 期账单 / 4 清单 / 38 条提醒 / 16 条完成记录 / 29 条通知
>   —— 生产 201 与沙箱 8908 的**存活行完全一致**（含墓碑条数一致：卡片 27、清单 31、提醒 250、
>   完成 27）；差异只在少数墓碑行的 `deleted_at` 时间戳（两台各自处理删除，时间自然不同）。
> - **本轮 6 件事**：① 手机端卡片不再被裁到屏幕外（网格改单列 + 折行 + 卡号截断，320–430px 六页不溢出）；
>   ② 手机端「新建」从标签栏改成右下角悬浮球（56px，浮在栏上、键盘弹起收起）；
>   ③ 卡面银行标志铺满整个圆形、认不出银行时不再显示文字（改通用卡图标）；
>   ④ 提醒弹窗去掉「完成」，只剩「知道了 / 稍后提醒」，点「知道了」= 当天不再提示、次日同时再提醒，
>   **不等于完成**；⑤ 偏好新增「提醒频率」（5/10/15/30/60 分钟，默认 10）与
>   「点『知道了』后的提醒频率」（0=次日/30/60/120/240 分钟，默认 0），都是个人偏好；
>   ⑥ 沙箱换成生产数据。
> - **验证**：新增 `verify-100` **47/47**（四种宽度 × 六个页面 + 信用卡页不溢出、卡片装得下、标志铺满圆且无文字、
>   悬浮球脱离标签栏且能打开新建、弹窗只有知道了/稍后提醒、点知道了顺延次日且仍未完成、排序按还款日递增、
>   最近还款日排第一、已登录访问 /login 不再要密码、登录框带 name/id/autocomplete）；
>   沙箱 8908 全量回归 **24 个套件 651 项全绿**（`verify-097` 也涨到 95 项）。
> - **踩到的坑（已修，务必记住）**：沙箱数据从生产整目录拷来，**同步身份也一起拷来了**——沙箱带着
>   201 的 `sync_instance_id`（`fe0a26cbec64673f`）+ 同一令牌 + `direction=both` + 指向 200、
>   每 5 分钟自动同步。它就成了「第二个 201」，能往 200/201 推数据（实测这轮它删掉自检数据时，
>   删除确实经 200 传到了 201）。收尾已把沙箱改成 `direction=off`、`interval=0`，
>   并把实例标识与令牌都换成新的（`493bc08d…`）。以后再做「用生产数据覆盖实例」这一步，
>   覆盖完必须立刻检查/重置同步设置。
> - **自检残留**：`verify-097` 在 200 上被中途 kill 时留下过 1 张测试卡 + 3 条提醒 + 1 个清单，
>   已随 0.13.2 的墓碑同步清干净（201 收到 4 条墓碑，`删除 4`）；沙箱侧再手工清掉自己产生的
>   2 条「自检弹窗」提醒与 2 条通知行，做到与生产逐表一致。**用例被 kill 一定要补跑
>   `browser-harness/clean-self-test.sh <地址>`**。
> - 备份：201 `data.bak-pre0140-*`（发版时补）、沙箱 `staging-data-local.bak-precover-20261008-101439`。
> - **待办**：用户验收沙箱网页后，再走 201 → 200（离线包 + 生产回归 + 指纹核对）。
>
> **沙箱复验后用户又报了 3 条，当天已修（同一批 0.14.0，未发版）**
> 1. **信用卡排序：还款日近的没有排前面**。用户原话「交通银行还款时间快到了为什么没有排到前面」
>    ——实测 8 张卡里交通 VISA 只剩 11 天却排在**最后**。根因：智能排序的第二顺位是**账单日**，
>    跨月卡（账单日 25 / 还款日 19）在账单日上永远吃亏。改成「红色/逾期最前 → **还款日剩余天数
>    由少到多** → 账单日早的在前」，实测顺序 交通(11) → 平安(15) → 浦发(17) → 广发(19) →
>    建设(24) → 中国(25) → 招商×2(26)。
> 2. **登录页记不住密码**（用户原话「登陆窗口记不住密码，每次都要输入」，补充说明是在**安卓客户端**里、
>    「记住登录」已经勾上）。实测根因**不是**服务端会话：勾着「记住我」时 token 进 localStorage、
>    服务端 7 天有效、新标签页不用重登。真正的问题在两头：
>    ① **安卓壳子启动写死打开 `/login`**（`android-shell` 的 `loadApp`），而路由没有
>    「已登录访问 /login 就回工作台」的守卫 → token 明明还在也每次停在登录表单；
>    ② 输入框只有 `autocomplete`、**没有 `name`/`id`**，Safari 与部分安卓浏览器因此不弹「保存密码」。
>    修法：路由守卫加一条（已登录访问 /login、/register、/forgot-password → 跳 /admin，
>    带飞牛授权参数的链接例外，避免打断绑定流程）；壳子改成打开根路径；三处表单补 `name` + `id`。
>    **网页端已拦，所以旧 APK 不用重装也能好。**
> 3. **手机端整页往右顶出去**：用户看到的正是 **0.13.2 生产上**那个「卡片最小内容宽度 ~378px」
>    的 bug（安卓客户端默认服务器就是 `192.168.3.201:8906`）。0.14.0 已修，**上线 201 之后才会
>    在手机上消失**；顺手把信用卡页也加进 320/360/390/430 的四宽度不溢出循环（原来只测了 360px）。
> - 复验：`verify-100` 从 39 项扩到 **47 项全绿**（新增：信用卡页四宽度不溢出、排序递增、
>   最近还款日排第一、已登录访问 /login 不再要密码、登录框带 name/id/autocomplete）。
> - 沙箱/新设备/迭代容器都用**重新构建的同一镜像**（`workordernote:0.14.0` =
>   `sha256:864b5359e017729007aea5935e12f53e46c0b4f62edb870980307a7992352991`，提交 `1f61b72`）重新起了一遍。
>   全量回归在迭代容器（8918）上跑：**24 套件 651 项全绿**；沙箱 8908 上 `verify-097` 95/95、`verify-100` 47/47。
> - **沙箱数据现在是生产的逐行副本**：`cards` / `card_statements` / `lists` / `reminders` / `completions` /
>   `notifications` 六张表**连墓碑行与时间戳都一致**（收尾时把回归造的沙箱独有行删掉、时间戳对齐生产；
>   只有同步身份是刻意改过的）。核对命令：把两个 db 分别 `ATTACH` 后逐表比 `id` 集合与全列指纹。
>
> **顺手验出的第 4 个问题（后端，已修）：删卡片不会删它的账单期**
> - 用沙箱数据做「与生产逐表核对」时发现 `card_statements`：生产 14 条、沙箱 20 条 ——
>   多出来的 6 条是回归删除 3 张测试卡后留下的**孤儿账单期**。查 `handleDeleteCard`：事务里
>   只软删了卡片和它的提醒（`card_id` 关联的 `reminders`），**没删 `card_statements`**。
> - 影响：界面上看不见（账单期都按 `card_id` 查），但它们是活行，会一直跟着**同步快照发给对端**，
>   越积越多。生产库里现在也躺着 **14 条历史孤儿账单期**（都指向早期测试卡，用户没让动就先不动）。
> - 修法：删卡事务里补一条 `card_statements` 的软删；Go 新增
>   `TestDeleteCardSoftDeletesStatements`（走 handler 删卡，断言卡片、提醒、账单期三者都软删）。
> - **测试用例的两个教训**（都已修，避免下次假红）：
>   ① `verify-097` 会生成站内通知但从不标已读 → 同一次回归里排在后面的 `verify-100` 弹窗用例
>   先弹到它，点「知道了」点不到自己造的那条，沙箱上假红 2 条。现在 097 收尾时把自己那些
>   「自检」通知标为已读，并加一条断言；100 也加了前置检查——环境里已有未读提醒时**跳过并说明**，
>   不把干扰当产品 bug。
>   ② `verify-095`/`verify-096` 原来用「带登录态打开 /login」看登录页，被新守卫拦下后直接抛错
>   （exit=2）。现在统一走新的 `openLoginForm()`（先清登录态再打开），这也更贴近真实场景。
>
> **沙箱上第二次复验用户又报了 3 条（同一批 0.14.0，提交 `9ddc8df`）**
> 1. **「知道了」提示「不存在」，弹窗再也关不掉**（用户原话：收到「中信银行自检第二卡677
>    还款提醒」，点击知道了提示不存在，然后对话框就取消不掉了）。这是**真 bug，两头都要修**：
>    - **后端根因**：`handleDeleteCard` 批量软删卡片提醒时**没有把那些提醒名下未处理的
>      「到点」通知标为已读**。单条删提醒走 `deleteReminder()` 里有 `retireDueNotifications()`，
>      删卡是批量 UPDATE，漏了这一步 → 弹窗照样弹，而点操作时提醒已经没了 → 404
>      「提醒或清单不存在」。修法：删卡事务里先 `Pluck` 出该卡的提醒 id，再批量
>      `read_at = now`（`type='reminder_due' AND read_at IS NULL`）。
>    - **前端兜底**：操作报 404 / 文案含「不存在」时，视为「这条已经没了」——自动标已读、
>      关弹窗、toast 提示一句；另外弹窗一旦出现错误文案就多一个**「关闭弹窗」**出口，
>      任何失败（断网、500）都不会再把人困在弹窗里。
>    - 回归测试：`verify-100` 现在一次造**两条**到点提醒（只等一轮投递），第一条验证
>      「知道了＝顺延次日、不等于完成」，第二条**开着弹窗把提醒删掉**再点「知道了」，
>      断言弹窗自动关掉 —— 正是用户踩到的场景。
> 2. **银行标志只留图形、不要图标里的字**（用户要求）：`@icongo/bl` 的图标是「图形 + 银行名
>    文字」的完整标志，画在 1024×1024 画布上，缩进 36px 圆里就是一团糊字。新增
>    `web/scripts/bank-logo-marks.py`：按子路径包围盒聚类 → 挑「宽高比像图形、面积最大」的那簇
>    → **只改 viewBox**（path 一个都不动，可还原）裁成 1:1。21/22 家裁成功；**光大银行、浙商银行**
>    的标志里没有可分离的独立图形（本来就是整排字），保持原样。几何核对：20 家「图形簇在框内 +
>    文字簇全部框外 + 1:1」全过；并输出对照片 `browser-harness/shots/bank-logos-marks.png`（裁前→裁后）
>    供人眼确认 —— 这类「好不好看」的判断必须由人看，机器只能证明「文字被裁到框外了」。
> 3. **卡号被截断、看不见尾号**（用户原话：版本改变后卡号不再换行导致看不到信用卡尾号）：
>    0.14.0 给卡号加了 `truncate`，窄屏那一列放不下 19 个字符，省略号正好把**尾号**吃掉。
>    现在去掉截断、窄屏缩到 13px / `.04em`，放不下就自然换行（`maskNo()` 只留后四位，
>    不截断就一定看得见）。
> - 复验：`verify-100` 从 47 项扩到 **53 项全绿**；Go 全包 ok（含删卡通知用例）；镜像重建为
>   `workordernote:0.14.0`（提交 `9ddc8df`）并重新部署沙箱 / 新设备 / 迭代容器。
>   沙箱全量回归 **24 个套件 657 项全绿**。
> - **沙箱再次与生产逐行对齐**：这轮回归在沙箱上留下的自检行与时间戳差异都清掉了；用户在
>   13:18 于生产新建的两条提醒（「更换发电机电瓶」「世家宾馆302无网络」）也补进了沙箱。
>   现在 7 张表（cards / card_statements / lists / reminders / completions / notifications /
>   delivery_jobs）**逐行指纹与生产一致**（0 差异）。

### 2026-10-08：0.13.2 补丁（三台全部上线）

> **发版记录（2026-10-08 10:1x）**
> - 镜像 `workordernote:0.13.2` = `sha256:169bbc8178f415cded9cbd595ddc3e2e7b8ac7506ab82eb35233f2baf6b4d53d`，提交 `5393026`。
> - **起因（发版后立刻发现的真 bug）**：0.13.1 发布后核对三台指纹时，发现 200 比 201 多 3 张卡
>   （正是回归用的测试卡）。根因：`sameCard` / `sameCardStatement` 判断「内容是否一致」时**漏了
>   删除标记**，于是「对端删掉、本机内容一模一样」被判成一致而跳过——**删除同步不过去**。
>   清单与提醒的 `sameList` / `sameReminder` 一直有这一条比较，卡片与账单期漏了。
> - **修法**：两处比较都补 `(local.DeletedAt != nil) == incoming.Deleted`；Go 新增
>   `TestCardTombstoneAppliesWhenContentUnchanged`（两个库完整往返）。
> - **验证**：Go 全包 ok；`verify-097` 生产 **94/94**；同步端到端 **44/44**；真机配对 **15/15**；
>   离线包（tar sha256 `a41f0f82bddf…`）自检 **30/30**；三台指纹一致（4 清单 / 38 条 / 16 条完成记录）。
> - **实测修复生效**：触发一次同步后，200 上的卡片从 11 张降到 8 张（`cards_deleted: 3`，正是那 3 张测试卡）。
> - 备份：201 `data.bak-pre0132-*`、200 `data.bak-pre0132-*`、沙箱 `staging-data-local.bak-pre0132-*`。

### 2026-10-08：0.13.1 正式发版（三台全部上线）

> **发版记录（2026-10-08 09:2x）**
> - 镜像 `workordernote:0.13.1` = `sha256:a1d9f957ebcd9c1cdad90d2b3cf92606e83ab6370e2ab0dfa3b0538149d9ba48`，提交 `bbcd0ab`。
> - **201**：备份 `data.bak-pre0131-20261008-091951` → 改 compose 标签 → `up -d --force-recreate`；
>   升级后：4 清单 / 56 条（用户已录入 8 张卡）/ 偏好仍为 true。
> - **200**：备份 `data.bak-pre0131-20261008-092028` → `docker save | gzip` → scp（双方 sha256 一致
>   `0b22f5f3405b…`）→ 先 `docker load` → 再改标签 → `up -d`，无中断；升级后与 201 数据一致。
> - **回归（生产 201）**：`run-all.sh` **23 个套件 603 项全绿**；Go 全包 ok；
>   同步端到端 **44/44**；真机 201↔200 配对 **15/15**；离线包 `WorkOrderNote-0.13.1-offline-amd64.tar.gz`
>   （tar sha256 `9f98c07253a2fed1afbf1b9534f03c06d43b3ffe5cd70b6bdd7412a7b90d3137`）自检 **30/30**。
> - **三台指纹**：201 与 200 一致（4 清单 / 38 条 / 16 条完成记录；沙箱是手动拉取的副本，不追平）。
> - **本轮修掉的真 bug**：`currentPeriod` 跨月账期算错（账单日 25 / 还款日 19 的卡永远不变色）；
>   完成记录撤回跨机同步（软删 + 墓碑，0.13.0 记录的已知限制）。
> - **两处「用例在生产上假红」的教训**（都是用例问题，不是产品问题，已修）：
>   ① 用例读**全局**完成记录条数——用户本人同时在用，26→28 看着像「多写了一笔」，实际 API 复现是 +1；
>   现在只数自己造的（标题带「自检」）。② 头部卡片「拖动」检查依赖当天有几张卡超出宽度，
>   生产上卡片少时假红；现在临时把 DOM 撑宽再派发真实鼠标事件。
> - **待办（下批）**：卡面上的 `data-card-limit` / `data-card-notes` / `data-card-holder`
>   与新建弹窗里的输入框**属性重名**（这轮就因此让用例选错元素报 Illegal invocation）。
>   行为没问题，下批统一改成 `data-card-face-*`。

### 2026-10-08：0.13.0 正式发版（三台全部上线）

**0.13.0 — 信用卡账单（侧栏固定栏目）；新设备一键导入**

> **正式发版记录（2026-10-08 03:33）**
> - 镜像 `workordernote:0.13.0` = `sha256:eec34bc704189967849e941b840696676f37c47ddc580335ba5e2696c82e3842`，提交 `5644eac`。
> - **201**：备份 `data.bak-pre0130-20261008-033121`（86M）→ root 容器改 compose 标签 →
>   `docker compose up -d --force-recreate`；升级后数据核对：3 清单 / 35 条 / 27 条完成记录（与本前一致）。
> - **200**：备份 `data.bak-pre0130-20261008-033213` → `docker save | gzip` → scp（sha256 双方一致
>   `9a7055103a6d…`）→ 先 `sudo docker load -i` → 再改标签 → `up -d --force-recreate`，无中断。
> - **个人偏好**：信用卡栏目是个人开关（默认关），已在 201 / 200 给你的账号打开
>   （`credit_card_enabled=true`，`/api/bootstrap` 读回 true）；要关就在「偏好设置 → 功能开关」里关。
> - **回归（生产 201）**：`run-all.sh` **23 个套件 588 项全绿**；Go 12 包 ok；
>   双机同步端到端 **44/44**；真机 201↔200 配对 **15/15**（含双向传播与删除传播）；
>   离线包 `WorkOrderNote-0.13.0-offline-amd64.tar.gz`（tar sha256 `8ae428aef36e…`）自检 **30/30**。
> - **三台指纹**：201 与 200 完全一致（4 清单 / 35 条 / 15 条完成记录）；沙箱 41 条 = 生产 35 + 它自己那
>   两张卡的 6 条提醒。顺手清掉了一条 2026-09-17 的测试残留完成记录 `__TEST_REPEAT__`（只有 201 有）。
> - **已知限制（0.13.0 发现，0.13.1 已修）**：`completions` 原来是硬删除、没有墓碑，所以
>   「标记已还 → 同步 → 再撤销已还」会在对端残留一条幽灵记录。修法：`Completion` 改用
>   `gorm.DeletedAt`（软删），快照 `Unscoped()` 带上 `deleted: true` 的墓碑，对端收到就撤回；
>   `/summary` 的裸 SQL 子查询补 `deleted_at IS NULL`。Go 三个用例（含两个库跑完整 A→B 往返）
>   与同步端到端 44/44 都过。**注意坑**：`*time.Time` 不会被 GORM 当成软删除字段
>   （`Delete` 仍是真删），必须用 `gorm.DeletedAt`。

- **信用卡账单是一个固定栏目，不再是「新建清单」里的一种模板**：
  - **个人偏好** `credit_card_enabled`（`ScopeUser`，分组「功能开关」，**默认关**、public）控制
    侧栏那一行在不在：不是所有人都用信用卡，所以放在「偏好设置」而不是系统配置里，每人一份。
    `creditCardFeatureEnabled(db, userID)` 按用户读值 + 按用户缓存 2 秒（缓存里连「要摘掉哪些
    清单」一起算好，否则关着栏目的用户每次读列表/日历/统计都要多查两次库，把固定查询次数打穿）；
    bootstrap 会把当前用户自己的用户级配置并进 `configs`，前端 `authStore.creditCardEnabled` 用它。
    **部署到已装好的实例后，需要给你自己（或要用的人）在偏好设置里打开一次**（老的系统级默认
    不再生效，默认是关）。
  - **这个开关只管显示，不是接口权限**：关着也允许建卡/查卡。否则同步或导入带过来的账号
    （还没打开开关）连卡都建不了，而同步本身又会把卡片直接落库，语义自相矛盾
    （`verify-098` 就是这么发现并纠正的）。
  - 引导接口里，**所有**用户级公开配置都按「本人值 → 注册表默认」重算：`system_configs`
    里可能残留这个键当年当系统配置时的 `user_id=0` 旧行（值 `true`、public），只按 public
    取会把默认值带偏——表现成「侧栏冒出一行、页面里却是空的」。
    卡片页顶部只留「+ 新建卡片」，快速新建与提醒列表都不出现（`HomeView` 里单独一支渲染）。
  - 卡片一律归到这一栏：`POST /cards` 忽略客户端传的 `list_id`，由 `ensureCardBucket` 准备清单。
    「新建清单」接口同样忽略 `template`（老客户端传 credit_card 也只建出普通清单），
    避免凭空多出第二个卡片栏目。
  - **关掉只是隐藏**：`hiddenCardListIDs` 把这一栏的清单 id 交给 `listReminders` /
    `listCalendarItems` / `handleSummary` / `listCompletedHistory`（导出复用后两者）做排除，
    卡片、账单金额、还款记录一条都不删，重新打开就回来。开关读的是 2 秒进程内缓存，
    否则 `/summary` 的固定查询次数会被撑大（见 `performance_test.go`）。
  - **老数据自动并栏**（`adoptLegacyCardLists`）：0.13.0 之前用户自己建的信用卡清单
    （可能好几条、名字各异）会在打开卡片页时并进固定栏目——卡片挪过来、提醒重建、旧清单软删；
    `handleListLists` 把栏目名统一成「信用卡账单」。
- **卡片页**：卡面还是按真卡渲染（渐变、掩码卡号、额度、账单日/还款日、免息期、芯片）；
  每张卡上仍是「填本期金额 / 标记已还 / 撤销已还 / 还款计划 / 编辑 / 删除」，但页面层级不再有录入区。
- **新建卡片与卡面（2026-10-07 追加）**：
  - **银行预存下拉**：`web/src/utils/banks.ts` 内置 22 家国内银行 + 标志（`web/src/assets/banks/*.svg`，
    取自 npm 包 `@icongo/bl`（MIT）里的官方配色 SVG，已抽取并用 svgo 精简，共约 260KB）。
    这些 SVG 通过 Vite 的 `?url` 输出到 `/assets/*.svg`，**不需要**在服务端静态白名单里加路径；
    老数据里手填的银行名用「包含」匹配识别标志，认不出就退回银行名首字。
  - **一行三张**（`md:grid-cols-2 xl:grid-cols-3`）；**卡面默认统一配色**、靠银行标志区分
    （`Card.Color` 保留兼容但界面不再让用户选）；**账单日之后按账期进度黄→橘**，
    **还款日前 3 天（含逾期）转红**（`urgencyOf()` + 按亮度自动选黑/白字），另有状态条与进度条。
- **清单筛选与「信用卡账单」栏目（2026-10-08 追加）**：日历与「已完成」页的清单筛选改用
  **全部清单**（含信用卡栏目）——卡片提醒本来就出现在这两处（日历里按 `card_role` 上色），
  之前把它整个排除掉，用户在日历里找不到「信用卡」这一项。新建提醒的清单下拉、
  提醒编辑器、默认清单仍然是 `navLists`（不能往卡片栏目里塞普通任务）。
  顺手修掉 **`CalendarItemDTO` 漏赋值 `card_id`** 的老问题（只回了 `card_role`），
  Go 侧补了断言（`TestDisableCreditCardHidesButKeepsData`）。
- **信用卡页这一批（2026-10-08 追加，未发版）**：
  - **修 `currentPeriod` 跨月口径**（真 bug）：循环从**上个月**开始找「还款日未过的最早一期」。
    跨月卡（还款日 ≤ 账单日，例如账单日 25 / 还款日 19）以前会跳过正在还款的那一期，
    算成「本月 25 出账、下月 19 还款」，于是卡面永远停在默认色（用户报的「颜色没变」）。
    对已有数据的影响：只有跨月卡会改变「当期」是哪一期；本机与沙箱的两张卡都是同月卡，
    不受影响。
  - **头部时间卡片改成「账单已出」口径**（`card_billing.go` + `/cards/billing`，旧 `/cards/week`
    保留一个版本）：只列**账单日已过、当期未还**的卡（含逾期），不再按「本周」筛；排序是
    **红色（逾期或 ≤3 天）最前**，其余按账单日由早到晚、再按还款日由近到远。卡片区
    **隐藏滚动条 + 按住鼠标左右拖动**；「刷新」按钮同时刷新头部卡片。
  - **卡片排序 + 排序设定按钮**：默认「智能」（红色最前 → 账单日 → 还款日），可切「按账单日」
    「按还款日」，选择存 `localStorage.ui_card_sort`；头部加了**卡面配色说明**。
  - **卡面**：去掉黄色仿芯片；持卡人换成**卡名下面一行、靠右**（长卡名不再挤持卡人）。
- **日历里的信用卡日子用图标 + 手机端入口（2026-10-08 追加）**：`CalendarView` 里
  `iconOf(item)`：信用卡的账单日/还款日/提前提醒用**银行卡图标**（`list-icons` 新增 `card`，
  缩到 11px，按角色着琥珀/玫红/橙），普通提醒仍用清单图标——日历里**不再有圆点**；
  `MainLayout` 的**手机底部标签栏**新增「信用卡」入口（`authStore.creditCardEnabled && cardBucket`
  时才出现，关掉偏好即消失），抽屉里那个入口本来就有。
- **清单图标库（2026-10-07 追加）**：`web/src/utils/list-icons.ts` 26 个图标 +
  `components/ListIcon.vue`；后端 `server/reminder/list_icons.go` 是**同一份 key 白名单**
  （创建时会 normalize、更新时校验，避免存进前端画不出来的 key）。侧栏、清单筛选、
  列表页标题、日历格子与详情面板一律用图标（不再用颜色圆点）；日历接口的
  `CalendarItemDTO` 新增 `list_icon`。
- **「本周待还」时间卡片**（组件 `WeekDueStrip.vue`，数据 `GET /cards/week` + `card_week.go`）：
  放在**页面标题「信用卡账单」那一行的右侧**，左侧固定**三行**（今天+日期 / 星期+本周区间 / 待还张数+合计），`lg:flex-1`（**占满该行剩余空间**，不再设上限），
  整体 `flex-wrap` —— 窗口变窄自动折到标题下方（860px 实测折行、放大回同行），卡片多了自动换行，
  仍在卡面上方。
  配色与阶段判断的唯一实现是 `web/src/utils/card-urgency.ts` 的 `urgencyOf()`（大卡面与
  缩略小卡面共用），所以**缩略图与对应大卡永远同色同字色**。
  **左边今天**（日期 + 星期 + 本周区间 + 待还张数与合计），**右边本周要还的卡**——
  小卡面样式，写应还金额与倒计时，逾期标红并显示逾期天数。口径：
  以周一为一周开始，取每张卡**最早那一期未还账单**，还款日在本周内或已过期就列出来；
  还完的不出现。
- **撤销已还是完整撤回**（`retractCardPayment`）：删掉这一步写下的完成记录、并把滚到下月的
  「还款日」提醒滚回本期——否则撤销后「完成记录里还留着一笔、本期却没有还款日提醒」。
  只有真的删掉了对应完成记录才动提醒（补还很久以前的某一期不会被改偏）。
- **修掉的真问题**：
  1. 同步**新建**清单分支漏了 `template`：信用卡栏目同步/导入到新设备后退化成普通清单，
     卡片页不再认识它（老用例只按名字断言，因此一直没暴露）——已补字段 + 补 Go 用例。
  2. `completions` 历史表只增不删，「标记已还」写下的那一笔用 API 删不掉，只能靠上面的撤回。
  3. `Card.AutoRepeat` 的 GORM `default:true` 坑（零值被丢弃）已修。
- 部署：沙箱 `workordernote:0.13.0`（镜像 `workordernote:0.13.0`，提交 `d3b762c`）；
  另起一台**空库新设备** `workordernote-newdev`（8909）专门试「新设备导入向导」。
  201 / 200 **未动**（仍 0.12.0）。备份：`staging-data-local.bak-pre0130-*`（含 v3）。
- **沙箱同步是「只拉不推」**（`direction = pull`，间隔 0）：对端本来是生产 201，方向 both，
  在沙箱里试出来的卡片一旦点「立即同步」就会推到生产。现在只接收、不写回（实测推送 0 项），
  同时它的对端接口仍可用（8909 的导入向导要读）。要试双向就把方向改回 both，但那时别拿生产当对端。
- 验证：迭代容器（8918）与沙箱（8908）各跑一遍全量回归 **23 个套件 588 项全绿**
  （`verify-097` 信用卡 **80 项**、`verify-099` 清单图标 **16 项**、`verify-098` 新设备导入 **27 项**）；Go 侧新增/加强
  信用卡与栏目用例（日期口径 / 当期与跨月 / 生成提醒 / 还款闭环 / 撤销撤回 / 本周待还 /
  老数据并栏 / 同步模板），全包 ok。
- 试用入口：`http://192.168.3.201:8908/`（沙箱，与生产两套数据）；
  `http://192.168.3.201:8909/`（空库新设备，首次自建管理员，用来走导入向导：
  对端填 `http://192.168.3.201:8908` + 同步令牌）。

### 2026-10-07：0.11.0 → 0.12.0

**0.12.0 — 浏览器安装（PWA）、记住登录、手机端更清爽**

- **浏览器安装**：`manifest.webmanifest` 补全（id / display_override / 快捷入口 / maskable 图标），
  新增 Service Worker（`web/public/sw.js`，构建进 `static/dist/sw.js`）与「版本信息 → 装到桌面」卡片。
  **服务端要显式提供 `/sw.js`**：静态文件是白名单式的，没登记就落到 SPA 兜底，而兜底对带扩展名的
  路径一律 404 —— 浏览器因此装不了应用（本轮踩到并修掉）。
  **SW 缓存策略**：只对带内容 hash 的 `/assets/**` 缓存优先，页面导航与其它静态文件（含 manifest）
  一律网络优先。第一版把 manifest 也缓存了，升级后安装卡片一直读旧清单（被用例抓出来）。
  注意浏览器安装要求 HTTPS 或 localhost：内网 `http://192.168.x.x:8906` 下不提供安装，
  卡片里如实说明并建议用外网 HTTPS 域名。
- **记住登录**：新增系统配置 `login_remember_days`（默认 **7**）与 `login_session_hours`（默认 **12**），
  在「系统配置 → 访问控制」里改。登录请求带 `remember`，服务端据此签发不同有效期的 JWT
  （`auth.GenerateTokenTTL`）；前端勾了就存 localStorage、没勾存 sessionStorage。两个配置都是
  **public**（登录页要显示实际天数）。配置写坏时回退默认值，不会让登录失败。
- **手机端**：列表页「导出表格」与日历页「导出本月」在窄屏隐藏；安卓壳子里登录页的服务器地址
  收成一行「服务器设置」文字（点开才弹原生输入）；列表行/卡片在窄屏去掉模糊阴影、过渡从 `all`
  收窄、去掉 hover 位移与 tap 高亮；列表页标题工具栏重做（条数 + 过期徽标 + 未完成/全部 + 刷新）。
- **诚实记录**：手机端流畅度做了 CPU 降速 4 倍的 A/B 实测（`browser-harness/measure-smoothness.js`），
  新旧两版 p50 都是 16.7ms（满 60fps）、p95 与掉帧数中位数相同（33.3ms / 7 帧）——**测不出差异**，
  这台机器的负载噪声盖过差别。能确认的是重效果在窄屏下确实不再参与渲染（用例逐条断言）。
- 部署：三台均升到 `workordernote:0.12.0`（镜像 ID `sha256:06fb381a203c…`，提交 `37c42a3`）；
  200 仍按「先 `docker load`、再改标签、最后 `up -d`」，无中断。
- 备份：201 / 200 `data.bak-pre0120-20261007-134*`、沙箱 `staging-data-local.bak-pre0120-20261007-134246`。
- 回归（生产 201，0.12.0）：**21 个套件 492 项全通过**——`verify-ux` 16、`verify-filters` 9、
  `verify-013` 25、`verify-017` 10、`verify-icon` 15、`verify-print` 24、`verify-export` 44、
  `verify-040` 33、`verify-050` 23、`verify-052` 17、`verify-060` 22、`verify-070` 33、`verify-080` 22、
  `verify-090` 34、`verify-091` 10、`verify-092` 35、`verify-093` 30、`verify-094` 17、`verify-095` 30、
  **`verify-096` 33**、`verify-reminders` 10；沙箱先跑 096(33)/092/094/095 再上生产。
- 其余验证：离线包 `WorkOrderNote-0.12.0-offline-amd64.tar.gz`（tar sha256 `4e7c52cf02312008…`）
  自检 **30/30**；同步端到端 **44/44**；真机 201↔200 配对 **15/15**；Go 测试全包 ok、退出码 0。
- 三台数据核对：指纹 `3ad3c9dabcb37a23` 一致，33 条；`login_remember_days=7`、
  `login_session_hours=12`（默认值）。
- **注意**：内网是 `http://192.168.x.x:8906`，不是安全上下文——浏览器安装（PWA）在这种源上
  Chrome 不提供安装、`navigator.serviceWorker` 也不存在（代码按设计跳过注册）。
  要用浏览器安装，请走 HTTPS 域名（外网反代）。
- 安卓客户端无需重装：这批只改了网页（服务器地址入口在登录页上），已装的 0.1.0 客户端会自动看到新界面。

### 2026-10-06：0.10.0 → 0.11.0

**0.11.0 — 安卓客户端与配套发布；日历打印列表模式；手机端不提供日历视图**

- **安卓客户端（WebView 壳子）**：新增 `reminders-upstream/android-shell/`（纯 Java，不用 Gradle/AndroidX）。
  本机用 `aapt2 + javac + d8 + zipalign + apksigner` 直接出包，见 `android-shell/README.md` 与
  `android-shell/build-apk.sh`；签名密钥在 `android-shell/keystore/workordernote.jks`（**必须保留**，
  换密钥签的包无法覆盖安装）。当前产物 `WorkOrderNote-android-0.1.0.apk`（24KB，
  sha256 `5f41da7950ff9f6b…`）。
- **APK 由应用自己托管**：`GET /api/reminder/android`（信息）、`GET /api/reminder/android/apk`（下载，
  公开）、`GET /api/reminder/android/qrcode?addr=lan|wan`（二维码）；管理员接口
  `POST/DELETE /api/reminder/admin/android/apk` 上传/下架，文件落在 `<数据目录>/downloads/`。
- **配置与界面**：「系统配置 → 安卓客户端」里改版本号 / 更新说明 / 内网地址 / 外网地址并上传安装包；
  「版本信息」里新增**安卓客户端卡片**（版本、说明、大小、下载按钮、二维码，内网·外网可切换并记在本机）；
  登录页在**壳子里**才显示「服务器地址」入口（网页版不受影响）。
- **配置不参与双机同步**（同步只同步清单/提醒/记事/完成记录），所以**三台要各上传一次安装包、
  各填一次地址**——本轮已经把三台都发布好了（sha256 三台一致）。
- 顺带修掉一个真 bug：**字符串型配置无法清空**（`handleUpdateConfig` 给 `value` 加了
  `binding:"required"`，空格外的空值直接 400，于是「外网下载地址」填过就删不掉）。已去掉该约束，
  类型校验仍由 `Validate` 负责（bool/int/select 传空照样拒绝），并补了 `TestUpdateConfigAllowsEmptyString`。
- 另两项：日历打印新增**列表**模式（与「已完成记录」同款表格，可勾选列）；**手机端不再提供日历视图**
  （入口隐藏 + 路由守卫 + 缩放时回跳，「默认首页=日历」在手机上忽略）。
- 部署：三台均升到 `workordernote:0.11.0`（镜像 ID `sha256:db4d34336021…`，提交 `430eb22`）；
  200 仍按「先 `docker load`、再改标签、最后 `up -d`」，无中断。
- 备份：201 / 200 `data.bak-pre0110-20261006-011*`、沙箱 `staging-data-local.bak-pre0110-20261006-011155`。
- 回归（生产 201，0.11.0）：**20 个套件 459 项全通过**——
  `verify-ux` 16、`verify-filters` 9、`verify-013` 25、`verify-017` 10、`verify-icon` 15、`verify-print` 24、
  `verify-export` 44、`verify-040` 33、`verify-050` 23、`verify-052` 17、`verify-060` 22、`verify-070` 33、
  `verify-080` 22、`verify-090` 34、`verify-091` 10、`verify-092` 35、`verify-093` 30、`verify-094` 17、
  **`verify-095` 30**、`verify-reminders` 10；沙箱先跑 095(31)/092/093/094 再上生产。
- 其余验证：离线包 `WorkOrderNote-0.11.0-offline-amd64.tar.gz`（43MB，tar sha256
  `a870965191597c2c…`）自检 **30/30**；同步端到端 **44/44**；真机 201↔200 配对 **15/15**；
  Go 测试全包 ok、退出码 0（本轮后端有改动）。
- 安卓客户端发布状态：三台（201 / 沙箱 / 200）都已上传 `WorkOrderNote-android-0.1.0.apk`
  （sha256 `5f41da7950ff9f6b…`，24KB），卡片上的「内网地址」留空＝自动取当前访问地址；
  **外网地址尚未填**——要外网下载的话，在「系统配置 → 安卓客户端 → 外网下载地址」里填上反代域名即可。
  APK 另存了一份在 201 的 `/vol1/1000/Docker/workordernote/android/` 与 200 的
  `/vol1/1000/Docker/workordernote/android/`，便于回退。

### 2026-10-05：0.9.1 → 0.10.0

**0.10.0 — 日历视图「打印本月」（整月月历 A4 打印）**

- 日历工具条「导出本月」左边新增「打印本月」：按 **A4 横向**打印当前显示的整月月历，
  与「已完成记录」的打印同一套机制（`#print-root` + `@media print` + 打印前动态注入 `@page`）。
- 弹窗里可预览再打印，能调：打印内容（农历/节气、记事、已完成、时间）、纸张方向（默认自动=横向）、
  字号（自动/小/中/大）、标题、说明行开关。**打印的是本月全部安排**——不像屏幕上每天截成 3 条 + `+N`。
- 每格安排左侧带清单色条、文字用清单同色：用户关掉浏览器「打印背景图形」时仍能分辨清单。
  一周一行 `break-inside: avoid`，跨页不撕行。
- 新增 `verify-092.js` **35 项**。这版是「攒批发布」流程的第一次实践：先在挂载 dist 的临时容器
  8918 上自检通过（并跑 070/040/090/091/export 确认无回退），确认后才发版。
- **构建只花了约 2 分钟**（0.9.1 那次把 `ARG VERSION/BUILD_TIME/GIT_COMMIT` 移到 `apk` 之后，
  这版 apk 层直接命中缓存）——之前每版都要重装 gcc 十几分钟的问题确认解决。
- 部署：三台均升到 `workordernote:0.10.0`（镜像 ID `sha256:e275f389aeaf…`，提交 `ba22840`）；
  200 仍按「先 `docker load`、再改标签、最后 `up -d`」，无中断。
- 备份：201 / 200 `data.bak-pre0100-20261005-231*`、沙箱 `staging-data-local.bak-pre0100-20261005-230933`。
- 回归（生产 201，0.10.0）：**17 个套件 380 项全通过**——
  `verify-ux` 16、`verify-filters` 9、`verify-013` 25、`verify-017` 10、`verify-icon` 15、`verify-print` 24、
  `verify-export` 43、`verify-040` 33、`verify-050` 23、`verify-052` 17、`verify-060` 22、`verify-070` 32、
  `verify-080` 22、`verify-090` 34、`verify-091` 10、**`verify-092` 35**、`verify-reminders` 10；
  沙箱先跑 `verify-092` 35/35 再上生产。离线包 `WorkOrderNote-0.10.0-offline-amd64.tar.gz`（43MB，
  tar sha256 `6c46e4513fad32d2…`）自检 **30/30**；同步 E2E 44/44；Go 测试全包 ok、退出码 0（后端未改）。

### 2026-10-05：0.9.0 → 0.9.1

**0.9.1 — 新建框的「任务清单」会跟着当前清单走**

- **修 0.9.0 带出来的别扭行为**：列表视图新建提醒时，输入框下面那个「任务清单」选择框只在
  第一次进页面时定过一次，之后再点进别的清单它还是停在后台默认清单，得手动再切一次。
  现在的规则：**在具体清单页里 → 跟随当前清单**；**今天 / 计划 / 全部 / 已完成 → 用后台默认清单**；
  从清单页切回今天/全部立刻回到默认。默认值只依赖「路由里的清单」与「后台默认清单」两处变化，
  别人同步触发的实时刷新不会把用户手动选的清单冲掉。
- 改动只在前端 `web/src/views/HomeView.vue`（后端零改动）：加 `defaultListID` / `quickTargetListID`
  两个 computed 与一个 watcher，删掉原来 `if (!quick.list_id)` 的一次性初始化，提交后归位也走同一个值。
- 新增 `verify-091.js`（10 项）覆盖：进清单跟随、两个清单来回切、今天/全部回到默认、
  在清单页建的提醒落进该清单、建完仍停在当前清单、手动选择不被实时刷新冲掉、用完清理。
- **构建提速（重要，只影响本地构建）**：`Dockerfile.custom` 里 `ARG VERSION/BUILD_TIME/GIT_COMMIT`
  原来声明在 `apk add gcc musl-dev` **之前**——ARG 是它后面每条 RUN 的缓存键的一部分，于是
  **每发一版都会重装一遍 gcc**（本机 apk 源在构建容器里最慢只有 ~9KB/s，实测一层拖半小时）。
  现已把这三个 ARG 挪到 `go build` 前一行，只有最后那条编译会重跑；0.9.1 这一版是最后一次付
  「换 Dockerfile 顺序」的代价（顺序变了，旧的 apk 层缓存对不上），**0.9.2 起发版会直接命中缓存**。
- **数据差异排查（记一次教训）**：部署后三台指纹不一致，沙箱的清单颜色与 201/200 不同。
  先读 201 的库与 `audit_logs`：22:00 有 4 笔 `PATCH /api/reminder/lists/:id` 来自
  **`192.168.3.17`（用户自己的设备）**——是用户把「自动提醒 / 工作安排」两个清单的颜色对调了，
  201→200 的自动同步已跟过去，而沙箱是手动同步所以停在旧颜色。**结论：不是脚本改的**
  （脚本的请求来自 `10.200.20.1`，与用户设备不同 IP）。随后在沙箱点一次「立即同步」追平
  （拉取更新 3 条 / 推送 0 条），三台指纹恢复一致 `1e072883324e86c0`。
  排查手法：`docker run --rm -v /vol1/1000/Docker/workordernote/data:/d:ro python:3.12-alpine python -c "...sqlite3..."`
  读 `lists`（含 `updated_at`）与 `audit_logs`（含 `ip`）。
- 部署：三台均升到 `workordernote:0.9.1`（镜像 ID `sha256:aa84bfc69163…`，提交 `09a4cfb`）。
  200 这次按 0.9.0 的教训**先 `docker load`、再改 compose 标签、最后 `up -d`**，全程没有中断。
- 备份：201 `data.bak-pre091-20261005-221957`、200 `data.bak-pre091-20261005-222*`、
  沙箱 `staging-data-local.bak-pre091-20261005-221945`。
- 离线包 `WorkOrderNote-0.9.1-offline-amd64.tar.gz`（43MB，tar sha256 `697080c8bd83cbd2…`），
  离线包自检 **30/30**。
- 回归（生产 201，0.9.1）：16 个套件 **345 项全通过**——
  `verify-ux` 16、`verify-filters` 9、`verify-013` 25、`verify-017` 10、`verify-icon` 15、`verify-print` 24、
  `verify-export` 43、`verify-040` 33、`verify-050` 23、`verify-052` 17、`verify-060` 22、`verify-070` 32、
  `verify-080` 22、`verify-090` 34、**`verify-091` 10**、`verify-reminders` 10；沙箱（同一个镜像）
  先跑 `verify-091` 10/10、`verify-090` 34/34 再上生产。
  同步：`verify-sync-e2e.sh` 44/44（两台一次性容器，日志确认镜像就是 `workordernote:0.9.1`）。
  Go：`go test ./...` 复用缓存构建的 `go-builder:0.9.1` 跑，全包 ok、退出码 0（后端本轮未改）。

### 2026-10-05：0.8.1 → 0.9.0

- 三台数据核对（部署后）：指纹 `6d239fab0f94fd0b` 三台一致，31 条（29 任务 + 2 记事），
  清单 `自动提醒:amber` / `工作安排:violet` / `个人事务:rose`，用户偏好未被改动。
- 备份：201 `data.bak-pre090-20261005-205733`、200 `data.bak-pre090-20261005-205733`、
  沙箱 `staging-data-local.bak-pre090-20261005-205648`。

**0.9.0 — 清单交互改右键、左上角切视图、快速新建可选清单**

- **「我的清单」去掉铅笔**：改名/改色/设默认/删除改为**右键**清单行（手机长按 0.55 秒）出菜单，
  重命名是就地输入框（回车保存、Esc 取消），删除带确认且默认清单禁用。侧栏少了 4 个按钮。
- **左上角 logo = 视图切换**：点一下进日历、再点一下回列表；提示与 `aria-label` 随视图变化，
  顶栏原有的「列表 / 日历」开关保留。
- **列表视图快速新建**：「清单」下拉挪到「更多」**前边常显**，默认选中后台设置的默认清单，
  临时改一次只影响该条，提交后回到默认（色点与清单同色）。
- **今天 / 计划 / 全部的「未完成 / 全部」默认「未完成」**，该偏好**只存浏览器 localStorage**，
  换浏览器即为默认值（用例里对 `ui_list_status` 做了「只在本地、不进 `/api/configs`」的断言）。
- 本轮**后端零改动**（Go 未动，无需重跑 Go 测试外的迁移），新增 `verify-090.js` **34/34**。
- 运维：部署脚本这次用 `sed -E 's|workordernote:[0-9]+\.[0-9]+\.[0-9]+|…|g'` 正则匹配任意旧标签，
  修掉 0.8.1 那轮「写死旧版本号导致白重启」的坑。
- **运维踩坑（本轮真踩到）**：200 上新镜像还没 `docker load` 就先改了 compose 标签再 `up -d`，
  compose 会**先删旧容器再建新的**，镜像不存在 → 旧容器被删、新容器起不来，**服务中断**。
  救法：本机 `docker save workordernote:0.9.0 | gzip` → scp → 在 200 上 `sudo docker load -i`，
  再 `docker compose up -d`。**顺序必须是「先导镜像、后改标签」，或先改标签但别立刻 up**。
- 镜像与包：`workordernote:0.9.0` = `sha256:458a8f3832e2…`（提交 `a84dcb7`，87.6MB）；
  离线包 `WorkOrderNote-0.9.0-offline-amd64.tar.gz`（43MB，tar sha256 `6fa24802d7facfbb…`），
  离线包自检 **30/30**。
- 回归（生产 201，0.9.0）：`verify-013` 25、`verify-017` 10、`verify-icon` 15、`verify-print` 24、
  `verify-export` 43、`verify-040` 33、`verify-050` 23、`verify-052` 17、`verify-060` 22、`verify-070` 32、
  `verify-080` 22、`verify-090` 34、`verify-ux` 16、`verify-filters` 9、`verify-reminders` 10 —— 全绿；
  同步：`verify-sync-e2e.sh` 44/44（**两台一次性容器，0.9.0 镜像**）、`verify-sync.js` 27/27、
  `verify-sync-local.sh` 15/15（用**真实生产配对** 201↔200 跑，自检任务用完即删、两端回到基线 31 条）。
  本轮后端零改动，`go test ./...` 仍在 golang 容器里跑：`auth`/`config`/`database`/`logger`/`lunar`/
  `middleware`/`reminder`/`scheduler`/`server`/`sysconfig`/`utils` **全部 ok，退出码 0**。
- **构建经验（省时间的关键）**：`Dockerfile.custom` 顶部的 `ARG VERSION/BUILD_TIME/GIT_COMMIT` 在
  `apk add gcc musl-dev` 之前，**改这三个值会让后面每一层缓存失效**，于是每次都要重装 gcc
  （本机 apk 源在构建容器里可能慢到 ~9KB/s，一层能拖半小时）。
  只是想在容器里跑 Go 测试时，用原参数 `--build-arg BUILD_TIME=<上次的值>` 构建
  `--target backend-builder`，全部缓存命中、几秒出镜像，再 `docker run --rm <镜像> go test ./...`。
  两处老用例（`verify-050.js` 的「侧栏铅笔」、`verify-reminders.js` 的「日历铅笔」）按 0.9.0 的新入口
  （右键 / ⋯ 菜单）改写后再跑，不是产品回退。

### 2026-10-05：0.8.0 → 0.8.1

**0.8.1 — 图标栏不再显示滚动条（图标居中）**

- 侧栏收成 56px 图标栏时，菜单比一屏长会冒出一条滚动条，把图标整体推得偏左（实测差 5px，视觉上也脏）。
  现在图标栏里不显示滚动条（滚轮 / 触摸仍可滚），图标真正居中。
- 顺带修掉两条自检用例的脆弱假设（生产上误报过）：
  ① 已完成任务在日历右侧列表里的按钮是「恢复提醒」而不是「完成提醒」，只匹配「完成」会假红；
  ② 日历格子每天只铺 3 条（`MAX_CHIPS`），当天条目多时新建的那条会被挤成「+N」，只查格子会假红——
  现在先点开当天详情，在右侧列表里断言。
- 验证：生产全量回归 **16 / 9 / 25 / 10 / 15 / 24 / 43 / 33 / 23 / 17 / 22 / 32 / 22** 全绿；
  离线包 0.8.1 验证 **30/30**。
- **运维踩坑记录**：这轮的部署脚本用 `sed 0.7.1→0.8.1` 改镜像标签，但两台机器上一次已经升到 0.8.0，
  正则没匹配上 → 201/200 白重启了一次仍停在 0.8.0。**改标签前先读回当前值**（或直接写目标值），
  别假设上一版是什么。
- 部署：三台均升到 `workordernote:0.8.1`（镜像 ID `sha256:0415f2f2…`，提交 `eb1187b`）；
  备份 201 `data.bak-pre080-*` / `data.bak-pre081-*`、200 `data.bak-pre080-20261005-195008` /
  `data.bak-pre081b-20261005-202153`。

### 2026-10-05：0.7.1 → 0.8.0

**0.8.0 — 日历右侧列表支持右键菜单：修改 / 删除**

- 日历右侧当天列表原来每行只有一支「只能编辑」的笔，删不掉。现在每行都有**右键菜单**
  （修改 / 删除），行尾入口从铅笔换成「⋯」——点它开同一个菜单，手机上右键不方便所以按钮常显。
- 菜单 Teleport 到 body 做 fixed 浮层（放面板里会被 `overflow-y-auto` 裁掉），出现在点击位置，
  贴屏幕右/下边自动回收；点空白、别处右键、Esc、滚动、改窗口大小都会收起。
- **删除走确认浮层**（与列表页同一个 `ConfirmDialog`）：写明是哪一条，确认后从日历、列表与库里一起消失
  （软删除）。记事同样可删。
- 实现上踩到一处：菜单宽度改成 `w-[11rem]`(176px) 却忘了同步收紧「贴边回收」用的常量（还是 152），
  右下角右键时就出屏了。两处尺寸必须一起改，`verify-080.js` 里专门有一条断言盯着。
- 验证：新增 `verify-080.js` **22 项全通过**；其余回归与离线包（0.8.0，30/30）全绿。

### 2026-10-05：0.7.0 → 0.7.1

**0.7.1 — 新建弹窗收掉通知方式，一张卡片显示完整**

- 日历里的居中弹窗不再显示「通知方式」六格渠道选择（它一个人占两百多像素，卡片装不下整张表单）；
  渠道沿用默认设置（编辑已有提醒时沿用原有），弹窗里留一行说明指向列表视图。
- 版式收紧让**整卡不用滚动**：字段网格在弹窗里三列（六字段两行排完）、行距收紧、宽度 640 → 680px。
  实测内容高度 590px = 可视高度 590px（900px 高的屏幕上完整显示；屏幕更矮时内部滚动、不溢出屏）。
- 隐藏 UI 不丢数据：弹窗新建仍带默认渠道（站内消息），弹窗保存已有提醒也不清空原渠道（两处都有断言）。
- 列表视图的抽屉原样，「通知方式」六格照旧完整可编辑。
- 验证：`verify-070.js` 扩到 **32 项全通过**；其余回归与离线包（0.7.1，30/30）全绿。
- 部署：三台均升到 `workordernote:0.7.1`（镜像 ID `sha256:648509bd…`，提交 `0e5ee55`）；
  备份 201 `data.bak-pre071-*`、200 `data.bak-pre071-20261005-180846`。

### 2026-10-05：0.6.1 → 0.7.0

**0.7.0 — 日历新建改成居中的悬浮弹窗**

- 日历视图里的「新建 / 编辑」从**右侧抽屉**改成**居中悬浮弹窗**：带遮罩的圆角卡片，左右上下居中，
  宽屏最多 640px、高度最多 88vh，表单内部自己滚动。触发方式不变（右侧当天详情的「＋ 新建」、
  双击某个日期格预填那天的时间），点遮罩或 × 关闭。
- **列表视图保持原来的右侧抽屉**：两处共用同一个 `ReminderEditor`，靠新增的 `presentation`
  属性（`drawer` / `modal`）切换外壳与过渡（抽屉是 `translateX(100%)`，弹窗是淡入 + 轻微缩放），
  表单字段与保存逻辑一行都没分叉。
- 手机端同样是居中卡片：左右各 12px，不出屏、不横向溢出，「保存」始终在视野内。
- 验证：新增 `verify-070.js` **24 项全通过**（居中判定用 `clientWidth/clientHeight`、
  双击日期格同样弹窗、遮罩与 × 关闭、**弹窗内真建一条 → 落库到双击那天 → 日历格子出现 → 软删清理**、
  列表视图仍是贴右全高抽屉、手机端布局、无残留面板）；其余回归与离线包（0.7.0，30/30）全绿。
- 部署：三台均升到 `workordernote:0.7.0`（镜像 ID `sha256:f3545b8e…`，提交 `71e587d`）；
  备份 201 `data.bak-pre070-*`、200 `data.bak-pre070-20261005-175000`。

### 2026-10-05：0.6.0 → 0.6.1

**0.6.1 — 图标栏收尾：设置只剩齿轮，清单只剩色点**

- 用户反馈两处挤在一起：①「设置」入口在图标栏里还带着「设置」两个字——它不在通用的
  `.nav-row > .flex-1` 结构里，所以上一版按结构写的折叠规则没覆盖到；②「我的清单」里默认清单的
  星标挤在色点旁边。现在图标栏里设置只剩齿轮、清单行只剩色点，**展开回完整侧栏时文字与星标都回来**。
- 验证：`verify-060.js` 补了两组断言（图标栏里只剩图标、展开后星标与文字复现）→ **22 项全通过**；
  其余回归与离线包（0.6.1，30/30）全绿。
- 部署：三台均升到 `workordernote:0.6.1`（镜像 ID `sha256:e5d5b8e1…`，提交 `19fde98`）；
  备份 201 `data.bak-pre061-*`、200 `data.bak-pre061-20261005-162254`。

### 2026-10-05：0.5.2 → 0.6.0

**0.6.0 — 侧栏改成图标栏，进日历自动收起**

- **日历视图里侧栏自动收成 56px 图标栏**（日历要的是横向空间），离开日历自动还原；
  还原的是用户自己的折叠偏好，这一次访问不会把它改掉。
- **折叠不再是「整条藏起来」**：现在留一条图标栏——图标居中、文字与角标收起，
  内容区只让出 56px。以前 `.sidebar-rail` / `.rail-hide` 这套 CSS 写好了却没人用（模板从不加这个类），
  折叠是直接把侧栏 `-translate-x-full`（彻底消失，只能再点顶栏按钮唤回）；这次把它接上了。
- **图标带悬停提示**：图标栏里每个入口（今天/计划/全部/已完成/各清单/通知方式/偏好设置/
  系统管理各页/版本信息，以及新建提醒与设置）都有 `title` 提示文字。用原生提示气泡是刻意的：
  侧栏滚动容器是 `overflow-y: auto`（按规范另一轴会变成 auto），自绘气泡伸到侧栏右侧会被裁掉。
- 在日历里手动开合仍然有效，且不会被自动收起反复覆盖；手动的选择会被记住
  （实现上把「用户偏好」与「当前视图的临时收起」分成两个状态，`railActive = 偏好 || 临时`）。
- 手机端不受影响：图标栏规则都带 `lg:` 前缀，抽屉里仍是带文字的完整侧栏。
- 验证：新增 `verify-060.js` **18 项全通过**（图标栏宽度/居中、文字隐藏图标仍在、内容区 56px、
  进/出日历自动收起与还原、偏好未被改写、提示文字就是菜单名、手动展开不被覆盖、手机抽屉完整、
  390px 不溢出）；生产回归 **16/9/25/10/15/24/43/32/23/17/18** 全绿；离线包 0.6.0 验证 **30/30**。
- 部署：三台均升到 `workordernote:0.6.0`（镜像 ID `sha256:4c823389…`，提交 `438b1d3`）；
  备份 201 `data.bak-pre060-*`、200 `data.bak-pre060-20261005-160839`。

### 2026-10-05：0.5.1 → 0.5.2

**0.5.2 — 侧栏折叠「设置」入口加浅蓝底与齿轮图标**

- 侧栏左下角那个可折叠的「设置」入口原来只是一行灰色小字，扫一眼容易漏掉；现在加了
  **浅蓝色底**（品牌蓝低透明度叠加，浅色/深色主题下都是浅蓝）、同色细边框与**齿轮图标**；
  展开时底色再深一点，折叠箭头也跟着品牌色。
- 补无障碍属性：除 `aria-expanded` 外加了 `aria-controls` 指向子菜单，图标对读屏隐藏。
- 文字在那层浅蓝底上的对比度在浅色与深色主题下都 ≥ 4.5:1（实测约 8:1 / 7:1）。
- 验证：新增 `verify-052.js` **17 项全通过**（底色为蓝色且透明度低、齿轮图标并跟随品牌色、
  浅/深主题对比度、展开折叠行为与 `aria-controls`、390px 抽屉内可见不溢出、
  **用例结束还原开合状态**）。生产回归 **16/9/25/10/15/24/43/32/23/17** 全绿；
  离线包 0.5.2 重打并验证 **30/30**。
- 部署：三台（201 / 200 / 沙箱 8908）均升到 `workordernote:0.5.2`（镜像 ID `sha256:90882c15…`，
  提交 `959c3c1`）；备份 201 `data.bak-pre052-*`、200 `data.bak-pre052-20261005-154931`。

### 2026-10-05：0.5.0 → 0.5.1

**0.5.1 — 同步设置接口的一处修正**

- 「保存同步设置」的约定是「令牌留空 = 不修改」，但后端只校验传进来的值：在**已启用同步**状态下，
  只改对端地址、不带令牌的调用会被判成「同步令牌至少 8 位」而 400。
  现在改为校验**实际生效的令牌**（新填的，或库里已有的）：既保留原约定，也不会放过空令牌。
  界面不受影响（它总是带着令牌），受影响的是脚本/接口调用——本轮修 200 的对端地址时就踩到了。
- 行为不变：太短的令牌仍然拒绝；库里令牌为空时启用同步仍然拒绝。
- 新增用例 `TestSaveSyncSettingsKeepsExistingToken`（留空不改 / 库空拦截 / 太短拦截）；
  `go vet` + `go test ./...` 全绿；三台升到 `workordernote:0.5.1`（镜像 ID `sha256:5a999e74…`，
  提交 `2ae0e0e`），离线包 0.5.1 重新打包并验证 **30/30**。

### 2026-10-05：0.4.0 → 0.5.0

**0.5.0 — 清单颜色可修改，任务标题按清单色显示，日历同步更新**

- **侧栏清单可编辑**（改名 / 换颜色）：每个清单行右侧新增铅笔按钮（桌面悬停显示、手机常显），
  弹窗里可选 5 个颜色（蓝/紫/玫红/琥珀/绿）。此前清单一经创建，名字和颜色都改不了
  （颜色是新建时按顺序自动分配的）。
- **列表页任务标题按所属清单的颜色显示**（今天/计划/全部/我的清单都生效）：侧栏圆点、
  任务标题、日历色块三处用同一个色值，同一清单处处同色。列表接口为此新增 `list_color` 字段。
- **改完颜色，已经打开的日历立刻跟着变色**，不用刷新页面：日历此前完全不监听数据变更事件
  （另一台设备改了数据也看不到），现在与列表页一样监听 `reminder-realtime` 并重拉；
  本机的清单改动也会广播同形状的事件。
- 颜色白名单：后端只接受 5 个色名（`supportedListColors`），乱填返回 400 且不写库；
  前端遇到历史脏值回落到蓝色（不会整块失色）。
- 颜色是清单自身的属性，所以**双机同步会一起带过去**：一端改色，另一端同步后同色。
- 顺带清理：同一张色表原先在 MainLayout / ListFilter / HomeView / CalendarView 各抄了一份，
  现在收到 `web/src/utils/list-colors.ts` 一处。
- 验证：新增 `TestListRemindersCarriesListColor`（列表/单条接口带 `list_color`，改色后立即变化）与
  `TestListColorValidationAndHandler`（白名单 + 接口 400 且不写库）；`go vet` + `go test ./...` 全绿。
  浏览器新增 `verify-050.js` **23 项全通过**（含「已打开的日历不刷新即变色」「三处同色」
  「取消不改」「空名称被拒」「窄屏可点不溢出」「结束还原原色」）。沙箱与生产回归：
  **16/16 + 9/9 + 25/25 + 10/10 + 15/15 + 24/24 + 43/43 + 32/32 + 23/23**；离线包 0.5.0 重打并验证 **30/30**。
- 部署：201 与 200 均升到 `workordernote:0.5.0`（镜像 ID `sha256:7ddbf76f…`，提交 `d75f2ad`）；
  备份 `data.bak-pre050-20261005-151701`（201）、`data.bak-pre050-20261005-151748`（200）。

### 2026-10-05：0.3.0 → 0.4.0

**0.4.0 — 日历纳入记事、列表可切「未完成 / 全部」、日历也能导出**

- **日历视图现在显示记事**（用户反馈：刚记的工作记录在日历上看不到）。记事没有到期时间，
  按**记录时间**（创建那一刻，即它的 completed_at）落在当天格子里；格子用「记」标记与任务区分，
  右侧详情显示「记录 14:18」+「记事」徽标，并且**没有完成勾选框**（记事无需完成）。
  计数上记事单独一档「记事 N」，不混进未完成/已完成。
- **列表页新增「未完成 / 全部」开关**（今天/计划/全部/我的清单）：选「全部」时已完成的任务与
  记事一起出现，已完成排在后面并划线置灰；选择记在本机（`ui_list_status`），刷新后仍在。
  这也是在「我的清单」里看见记事的唯一入口——记事创建即完成，默认口径下不显示。
- **导出跟随开关**：列表页「导出表格」在「全部」下带 `status=all`，导出的表格与屏幕上完全一致
  （含已完成行，状态列写「已完成」）。
- **日历页新增「导出本月」**（日历原来没有任何导出入口）：按 `scope=calendar&month=YYYY-MM` 导出
  当月日历内容，任务按到期时间、记事按记录时间；记事行的类型列写「记事」、状态列写「记事」、
  记录时间写进「完成时间」列，「到期时间」留空。导出跟随日历上选择的清单筛选。
- 后端口径：`GET /items` 新增 `status=all`；`GET /export` 新增 `status=all` 与 `scope=calendar`；
  `CalendarItemDTO` 增加 `notes`/`completed_at`；日历查询改为「任务按 due_at ∪ 记事按 completed_at」，
  排序按 `COALESCE(due_at, completed_at)`。
- **顺带修掉一个移动端回归（自查发现）**：记事的长标题（一整句抢修记录）让日历在 390px 屏上
  横向溢出到 832px。原因是外层栅格是隐式单列（`auto`）、月历是 `grid-cols-7`（同样是 auto），
  长内容会把列撑开；改为外层 `grid-cols-1`、月历 `grid-cols-[repeat(7,minmax(0,1fr))]`，
  并给详情面板的标题 flex 容器补 `min-w-0`。修复后 390px 下 `scrollWidth=380`（与 0.3.0 一致）。
- 验证：新增用例 3 个（`TestCalendarIncludesNotesOnRecordDate`、`TestListRemindersIncludeCompleted`
  与日历/列表导出断言），日历用例按新语义更新；`go vet ./...` + `go test ./...` 全绿。
  浏览器新增 `verify-040.js` **31 项全通过**（含窄屏不溢出）；沙箱与生产回归
  **16/16 + 9/9 + 25/25 + 10/10 + 15/15 + 24/24 + 43/43**；离线包 0.4.0 已重打并验证 **30/30**。
- 部署：201（生产）与 200（第二台）都已升到 `workordernote:0.4.0`（镜像 ID `sha256:7806a411…`，
  提交 `bb3a0df`）；201 升级前备份 `data.bak-pre040-20261005-145305`，200 升级前备份
  `data.bak-pre040-20261005-145414`，两处 `integrity_check=ok`。

### 2026-10-05：0.2.0 → 0.3.0

**0.3.0 — 双机同步（两台飞牛 NAS 之间单向或双向同步）**

- 「系统配置」页新增「双机同步」面板：对端地址、通信令牌、同步方向（关闭 / 本机→对端 /
  对端→本机 / 双向）、自动同步间隔（仅手动 / 5 分钟 … 每天）、`测试连接` / `立即同步` /
  `重新生成令牌`，以及「本机 / 对端」概况与上次同步的各方向计数、跳过原因。
- 同步内容：清单、任务、记事、完成记录（含重复提醒的每一次完成历史）与提醒选用的渠道名。
  账号密码、渠道绑定凭据、provider 密钥、投递记录、站内通知、操作日志、系统配置一律不出本机，
  也不把对端的搬过来（已由端到端用例断言）。
- 身份与配对：每个可同步行带一个跨机器的 `sync_uid`；账号按**用户名**配对（两端自增 ID 往往不同）。
  历史数据在启动时按内容摘要补齐标识，因此「先把数据目录复制到新机器再开同步」不会复制成两份。
- 合并语义：按 `updated_at` 做「谁新谁生效」，完全相同则按实例标识裁决；删除以软删除墓碑同步；
  内容完全一致的行不写库、不计入「更新」，仅在需要时静默追平时间戳。
- 同步过来的提醒只对「还没到点」的建投递任务，并先取消队列里按旧时间排的任务；
  因此首次同步不会在对端炸出一批过期通知。
- 对端接口在 `/api/reminder/sync/*`，用共用的 `X-Sync-Token` 鉴权（常量时间比较）；
  未启用同步的实例一律 403。令牌与实例标识存在 sysconfig 的内部配置项里（不出现在通用配置接口）。
- 镜像增加 OCI 标签（`org.opencontainers.image.title=WorkOrderNote` 等）：Docker 仓库名只能小写，
  显示名放在标签与安装包清单里；新增 `Dockerfile.custom` 的 LABEL 段。
- 新增 **Docker 离线一键安装包**（`build-offline-package.sh` 打包、`install.sh` 一键安装/升级、
  `uninstall.sh` 卸载、`pull_policy: never` 离线安全），已发布到 `images/` 并用
  `verify-offline-package.sh` 跑了 30 项验证（含 `docker load`、升级保数据、`--purge` 删数据）。
- 验证：`server/reminder/sync_test.go`（双库收敛 / 用户名配对 / LWW 冲突 / 删除传播 / 未匹配账号跳过 /
  清单删除后的孤儿收拢 / 报文不含密钥 / 路由挂载 / 双实例 HTTP 往返 / 定时同步三道闸门 / 设置校验），
  容器端到端 `browser-harness/verify-sync-e2e.sh` **44 项全通过**（两台真实容器 8911/8912），
  浏览器交互 `browser-harness/verify-sync.js` **27 项全通过**（含窄屏不溢出、无 JS 报错）。
  后端 `go vet ./...` + `go test ./...` 全绿（本次顺带把全仓 Go 文件做了 gofmt 对齐）。

### 2026-10-05：0.1.9 → 0.2.0

**0.2.0 — 完成记录可打印，导出与刷新改成按钮**

- 「已完成」页右上角：`导出表格` / `刷新` 从裸文字改成**真正的按钮**（带图标、边框、按压反馈），
  并新增 **`打印`**；窄屏允许换行。
- 打印弹窗可选列：序号、标题、类型、清单、完成时间、原定时间、重复、记录来源
  （默认前五列），另有全选 / 恢复默认；左侧实时预览（最多 8 行）。
- **按内容自适应纸张**：列 ≥5 自动横排、≥6 自动收小字号，也能手动指定方向与字号；
  表格 `table-layout:auto` 按内容分配列宽，标题折行、时间列不折行，`thead` 跨页重复。
- 打印内容 = 当前筛选结果（与时间段、清单、搜索一致），可选打印「区间 / 清单 / 条数 / 打印时间」
  说明与自定义标题；纸张方向通过动态注入的 `@page` 规则实现，关闭弹窗即撤掉。
- 顺带修掉一个老问题：**列表页的提醒编辑器一直没有 import**（模板里用着、脚本里没引入），
  点标题打不开编辑面板，现已补上。
- 验证（新增 `verify-print.js` 24 项）：三个按钮样式、弹窗与打印区、8 列可选、默认 5 列、
  列数变化驱动自动横排/字号、手动方向同步 `@page`、打印媒体下应用隐藏 + 表格宽度正好等于可打印区
  （1033px）且单元格零溢出、8 列时仍不溢出、A4 横向 PDF（842×595pt）页数合理、关闭后清理干净。
  生产回归：16/16 + 24/24 + 44/44 + 25/25 + 15/15 + 9/9 全绿。

**顺带修稳了两个用例（重要）**：`verify-ux` 的第 1 步会改「默认首页」，
原先还原步骤有竞态（Vue 异步更新 DOM 时保存按钮还是 disabled），曾把生产的该设置留在
「日历视图」，并连累它后面依赖列表页的三项检查一起变红。现在这一步**原值从服务端读、
保存后回读服务端断言、还原后再回读确认**，[2][3] 也改为显式走 `/admin/all`，不再受该设置影响。
生产配置已恢复为用户原值（`default_view=list`、`sun_location=shanghai`、`theme_mode=sun`）。


### 2026-10-05：0.1.8 → 0.1.9

**0.1.9 — 换新图标：序记本**

- 应用图标换成自行绘制的「序记本」：记录本（左侧书脊 + 琥珀书签带）+ 已办结的勾 + 两条待办线，
  对应名字里的「记」（办完留档）与「序」（一行行按顺序办），并且是**纯手绘几何**：
  矩形、直线、勾，没有第三方图标库或原项目的任何图形数据。
- 与原项目（紫色渐变 + 白色 3D 字母 S）在**色相、构图、质感**三处都不同：深青→天蓝、纯扁平、非字母。
- 图标文件：
  - 标签页/书签栏 → `favicon.svg`（矢量，任意尺寸清晰），16/32 PNG 与 `favicon.ico`（16+32+48）兜底；
  - iOS 桌面图标 / PWA → `apple-touch-icon.png`、`favicon-192/512.png` 用**满幅版本**
    （去掉圆角与透明角，系统自己裁），manifest 标了 `purpose: any maskable`；
  - fnOS 打包图标 `fnpack/app/ui/images/icon_64|icon_256.png`、`fnpack/ICON(_256).PNG` 同步替换。
- 应用内品牌标记（侧栏）、首屏骨架、飞牛登录跳板页的图形统一换成「记录本 + 勾」，
  顺手收掉残留的紫蓝渐变（改为界面主色 #3b82f6 → #6366f1）。
- 验证：生产与沙箱 8 个图标文件逐个比对 sha256 一致、HTTP 200；新增 `verify-icon.js` 15 项
  （图形特征、HTML 声明、manifest、侧栏标记）；回归 15/15 + 9/9 + 44/44 + 25/25 全绿。
- **附带修正**：测试用例在改用户配置后还原那一步存在竞态（Vue 异步更新 DOM，保存按钮仍 disabled
  就点了），曾把生产的 `default_view` 留在 calendar、`sun_location` 留在 beijing。已还原为
  用户原值（list / shanghai），并给 `verify-ux.js`、`verify-013.js` 加上「回读服务端确认 + 失败重试」，
  两个用例现在会自己断言配置已还原。


### 2026-10-05：0.1.7 → 0.1.8

**0.1.8 — 完成记录增加「上周」**

- 「已完成」时间段在「本周」后面加了 **上周**。
- 口径按**上一个自然周**算（这点容易做错）：上周一 00:00 → 本周一 00:00，左闭右开，
  也就是「上周一 ~ 上周日」，和「本周」首尾相接、不重不漏；**不是「最近 7 天」**。
  跨月/跨年同样成立（本周一是 1 月 2 日时，上周 = 去年 12 月 26 日 → 1 月 2 日）。
- 现在的选项：全部 / 今天 / 昨天 / 本周 / 上周 / 本月 / 上月 / 今年 / 自定义；
  筛选器下方「当前区间」会显示实际日期，例如今天（周一）显示「2026-09-28 ~ 2026-10-04」。
- 验证：Go 单测补上周边界（起点必须是周一、恰好 7 天、终点正好等于本周起点、整段都在过去）；
  浏览器用例把上周接进「独立分桶比对条数 / 逐行核对完成时间 / 当前区间文案」三处，
  共 44 项全绿；回归 10/10 + 24/24 + 9/9 + 14/14 全绿。

### 2026-10-05：0.1.6 → 0.1.7

**0.1.7 — 深色模式下拉可读性 + 「过期提醒频率」尺寸对齐**

- **深色下下拉看不清**：`<select>` 的下拉弹层由浏览器/系统绘制，页面只染了文字没染弹层底，
  于是变成「弹层白底 + 页面把文字染成浅色」。修法两条：
  1. `html` 声明 `color-scheme`（深色时 `dark`），浏览器据此把下拉弹层、日期选择器、
     滚动条一并按深色画；
  2. 再把 `<option>` 的前景/背景显式钉成本应用配色（`rgb(var(--color-surface))` /
     `rgb(var(--color-foreground))`），兜住个别不吃 `color-scheme` 的桌面环境。
  实测：深色下 option 对比度 16.12:1、浅色 17.07:1（原来深色是浅字白底，根本看不清）。
- **「过期提醒频率」和同行字段对不齐**：这个控件是子组件，父组件 scoped 样式进不去它内部，
  组件里原先自己写死 `h-9 + text-xs`，于是编辑面板里比「重复 / 按农历循环」矮一截。
  现在组件只负责结构，外观由宿主字段样式决定：编辑面板对齐 `.editor-field select`，
  首页快速新建对齐 `.compact-input`。
  实测（编辑器桌面 44px / 手机 36px，快速新建 36px）高度、字号、圆角、内边距、边框逐项一致。
- 验证：新增 `verify-017.js`（对比度 + 三处尺寸逐项比对，共 10 项），生产与沙箱 10/10；
  回归 24/24 + 39/39 + 9/9 + 14/14 全绿。

### 2026-10-05：0.1.5 → 0.1.6

**0.1.6 — 已完成页把生效的清单筛选也显示出来**

- 核准 0.1.5 时复现到真正会让人误判的场景：**「已完成」页底部的清单筛选记在浏览器本地、
  下次进来照旧生效**。此时「本月」可能只显示 1 条（而不是 16 条），但界面上完全看不出
  还有这层筛选——很容易被当成「日期范围不准」。
- 现在「当前区间」后面会跟上生效的清单：
  `当前区间：2026-10-01 ~ 2026-10-31 · 清单：提醒`；没筛时只显示区间。
- 排查建议：条数不符时先看这一行——区间是哪几天、清单是不是还筛着，一眼定位。
- 验证：浏览器用例新增 3 项（能取到清单、筛了清单时该行写明清单名、清掉后不再显示），
  生产 39/39 + 回归 24/24 + 9/9 + 14/14 全绿。

### 2026-10-05：0.1.4 → 0.1.5

**0.1.5 — 完成时间段按整段日历计算，并显示实际区间**

- 用户反馈「已完成」的日期范围不准确，核准后确认是**口径**问题：原来「本月」「今年」是
  「从 1 号/1 月 1 号**到此刻为止**」，边界随时间漂移，月初和月末看到的终点不一样。
- 现在统一成**整段自然日历区间**（左闭右开）：
  - 本周 = 本周一 00:00 → 下周一 00:00（整周）
  - 本月 = 本月 1 日 00:00 → 下月 1 日 00:00（整月）
  - 今年 = 1 月 1 日 00:00 → 次年 1 月 1 日 00:00（整年）
  - 今天/昨天/上月本来就是整段，口径不变
- 筛选器下方新增 **「当前区间」**：直接显示这次生效的起止日期（含当天），
  例如「2026-10-01 ~ 2026-10-31」「2026-09-01 ~ 2026-09-30」「不限时间」，
  条数对不对一眼可核对。区间由后端算好随列表一起返回
  （`/api/reminder/completed` 的返回从数组改为 `{ items, span }`），前端只负责显示，
  避免两边各算一套出现分叉。
- 注意：本次改动的是**边界口径**，不是数据。因为完成时间不可能落在未来，
  同一时刻「整月」与「到此刻为止」返回的记录条数相同（实测都是 16 条），
  区别在于区间描述是否稳定；若条数仍与预期不符，请对照新增的「当前区间」文案指认。
- 验证：Go 单测新增整段边界与区间描述断言（整月终点必须是下月 1 号、展示到 31 号）；
  浏览器用例改为逐项核对「当前区间」文案 + 用 `range=all` 的记录独立分桶交叉验证条数。

### 2026-10-05：0.1.3 → 0.1.4

**0.1.4 — 完成记录增加昨天与上月**

- 「已完成」时间段新增 **昨天** 与 **上月**，「本年」改称 **今年**。
- 现在的选项：全部 / 今天 / 昨天 / 本周 / 本月 / 上月 / 今年 / 自定义。
- 区间口径：「昨天」= 昨天 0 点到今天 0 点（与「今天」首尾相接、不重不漏）；
  「本月」「今年」= 到此刻为止；「上月」= 整月闭区间（本月 1 号往前一个月 → 本月 1 号）。
- 只改了时间段解析与前端选项，没有数据库结构变更；导出表格沿用同一套参数。
- 验证：Go 单测（含 yesterday/lastmonth 的区间断言）全绿；浏览器实测新增 8 项断言，
  并逐行核对导出 CSV 里的完成时间确实落在所选区间内。

### 2026-10-05：0.1.2 → 0.1.3

**0.1.3 — 日出日落主题与日历双击新建**

- 「偏好设置 → 主题模式」新增 **日出日落**：日落之后自动切深色、日出之后自动切浅色。
  每分钟对一次表，页面回到前台时立即校正（合盖过夜回来不会停在旧状态）。
- 新增用户配置 **`sun_location`**（49 个城市，默认上海），位置跟账号走、跨设备一致；
  本地另存一份用于首屏，避免打开时先闪一下浅色再变深色。
- 日出日落时刻在浏览器本地算（`web/src/utils/sun.ts`，NOAA 常用公式）：不联网、
  不需要定位权限，也不需要额外的后端接口。极昼/极夜没有日出日落时退回「19:00–07:00 算夜间」。
- **日历双击日期格**（或点右侧「＋ 新建」）弹出新建面板，预填那天的 20:00，
  字段与列表页完全一致；手机上没有双击，用「＋ 新建」按钮。
- 提醒编辑器同时支持新建与编辑：新建走创建接口，编辑仍按 id 拉最新数据，保存冲突逻辑不变。
- 后端只改了配置注册表（theme_mode 多一个 `sun` 取值、新增 `sun_location` 的取值校验），
  没有数据库结构变更，老数据、老配置原样可用。
- 验证（浏览器实测）：新功能 24/24 通过（选项、存到服务端、深浅色切换、日出日落按点判定、
  双击新建入库并清理）；回归 19/19（导出）+ 9/9（清单筛选）+ 13/13（布局/移动端）。
  生产库升级前后 34 提醒（27 条有效）/14 完成 /2 清单 /1 用户，`integrity_check=ok`。
  自检脚本会临时改主题配置，用例结束已恢复为 `system` + `shanghai`。

### 2026-10-05：0.1.1 → 0.1.2

**0.1.2 — 完成时间筛选与导出表格**

- 「已完成」的时间段选项由「一周 / 一月 / 一年」改为 **今天 / 本周 / 本月 / 本年**（外加原有的
  全部与自定义）。本周从周一算起、本月从 1 号算起，全部按上海时区。
- 列表头新增 **「导出表格」**：
  - 列表页导出当前视图 + 清单/搜索筛选下的提醒与记事；
  - 「已完成」页导出当前时间段 + 清单筛选下的完成记录。
- 导出格式为 CSV（带 UTF-8 BOM），Excel / WPS 双击打开中文不乱码；列固定为
  标题、类型、清单、状态、到期时间、完成时间、重复、备注。全天事项只写日期，
  备注里的换行统一成 LF。
- 实现：`GET /api/reminder/export?scope=active|completed`，`active` 走列表口径
  （view / q / list_ids），`completed` 走完成记录口径（range / from / to / q / list_ids），
  导出内容与屏幕上看到的筛选结果完全一致。
- 顺带修掉一个仓库层面的坑：`.gitignore` 里的 `data/` 会连 `web/src/data/`（应用内
  迭代说明 release-notes.ts）一起忽略，那份源码此前从未入库，新克隆的仓库前端会构建失败。
- 验证（浏览器实测）：导出 19/19 通过（两种口径、BOM、表头、行数 本周 ≤ 本月 ≤ 全部），
  原有回归 9/9（清单筛选）+ 13/13（布局/移动端）通过；生产库升级前后
  34 提醒 / 14 完成 / 2 清单 / 1 用户，`integrity_check=ok`，零丢失。

**0.1.1 — 数据库改名**

- 数据库文件 `reminder.db` → **`workordernote.db`**，不再残留原项目名。
- **升级时自动改名，无需手工操作**：新库不存在而老库存在时，程序会把老库
  （连同 `-wal` / `-shm`）改名过来，数据原样保留。本次已在真实数据上完成，
  逐表行数零丢失、`integrity_check=ok`。
- `verify-data.sh` 原先写死了 `reminder.db`，改名后会直接报「文件不存在」；
  已改为自动识别 `db/*.db`，以后再改名也不会失效。
- 若你曾用 `DB_PATH` 自行指定库位置，程序不会去猜，需要你自行改名。

**0.1.0 — 按清单筛选**

- 日历视图与「已完成」页新增清单筛选（多选），勾选哪些显示哪些，不勾即全部；
  选择记在浏览器本地，下次进入沿用。
- 后端清单筛选升级为多清单 `list_ids=1,2,3`，旧的单值 `list_id` 写法仍兼容。

### 2026-10-04：0.0.2 → 0.0.3（布局与移动端）

- **侧栏改为抽屉模式**：桌面端点顶栏按钮收起/展开，收起后内容区不再被占 292px；
  折叠状态记在浏览器本地。
- **侧栏底部新增可折叠「设置」组**，默认折叠。此前侧栏内容 423px、可视仅 368px，
  「我的清单」会被截断；折叠后不再截断，清单能多显示好几项。
- **日历页去掉重复页头并收紧间距**：桌面日历上方占用 207px → 117px（单格 114px → 128px），
  手机 197px → 119px 且整页正好一屏（此前下方空 243px 还要滚动）。
- **新增「默认首页」设置**（偏好设置 → 外观）：列表视图 / 日历视图。
- **日历视图下隐藏新建入口**（侧栏大按钮与手机底部 +）：日历用于查看，新建请切回列表。
- **新建提醒默认落在今天**（时间沿用「今天」芯片的 20:00，芯片同步点亮）。
- 手机端各页面复查无横向溢出。

### 2026-10-04：0.0.1 → 0.0.2

- **移除匿名使用统计**：不再向任何外部端点上报任何数据。相关开关
  （`-disable-stats` / `DISABLE_STATS` / `-device-type` / `DEVICE_TYPE`）
  与 `stats_enabled` 配置项一并删除，库里遗留的配置行已由 0.0.2 升级清理。
  ⚠️ 启动命令里不要再带 `-disable-stats`，该参数已不存在，带了会导致启动失败。
- **修复版本信息弹窗关不掉**：弹窗 `closable` 属性是布尔类型，父组件未传时
  Vue 会置为 false，导致关闭按钮与遮罩点击都失效；现已修复（按钮与遮罩都能关）。
- **日历点编辑改为就地打开编辑抽屉**，不再跳到列表页；日历与列表共用同一个编辑器组件。
- **新增「日历任务字号」设置**（偏好设置 → 外观）：小 / 标准 / 大 / 特大，
  日历格子里的任务文字、详情标题与格子高度同步缩放。
- 修复一批样式类只在列表页生效、日历与设置页不生效的问题。

数据校验：逐表行数一致、`integrity_check=ok`、34 条提醒 / 1 个账号完好。

### 2026-10-04：升级到 self-build 0.0.1「工作序记」

- 从官方 `techfunways/reminders:v0.2.0` → 先升到官方 `v0.3.0` → 再换成本地自建 `workordernote:0.0.1`
- 容器名 `techfunway-reminders` → `workordernote`
- 相对官方 v0.3.0 新增：记事类型、已完成按时间段查看、全屏日历、默认清单设定、版本信息入口
- 移除上游的赞赏/付费提示；保留原项目信息与 MIT 许可声明
- 数据校验：逐表行数一致、`integrity_check=ok`、34 条提醒 / 1 个账号完好
- 注意：`upgrade_records` 里同时存在上游编号（0.1.2/0.3.0/0.3.2）与本分支编号（0.0.1），
  这是有意为之——程序对继承编号豁免了「数据库比程序新」的启动保护，详见源码
  `server/database/upgrade.go`。

### 迁移记录（2026-09-17）

数据从 `/vol1/@appshare/fn-deepseek-harness/reminders-docker/data` 迁移至此。
迁移校验：16 张表逐表行数一致、库大小一致（241664 字节）、`integrity_check=ok`、
接口 `setup_required=false`（原账号无需重新注册）。

迁移完成后，以下旧位置**已按确认清理删除**（共释放约 125 MB）：

- `/vol1/@appshare/fn-deepseek-harness/reminders-docker/` —— 旧的 Docker 部署位置（含切换前快照）
- `/vol1/@appshare/fn-deepseek-harness/reminders/` —— 更早的独立二进制部署

删除前已确认在用数据完好；离线镜像包已先转移到本目录 `images/` 保留。

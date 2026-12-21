# 工作序记 · WorkOrderNote

任务、记事与日历一体的提醒应用。清单管理、定时提醒、记事归档、月历总览，
支持站内消息、电子邮件、飞书机器人和 QQ 机器人通知（手机短信已取消）。

- 源码与 Release：<https://github.com/magicindex/workordernote>
- 镜像：`ghcr.io/magicindex/workordernote`（GitHub Container Registry，匿名可拉）
- 当前版本：`0.55.0`

> **本项目是衍生作品。** 基于开源项目
> [TechFunWay/reminders](https://github.com/TechFunWay/reminders)（MIT 许可）衍生开发，
> 原项目的著作权与出处均予保留。详见文末「原项目信息」。

---

## 界面预览

| 首页看板 | 月历总览 |
| --- | --- |
| ![首页看板](docs/screenshots/home.png) | ![月历总览](docs/screenshots/calendar-month.png) |
| **周视图** | **课程表** |
| ![周视图](docs/screenshots/calendar-week.png) | ![课程表](docs/screenshots/timetable.png) |

<p align="center">
  <img src="docs/screenshots/mobile-home.png" width="260" alt="手机首页">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile-timetable.png" width="260" alt="手机课程表">
</p>

---

## 功能

| 模块 | 说明 |
| --- | --- |
| **任务 / 记事** | 任务需确认完成；记事只作记录，保存即归档、不发送通知；待办卡片显示创建到结束时间 |
| **清单与提醒** | 多清单、优先级、重复提醒（含农历）、逾期提醒、提醒@他、垃圾箱恢复 |
| **视图** | 列表、全屏日历（公历/农历/节气/节日；周视图连续色块、竖排标签、唯一配色、今天流光）、首页看板、倒计时卡片 |
| **课程表** | 按周排课，新一周自动沿用上一周最新课程，已删除课程不带走；课程与课外活动分色，支持打印；手机默认只看今天、日期条切换；可按账号批量共享多张表（只读 / 读写）；课程备注自动收进随手记事本，可按「课程备注」筛选 |
| **养车录** | 侧栏固定页面（偏好设置「功能开关」里的「养车录」开关，默认开）：保养、维修、改装、审车、保险、修车、装饰等记录，按车辆/类型筛选，记录里程、花费、耗材、商家与备注；顶部汇总累计/今年花费、最近里程与平均每次，按月分组；数据按账号隔离并随双机同步 |
| **随手记事本** | 随手记录，按时间倒序归档，可搜索 |
| **人生要有仪式感** | 生日、纪念日、节日、考试倒计时卡片，公历与农历双行显示（干支年份、彩色日期胶囊，「每年」跟随创建历法）；黑卡/水晶卡面，文字与图标按实际背景（透明度、背景图、蒙板、页面底色）自动适配深浅，图标可在编辑里更换，内置节日图标库 |
| **信用卡账单** | 多卡管理，账单日/还款日/额度/本期金额，临近还款日变色提醒；更多菜单点按展开 |
| **通知渠道** | 站内消息、电子邮件、飞书机器人、QQ 机器人；支持免打扰；邮件同时用于找回密码（手机短信已取消） |
| **AI 小秘** | 桌面端可拖动悬浮球入口（记住位置）、点击展开右侧浮窗且不遮挡正文；接入多家模型服务商，可选模型；基于工作数据回答问题，逐条带 `[编号]` 与可展开「数据来源」，回答前做引用与数字校验，不合格重答/退回数据草稿；支持改名 |
| **打赏** | 顶栏鎏金咖啡杯入口，独立打赏页；微信 / 支付宝赞赏码，赞赏完全自愿，不影响功能与更新 |
| **数据与同步** | 本机/WebDAV 每日自动备份、整库与上传文件恢复、导入导出、双机同步；手机日历只读 ICS 订阅与 .ics 导入；垃圾箱可手动清空或按天数自动清空 |
| **升级与数据安全** | 偏好设置 → 更多顶部说明：只要保留数据目录，正常升级不会清空账号、提醒/记事、信用卡、课程表、养车录、仪式感卡片、上传图片与个人偏好；数据库结构自动迁移。并提示升级前备份、保留数据目录/数据卷、不支持降级，以及旧版直接端口安装切到飞牛应用中心版时的数据目录迁移 |
| **打印** | 日历整月打印，或切换列表按行打印；可调方向、字号、标题与打印列 |
| **多端** | 桌面与手机自适应，支持 PWA 安装；手机底部「提醒」直达提醒@他，悬浮新建按当前频道分流 |

上游自带的能力（到点催办、重复提醒、多邮箱通知、飞牛一键登录等）全部保留。

---

## 最近更新（0.47.1 → 0.55.0）

> 逐条的开发记录在 [`ops/待发布改动.md`](ops/待发布改动.md)，部署记录在
> [`ops/deployment-README.md`](ops/deployment-README.md)。

| 版本 | 迭代内容 | 修的问题 |
| --- | --- | --- |
| 0.55.0 | **养车录上线 + 信用卡账单与卡片清晰度完善**：新增「养车录」固定页面与功能开关（保养/维修/改装/审车/保险/修车/装饰等记录，里程、花费、耗材、筛选统计、双机同步）；信用卡打印日期范围与「隐藏0记录」；仪式感卡片按实际背景自动适配文字/图标颜色，年份与「还有 / 天」更清楚；偏好设置新增「升级软件是否会丢失数据」说明；侧栏设置菜单加边框 | 暗卡深字看不清、浅色卡年份发白；设置菜单与背景融在一起等 |
| 0.54.0 | **信用卡计算口径修正**：本期应还优先用银行账单金额（填了本期金额），没填才用本期刷卡合计；已用/可用、未还/另有/待还/还款计划统一口径；信用额度 0 显示未填/— | 信用卡「账单 + 刷卡」重复计算、已用与未还漏算 |
| 0.53.0 | **信用卡还款金额可为 0**：还款按钮弹窗可填 0 或小于应还，已还可撤销；还款与分期还款合并为一个按钮内的两个页签；新增信用卡账单打印 | 只能按应还全额还款；还款与分期入口分散 |
| 0.52.2 | **信用卡刷卡记账与账单**：刷卡金额/备注、账单弹窗、信用额度与刷卡明细台账；「本期金额」收进更多；手动银行在卡面显示名称；同步对端地址只填 IP 自动补端口/路径；快速新建支持补记历史日期 | 缺少刷卡与账单视图；跨月/手动银行显示与同步地址不完整 |
| 0.52.1 | **AI 思考控制合并**：对话面板只留一行「思考：关/简洁/详细」；后台只保留「开启思考」+「思考度（低/中/高）」，去掉重复的显示档和「关」 | 用户 2026-12-07：两个控件功能重复，合并 |
| 0.52.0 | **AI 思考度**：模型设置新增「开启思考」总开关与思考度（关/低/中/高）；对话面板可临时切换思考度，关掉时 Ollama 走 `reasoning_effort:none`、回答更快；低/中/高按上游支持发送 | 用户 2026-12-07：优化 AI，增加思考度开关 |
| 0.51.4 | **新装实例自动补建信用卡栏目**：`credit_card_enabled` 开启时读取清单会 ensure「信用卡账单」固定栏目，新装/数据为空的账号侧栏不再缺信用卡入口；关掉仍隐藏、不删数据 | 用户 2026-12-07：安装后没有信用卡 |
| 0.51.3 | **修复栏目功能开关关闭后打不开**：保存回执改为落到「栏目」页自己的设置卡片，修掉开关一直禁用、无法再打开的问题；失败时开关回退到已保存值，信用卡栏目可重新打开 | 用户 2026-12-07：功能开关关闭后打不开，信用卡页面不显示 |
| 0.51.2 | **AI 浮窗四周边距统一 + 飞牛登录按钮按来源显隐**：取消贴顶贴底，浮窗四周各 16px，面板内四边内边距统一 16px；「使用飞牛 NAS 登录」只在飞牛网关域（桌面/应用中心/手机 App）显示，直连/外部端口隐藏；个人设置页显示飞牛账号关联状态（0.51.1 随本版发布） | 浮窗贴边/内边距不一致；外部端口点了飞牛登录走不通 |
| 0.51.1 | **个人设置页增加「飞牛账号」关联说明**：已关联时显示绑定的飞牛账号用户名，未关联时说明登录页绑定方式；新增只读接口 `GET /api/auth/fnos/binding` | 用户绑定成功后不知道在哪看/怎么说明 |
| 0.51.0 | **应用中心版飞牛账号关联 / 直接登录；AI 小秘自动处理思考模型**：商店版改走飞牛统一网关，登录页可用「使用飞牛 NAS 登录」把已有应用账号与飞牛账号关联，之后从桌面 / 应用中心打开免密进入；本地 qwen3.5:4b 这类思考模型只出思维链时自动关思考重答；SW 作用域收窄到应用前缀 | 商店版没有飞牛登录/绑定入口；「写今年的年报」等长回答只得到「只输出了思考过程」 |
| 0.50.1 | **修复首页看板时间段任务的结束时间/倒计时**：结束、倒计时、24 小时标红、逾期天数改用 `end_at`，不再把开始时间当结束；首页的「12/8 – 12/12」任务现在与列表、日历、详情一致显示 12/12 23:59 和剩余 12 天 | 首页把时间段任务的开始时间 12/8 08:24 写成结束、剩余少算成 7 天，与其它页面不一致 |
| 0.50.0 | **打赏页面 + 鎏金咖啡杯入口**：全站只保留顶栏一个鎏金咖啡杯入口，点开是独立打赏页；微信 / 支付宝真实赞赏码，深色 / 浅色与手机自适应，赞赏完全自愿、不影响任何功能。手机「清单」托盘里的自建清单图标统一为与其它栏目同一套尺寸 | 打赏入口分散、占位收款码；手机清单托盘图标与同弹层其它栏目不一致 |
| 0.49.0 | **AI 小秘更严谨 + 透明度按设备分开**：工作数据逐条编号（`[1]` 汇总、`[n]` 明细），回答带 `[n]` 且下方可展开「数据来源」逐条核对；服务端校验引用编号与完成/未完成/逾期/记事/清单/课程数量（含中文数字），不合格带原因重答一次，仍不合格退回真实数据草稿；空数据明确说「没有相关记录」。手机菜单栏保持 ≥96% 不透明，桌面/电视/触屏电脑恢复跟随「卡片透明度」并保留毛玻璃。另含提醒编辑页精简（只留标题/备注/时间/类型/清单/重复） | AI 答非所问、捏造数据/数字、引用无出处、没数据也编；电视/触屏电脑侧栏被手机透明度下限误伤；提醒编辑页字段过多 |
| 0.48.4 | **手机栏目可自定义**：偏好设置「手机」里可设「打开应用先显示」哪一页（首页/待办/计划/提醒@他），底部导航 5 个栏目可拖拽排序（↑↓ 微调）、恢复默认、预览确认后生效；顺序与首屏按人保存 | 手机底栏顺序固定、首屏只能固定首页 |
| 0.48.3 | **手机导航栏更清楚、打开就是首页**：手机/平板顶栏、抽屉菜单、底部标签栏背景不透明度最低 96%（桌面仍跟随卡片透明度）；手机冷启动直接进首页看板 | 低卡片透明度下手机菜单文字看不清；手机打开应用时先闪一下「待办」 |
| 0.48.2 | **信用卡、时间线与打印细节收口**：还款日精确到年月日；卡片透明度覆盖信用卡卡面/首页/通知/垃圾箱/提醒@他/通知方式/快速新建卡/课表七天格子；周视图未完成待办收在当天 23:59、完成时截到完成时刻；打印新增「开始时间」列；图标栏去掉系统清单箭头 | 卡片透明度多页不生效、周视图线段 +24 小时溢出第二天、时间段条带旧行为说明不一致 |
| 0.48.1 | **主题/背景、日历、AI、通知的一轮完整收口**：页面渐变/星空、亮度与卡片透明度、深色可读性；日历单击查看、月历 `+N 条…`；AI Markdown/统一提示词/浮窗；邮箱发件配置与真实 SMTP 测试；同日任务提醒；取消短信并清理旧数据 | 编辑器方向统一、单击任务查看页、计划开始时间校验、月历折叠/重叠、深色顶栏/卡片对比度、侧栏排序/分隔线、手机首屏固定首页；全量回归基线已扩到 119 套件；日历卡片/顶栏/透明度同日收口 |
| 0.48.0 | **AI 入口改成桌面悬浮球**：右下角可拖动、拖完记住位置，点击展开右侧浮窗；浮窗不铺遮罩、正文让出等宽槽；窄桌面展开时侧栏自动收成图标栏 | 侧栏「呼叫小秘」占位置、桌面没有可随手拖动的入口；手机端保持原有顶栏图标 + 全屏抽屉不变 |
| 0.47.7 | — | 新建卡片芯片行的「清空」去掉（它把日期清成空、任务存成无日期），日期只剩相对芯片与「选择日期」两个来源 |
| 0.47.6 | 文档与发行：README 增加「最近更新」与「边界关系」，补全 CHANGELOG；打 Linux 发行包与新镜像 | 代码无功能性改动 |
| 0.47.5 | — | AI 对话超时只回「Request failed with status code 502」：前端改为显示服务端原因，超时文案带出秒数并提示调大；两台超时 60 → 180 秒（qwen3:8b 写周报实测 90 秒级） |
| 0.47.4 | 信用卡分期：只有做了分期的卡显示「分期 第 x/N 期」，已还清不显示；分期弹窗可手工改每期费率（默认官方口径），「保存到卡片」后卡面显示进度 | 原来按开卡月份算的「第 N 期」全部取消（跟分期无关，容易误读） |
| 0.47.3 | — | 打开编辑面板还没加载完就按回车会提交空表单，把新建备注清空；现改为未加载完不保存（并从备份恢复了被清空的备注） |
| 0.47.2 | 备注真正合成一处：编辑属性里一条可编辑的合并文本（保存时拆回两处），打印新增合并「备注」列且默认勾选 | 编辑面板与打印里两条备注分离、只能编辑一条 |
| 0.47.1 | 「新建备注 / 完成备注」按时间戳拼接：列表已完成行、已完成页、编辑面板、导出都能看到两段 | 新建卡片久置后提交误报「结束时间不能早于现在」（到期时间按提交时刻重算）；logo 与主按钮补纯色兜底底（渐变失效时不再变白块）；导出 CSV 支持单元格内换行 |

## 边界关系

本仓库是「工作序记」的应用本体，负责从代码到部署的全部实现。下面说清它改了什么、
不碰什么，以及发版时要同步哪些仓库。

### 本仓库负责（随本仓库提交变化）

| 范围 | 内容 |
| --- | --- |
| 后端 | `server/` Go 服务：提醒/清单、信用卡、课程表、双机同步、备份恢复、AI 助手代理、打印与导出 |
| 前端 | `web/` Vue 3 应用：列表、日历/周视图、首页看板、信用卡、课程表、仪式感、设置与 AI 面板 |
| 构建与部署 | `Dockerfile*`、`docker-compose.yml`、`scripts/`、`ops/`（部署记录、离线包模板、数据校验脚本） |
| 回归测试 | `browser-harness/`（同仓库维护的浏览器用例，随功能同步更新） |
| 发行产物 | `release/`（本地产物，已 git 忽略）；README 截图见 `docs/screenshots/` |

### 本仓库不负责 / 只读

| 对象 | 关系 |
| --- | --- |
| `reminders-upstream/` | 上游 [TechFunWay/reminders](https://github.com/TechFunWay/reminders) 的只读快照，是衍生的来源；不向上游提交、也不改它 |
| 外部模型服务 | 本机或自建 Ollama（如 `http://localhost:11434/v1`）或各云厂商 API，由「系统配置 → AI 助手」配置，不属于本仓库代码 |
| fnOS 系统与统一网关 | 通过 `fnpack/` 打包接入，系统本身不修改 |

### 发布

| 产物 | 位置 | 触发时机 |
| --- | --- | --- |
| 源码与 git tag | <https://github.com/magicindex/workordernote> | 每次发版 |
| 镜像 `:<版本>` / `:latest` | `ghcr.io/magicindex/workordernote` | 发版构建后推送 |
| 发行包（Linux tar / fnOS fpk / compose / 截图） | <https://github.com/magicindex/workordernote/releases> | 每次发版 |

> 自建部署的内部运维细节（本机部署路径、同步拓扑、回归流程）在仓库外维护，不在本 README 里。

## 技术栈

- 后端：Go 1.26 + Gin + GORM + SQLite（CGO）
- 前端：Vue 3 + TypeScript + Vite + Tailwind CSS
- 部署：单二进制或 Docker；数据全部落在本地数据目录

## 快速开始（Docker Compose）

镜像发布在仓库自带的容器仓库，可直接拉取：

```bash
docker pull ghcr.io/magicindex/workordernote:0.52.1
```

### 用仓库里的 compose 文件安装

```bash
mkdir -p ~/workordernote && cd ~/workordernote
curl -fsSLO https://raw.githubusercontent.com/magicindex/workordernote/main/docker-compose.yml
docker compose up -d
```

启动后访问 `http://<主机>:8906`，首次打开按页面提示注册管理员账号。

### compose 内容

仓库根目录的 `docker-compose.yml` 已指向当前版本镜像：

```yaml
services:
  workordernote:
    image: ghcr.io/magicindex/workordernote:0.52.1
    container_name: workordernote
    # 数据目录属主是 1000:1001 时必须对齐，否则容器写不进 SQLite 且不报错
    user: "1000:1001"
    ports:
      - "8906:8906"
    volumes:
      - workordernote-data:/app/data
      - /etc/localtime:/etc/localtime:ro
    environment:
      - ENV=release
      - DATA_DIR=/app/data
      - TZ=Asia/Shanghai
    command: ["-data-dir", "/app/data", "-web-dir", "./static/dist", "-log-console"]
    restart: unless-stopped
    labels:
      com.centurylinklabs.watchtower.enable: "false"

volumes:
  workordernote-data:
```

- **数据**：默认存命名卷 `workordernote-data`；想改用本机目录，把 `workordernote-data:/app/data` 换成 `./data:/app/data`，并确保 `user` 与目录属主一致。
- **属主**：`user` 要与数据目录属主一致（常见为 `1000:1001`），否则 SQLite 写入会静默失败。
- **端口**：宿主 8906 被占用时，改 `"8906:8906"` 左侧的端口。
- **watchtower**：若本机运行 watchtower，`watchtower.enable=false` 可避免被上游镜像覆盖。
- **飞牛 NAS**：也可用 Release 里的 `*.fpk` 或离线包安装，无需联网拉镜像。

### 日常操作

```bash
docker compose logs -f        # 查看日志（compose 里已带 -log-console）
docker compose ps             # 查看状态
docker compose down           # 停止并删除容器，数据卷保留
```

升级时，把 compose 里的镜像 tag 改成新版本，再执行：

```bash
docker compose pull && docker compose up -d
```

## 本地开发

```bash
# 构建 Vue 前端、复制到后端静态目录、构建并启动 Go 后端
make dev

# 仅构建
make build

# 跑测试
cd server && go test ./...
```

## 构建 Docker 镜像

上游的 `Dockerfile` 在部分内网环境拉不到 `alpine:3.20`、`npm`/`go` 官方源也不通，
因此本仓库提供了 `Dockerfile.custom`：改用本地可用的 `alpine:latest`（与
`golang:1.26-alpine` 同为 3.24.x，musl ABI 匹配），并把包源换成国内镜像
（apk → mirrors.aliyun.com，npm → registry.npmmirror.com，go → goproxy.cn），
运行阶段的 ca-certificates 与 tzdata 从已有镜像 COPY。

```bash
docker build -f Dockerfile.custom \
  --build-arg VERSION=$(cat VERSION) \
  --build-arg BUILD_TIME=$(date +%Y-%m-%dT%H:%M:%S) \
  --build-arg GIT_COMMIT=$(git rev-parse --short HEAD) \
  -t workordernote:$(cat VERSION) .
```

> tzdata 不是可选项：服务端多处调用 `time.LoadLocation("Asia/Shanghai")`，
> 缺失时返回 `nil`，紧接着的 `now.In(loc)` 会 panic。

## fnOS 应用包（应用中心）

两套 fnOS 包，各有一个构建脚本：

- 本地安装包（原生 + 统一网关）：`scripts/build-fnpack.sh` →
  `release/<VERSION>/workordernote_<VERSION>_amd64.fpk`，包名 `workordernote`，端口 8906；
- 应用中心上架包（Docker + 统一网关）：`scripts/build-store-fnpack.sh` →
  `release/<VERSION>/com.cyberzero.workordernote_<VERSION>_amd64.fpk`，包名 `com.cyberzero.workordernote`；
  - 镜像 `ghcr.io/magicindex/workordernote:<VERSION>` 不进包，compose 以
    `-fnos-app -gateway-prefix /app/com-cyberzero-workordernote-main -gateway-socket ...` 启动，
    数据在 `${TRIM_PKGVAR}/data`（容器内 `/appdata/data`）；
  - 包内带一份按 `/app/com-cyberzero-workordernote-main/` 构建的前端（约 1 MB 签名包），
    容器用 `-web-dir /web` 指向它，所以同一个镜像不用为新前缀再发 tag；
  - 上架包必须使用当前开发者证书签名，包内包含 `META-INF/signature.json`、`checksums.json`、
    `developer.crt`。

**飞牛账号关联 / 直接登录**：应用中心版运行在飞牛统一网关下，登录页会出现「使用飞牛 NAS
登录」；当前飞牛账号尚未关联时，用已有应用账号登录并绑定（或首次创建），之后从飞牛桌面 /
应用中心打开应用会由网关注入的 `X-Trim-*` 身份直接登录，不再重复输入账号密码。这也是
0.50.1 直接端口版所没有的能力。

```bash
# 应用中心签名包（需先 fnpack cert import）
bash scripts/build-store-fnpack.sh

# 本地自检：不签名、输出到 tmp/，不要上传
OUT_DIR=tmp/store-fnpack FNOS_NOSIGN=1 bash scripts/build-store-fnpack.sh
```

> 从 0.50.1 的直接端口版升级时注意数据目录：旧 compose 把 `${TRIM_PKGVAR}/data`
> 挂到 `/data`，而镜像默认写 `/app/data`，旧数据实际不在挂载点里。升级前按
> [`fnpack-store/README.md`](fnpack-store/README.md)「从 0.50.1 商店包升级」一节迁移。

## 版本号规则

- **软件版本**：根目录 `VERSION` 文件，格式 `主版本号.小版本号.修正号`。
  对外展示与 `web/src/data/release-notes.ts` 里的迭代说明保持同步。
- **数据库结构版本**：`server/database/Upgrades` 与 `server/reminder/register.go` 里注册的升级条目，
  **只增不改**。继承自上游的 `0.1.2 / 0.3.0 / 0.3.2` 三条保留原编号，
  由 `database.inheritedUpstreamUpgrades` 豁免版本比较——否则切换到本分支后，
  启动时会因「数据库 schema 比程序新」而拒绝服务。

发新版时：改 `VERSION` → 在 `release-notes.ts` 最前面加一条迭代说明 → 如有表结构变更，
在 `register.go` 追加一条 `database.Upgrade`。

## 运行日志

```bash
docker compose logs -f          # 需要 -log-console（compose 示例里已带）
./verify-data.sh                # 数据体检：表数量、行数、integrity_check
```

---

## 回归测试与部署运维

| 目录 | 说明 |
| --- | --- |
| `browser-harness/` | **浏览器回归套件**（39 个套件 / 1000+ 项断言）：登录、列表与日历、信用卡账单、记事本、仪式感卡片、通知弹窗、清单排序、免打扰与逾期提醒、卡片背景图、双机同步、离线包安装……跑之前先 `cd browser-harness && npm install`，用法见该目录的 `README.md` 与 `run-all.sh`。 |
| `ops/` | **部署与发版**：部署记录与逐版本变更、发版台账（`待发布改动.md`）、离线包打包脚本与模板、数据体检脚本。入口见 `ops/README.md`。 |

常用的两条：

```bash
# 全量回归（默认打沙箱 8908；也可指向刚起好的临时容器）
APP_URL=http://127.0.0.1:8908 bash browser-harness/run-all.sh

# 打 Docker 离线一键安装包（默认读仓库 VERSION）
bash ops/build-offline-package.sh
```

---

## 原项目信息

| 项目 | 内容 |
| --- | --- |
| 上游项目 | [TechFunWay/reminders](https://github.com/TechFunWay/reminders) |
| 上游作者 | 科技智趣坊（TechFunWay） |
| 许可 | MIT License，见 [LICENSE](LICENSE) |
| 本项目 | WorkOrderNote（工作序记），基于上游衍生开发 |

本衍生作品遵循上游的 MIT 许可，保留原始版权声明；上游项目名称、作者与链接
均如实标注，未作删改。上游的能力与设计成果归原作者所有。

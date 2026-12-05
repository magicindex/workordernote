# fnpack-store — 飞牛应用中心（软件商店）上架包

应用中心版用 **Docker + 飞牛统一网关** 交付：镜像不进包（开发者中心有包大小限制），
包内只放编排文件、入口配置和按网关前缀构建的前端。

| 项 | 值 |
| --- | --- |
| 包名 | `com.cyberzero.workordernote` |
| 网关前缀 | `/app/com-cyberzero-workordernote-main`（不含点号，避免公开路径里的点） |
| 网关 Socket | `${TRIM_APPDEST}/app.sock` → 容器内 `/app/target/app.sock` |
| 镜像 | `ghcr.io/magicindex/workordernote:<VERSION>`（与普通 Docker 版同一个镜像） |
| 数据 | `${TRIM_PKGVAR}/data`（挂载 `${TRIM_PKGVAR}`，容器内 `/appdata/data`） |
| 前端 | 包内 `app/web`（以 `VITE_BASE_PATH=<网关前缀>/` 构建），挂载到容器 `/web` |

## 为什么前端要单独构建

同一份 Go 二进制既能在普通 Docker 的根路径 `/` 下跑，也能在飞牛网关的
`/app/<前缀>/` 下跑；但 Vite 产物的资源地址是**编译期**写死的。所以应用中心包
里带一份网关前缀构建的前端（约 0.9 MB 压缩），启动时用 `-web-dir /web` 指向它，
镜像本身不需要为新前缀再发一个 tag。

## 账号关联 / 飞牛账号直接登录

容器以 `-fnos-app` 启动并监听统一网关 Socket，飞牛在转发时校验 NAS 登录态并注入
`X-Trim-Userid / X-Trim-Username / X-Trim-Isadmin`。应用侧：

- 登录页出现「使用飞牛 NAS 登录」；当前飞牛账号还没关联时，页面会要求登录已有
  应用账号并绑定（`POST /api/auth/fnos/bind`，`mode=bind`），或首次创建（`mode=register`）；
- 关联成功后，从飞牛桌面 / 应用中心打开应用，服务端直接用网关注入的 NAS 身份
  认出已关联的应用账号（`GatewayIdentityUser`），**无需再输账号密码**；

## 构建

```bash
# 默认写到 release/<VERSION>/，正式上架前用 fnpack 签名的包
bash scripts/build-store-fnpack.sh

# 本地自检（不签名、输出到 tmp/），不要上传
OUT_DIR=tmp/store-fnpack FNOS_NOSIGN=1 bash scripts/build-store-fnpack.sh
```

### 从 0.50.1 商店包升级

0.50.1 的商店包 compose 把 `${TRIM_PKGVAR}/data` 挂到了 `/data`，但镜像默认的
数据目录是 `/app/data`，所以那版实际数据落在容器的 `/app/data`（匿名卷或手工挂载）。
新版把 `${TRIM_PKGVAR}` 整体挂进容器，应用数据在宿主 `${TRIM_PKGVAR}/data`
（实际路径形如 `/vol1/@appdata/com.cyberzero.workordernote/data`）。升级前先把
旧数据（例如原手工挂载的宿主目录）拷到这个目录，再启动新版，否则会看到「首次安装」页：

```bash
sudo mkdir -p /vol1/@appdata/com.cyberzero.workordernote/data
sudo cp -a <旧数据目录>/. /vol1/@appdata/com.cyberzero.workordernote/data/
# 容器以应用包用户运行：数据属主要对齐，否则 SQLite 打不开
sudo chown -R docker-workordernote:docker-workordernote /vol1/@appdata/com.cyberzero.workordernote/data
```

发布前确认 `ghcr.io/magicindex/workordernote:<VERSION>` 已经推好，并在真机安装
`release/<VERSION>/com.cyberzero.workordernote_<VERSION>_amd64.fpk` 验证：
从应用中心打开 → 登录页出现飞牛按钮 → 关联已有账号 → 刷新 / 重开仍是登录态。

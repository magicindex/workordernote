#!/bin/bash
# 构建飞牛应用中心（软件商店）上架包：Docker + 飞牛统一网关。
#
# 与 scripts/build-fnpack.sh（本地原生包）的区别：
#   · 包名是商店包名 com.cyberzero.workordernote，不是 workordernote；
#   · 交付方式是 Docker Compose，Go 二进制在镜像里，不进包；
#   · 前端必须按网关前缀构建并随包分发（镜像里那份是根路径版），
#     容器以 -web-dir /web 指向包内前端；
#   · 入口是统一网关 iframe（gatewayPrefix + gatewaySocket），不再指向直连端口。
#
# 用法：
#   bash scripts/build-store-fnpack.sh                 # 签名包，输出到 release/<VERSION>/
#   OUT_DIR=tmp/store-fnpack FNOS_NOSIGN=1 bash ...    # 本地自检（不签名，勿上传）
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

VERSION="$(tr -d '\n' < VERSION)"
STORE_APPNAME="com.cyberzero.workordernote"
STORE_CONTAINER="workordernote-store"
# 网关公开路径不含点号（飞牛文档：公开路径中避免点号；同机其它商店版应用同样
# 用连字符形式）。必须与 app/docker/docker-compose.yaml 的 -gateway-prefix、
# app/ui/config 的 gatewayPrefix、前端 VITE_BASE_PATH 完全一致。
STORE_GATEWAY_PREFIX="/app/com-cyberzero-workordernote-main"
STORE_GATEWAY_SOCKET="app.sock"
BUILD_TIME="$(date +%Y-%m-%dT%H:%M:%S)"
GIT_COMMIT="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"

OUT_DIR="${OUT_DIR:-${ROOT_DIR}/release/${VERSION}}"
BUILD_DIR="${ROOT_DIR}/tmp/store-fnpack-${VERSION}"
TARGET_FPK="${OUT_DIR}/${STORE_APPNAME}_${VERSION}_amd64.fpk"
# 默认输出目录按版本号分；同名签名包已存在时拒绝覆盖——release/<旧版本>/ 里的
# fpk 往往是开发者中心已上传、校验和写进文档的那一份，不能被本地重打覆盖。
# 未签名包（本地自检）不受限。
if [ -f "${TARGET_FPK}" ] && [ "${FORCE:-0}" != "1" ] && [ "${FNOS_NOSIGN:-0}" != "1" ]; then
  echo "Error: ${TARGET_FPK} 已存在；正式发版请先 bump VERSION，或 FORCE=1 覆盖" >&2
  exit 1
fi
PACK_DIR="${BUILD_DIR}/pkg"
WEB_DIR="${BUILD_DIR}/web"

echo "Building store frontend (base ${STORE_GATEWAY_PREFIX}/) ..."
rm -rf "${WEB_DIR}"
if [ ! -d web/node_modules ]; then
  echo "Installing frontend dependencies ..."
  npm --prefix web ci
fi
VITE_FNOS_APP=true VITE_BASE_PATH="${STORE_GATEWAY_PREFIX}/" \
  npm --prefix web run build -- --outDir "${WEB_DIR}"

# 前缀必须真的写进产物：否则装到网关下就是白屏 / 404。
if ! grep -q "${STORE_GATEWAY_PREFIX}/assets/" "${WEB_DIR}/index.html"; then
  echo "Error: 前端产物没有带上网关前缀 ${STORE_GATEWAY_PREFIX}/" >&2
  exit 1
fi

echo "Assembling package ..."
rm -rf "${PACK_DIR}"
mkdir -p "${PACK_DIR}"
cp -a fnpack-store/. "${PACK_DIR}/"
# 模板里的说明与 changelog 源文件不随包分发（changelog 已注入 manifest）。
rm -f "${PACK_DIR}/README.md" "${PACK_DIR}/changelog" "${PACK_DIR}/wizard/.gitkeep" "${PACK_DIR}/app/ui/images/.gitkeep"
rm -rf "${PACK_DIR}/app/web"
mkdir -p "${PACK_DIR}/app/web" "${PACK_DIR}/app/ui/images"
cp -a "${WEB_DIR}/." "${PACK_DIR}/app/web/"

# 图标与本地包共用一套源文件（64/256 入口图标 + 包图标）。
cp fnpack/ICON.PNG "${PACK_DIR}/ICON.PNG"
cp fnpack/ICON_256.PNG "${PACK_DIR}/ICON_256.PNG"
cp fnpack/ICON.PNG "${PACK_DIR}/app/ui/images/icon_64.png"
cp fnpack/ICON_256.PNG "${PACK_DIR}/app/ui/images/icon_256.png"

CHANGELOG="$(sed "s/__VERSION__/${VERSION}/g" fnpack-store/changelog)"

# 占位符替换（只替换已知的几个；manifest 是多行，用 Python 处理更稳）。
python3 - "$PACK_DIR" "$STORE_APPNAME" "$VERSION" "$STORE_CONTAINER" "$STORE_GATEWAY_PREFIX" "$STORE_GATEWAY_SOCKET" "$CHANGELOG" <<'PY'
import pathlib, sys

pack, appname, version, container, prefix, socket, changelog = sys.argv[1:]
replacements = {
    "__APPNAME__": appname,
    "__VERSION__": version,
    "__CONTAINER__": container,
    "__GATEWAY_PREFIX__": prefix,
    "__GATEWAY_SOCKET__": socket,
    "__CHANGELOG__": changelog.rstrip("\n"),
}
for path in pathlib.Path(pack).rglob("*"):
    if not path.is_file():
        continue
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        continue
    updated = text
    for old, new in replacements.items():
        updated = updated.replace(old, new)
    if updated != text:
        path.write_text(updated, encoding="utf-8")

leftovers = []
for path in pathlib.Path(pack).rglob("*"):
    if not path.is_file():
        continue
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        continue
    for placeholder in ("__APPNAME__", "__VERSION__", "__CONTAINER__", "__GATEWAY_PREFIX__", "__GATEWAY_SOCKET__", "__CHANGELOG__"):
        if placeholder in text:
            leftovers.append(str(path))
            break
if leftovers:
    raise SystemExit("未替换的占位符: " + ", ".join(leftovers))
PY

# 校验三处前缀一致，避免「入口在 A、容器在 B」这种装完才发现的问题。
COMPOSE_FILE="${PACK_DIR}/app/docker/docker-compose.yaml"
UI_CONFIG="${PACK_DIR}/app/ui/config"
for file in "${COMPOSE_FILE}" "${UI_CONFIG}"; do
  grep -q "${STORE_GATEWAY_PREFIX}" "${file}" || {
    echo "Error: ${file} 缺少网关前缀 ${STORE_GATEWAY_PREFIX}" >&2
    exit 1
  }
done
grep -q "ghcr.io/magicindex/workordernote:${VERSION}" "${COMPOSE_FILE}" || {
  echo "Error: compose 镜像 tag 与 VERSION=${VERSION} 不一致" >&2
  exit 1
}

# 统一权限：产物可能是在 umask 077 的终端里构建的（web 文件变成 700），
# 安装后容器以应用包用户运行时要能读到前端；a+rX 只补读权限、目录执行位。
chmod -R a+rX "${PACK_DIR}"

# 去掉 macOS / 编辑器元数据，避免进包。
find "${PACK_DIR}" -name '.DS_Store' -delete

echo "Packing fpk ..."
mkdir -p "${OUT_DIR}"
(
  cd "${PACK_DIR}"
  if [ "${FNOS_NOSIGN:-0}" = "1" ]; then
    fnpack build --nosign
  else
    fnpack build
  fi
)

SRC_FPK="${PACK_DIR}/${STORE_APPNAME}.fpk"
if [ ! -f "${SRC_FPK}" ]; then
  echo "Error: fnpack 没有生成 ${SRC_FPK}" >&2
  exit 1
fi
cp "${SRC_FPK}" "${TARGET_FPK}"

# 包内自检：前端、入口配置、编排文件都得在。
# 注意先落盘再 grep：`tar | grep -q` 在 pipefail 下会因 grep 提前退出、
# tar 收到 SIGPIPE（141）而误判失败。
tar -tzf "${TARGET_FPK}" > "${BUILD_DIR}/fpk-files.txt"
grep -qx 'app.tgz' "${BUILD_DIR}/fpk-files.txt" || {
  echo "Error: ${TARGET_FPK} 缺少 app.tgz" >&2
  exit 1
}
tar -xOzf "${TARGET_FPK}" app.tgz > "${BUILD_DIR}/app.tgz"
tar -tzf "${BUILD_DIR}/app.tgz" > "${BUILD_DIR}/app-files.txt"
grep -q '^web/assets/' "${BUILD_DIR}/app-files.txt" || {
  echo "Error: 包内前端缺少 web/assets（应用会白屏）" >&2
  exit 1
}
tar -xOzf "${BUILD_DIR}/app.tgz" ui/config > "${BUILD_DIR}/ui-config.json"
grep -q "${STORE_GATEWAY_PREFIX}" "${BUILD_DIR}/ui-config.json" || {
  echo "Error: 包内入口配置没有走统一网关" >&2
  exit 1
}

SHA256="$(sha256sum "${TARGET_FPK}" | awk '{print $1}')"
SIZE="$(stat -c %s "${TARGET_FPK}")"
echo
echo "Built ${TARGET_FPK}"
echo "  size   : ${SIZE} B"
echo "  sha256 : ${SHA256}"
echo "  version: ${VERSION} (commit ${GIT_COMMIT}, ${BUILD_TIME})"
if [ "${FNOS_NOSIGN:-0}" = "1" ]; then
  echo "  note   : 未签名包，仅供本地自检，不能提交开发者中心"
fi
echo "  提醒   : 发布前确认 ghcr.io/magicindex/workordernote:${VERSION} 已推送"

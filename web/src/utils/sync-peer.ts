// 双机同步「对端地址」的补全：应用中心版（飞牛网关域）的接口在
// /app/<应用前缀> 下；用户只填服务器 IP 时，自动补上端口与本机同样的路径。
//
// - 只填 192.168.3.200       → http://192.168.3.200:8907/app/<本机前缀>
// - 只填 192.168.3.200:8908  → http://192.168.3.200:8908/app/<本机前缀>
// - 填了完整路径              → 原样保留（对端路径不同/直连版时用）
// - 不写 http:// 会自动补上
// 本机前缀取自构建时的 BASE_URL：应用中心版是 /app/...，直连版是 /。
export function localSyncBasePath(): string {
  const base = import.meta.env.BASE_URL || '/'
  return base.replace(/\/+$/, '')
}

export function normalizeSyncPeerUrl(
  input: string,
  basePath: string,
  servicePort: string | number,
): string {
  let raw = String(input || '').trim()
  if (!raw) return ''
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) raw = 'http://' + raw
  try {
    const url = new URL(raw)
    if (!url.pathname || url.pathname === '/') {
      if (!url.port && servicePort) url.port = String(servicePort)
      if (basePath && basePath !== '/') url.pathname = basePath
    }
    return url.toString().replace(/\/+$/, '')
  } catch {
    return raw.replace(/\/+$/, '')
  }
}

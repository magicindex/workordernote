// 双机同步「对端地址」的补全：应用中心版（飞牛网关域）的接口在
// /app/<应用前缀> 下；只补路径，**不自动补端口**（端口可能变化，按对端实际端口填写）。
//
// - 只填 192.168.3.200:8908  → http://192.168.3.200:8908/app/<本机前缀>
// - 只填 192.168.3.200       → http://192.168.3.200/app/<本机前缀>（不补端口）
// - 填了完整路径              → 原样保留（对端路径不同/直连版时用，也可手动录入）
// - 不写 http:// 会自动补上
// 本机前缀取自构建时的 BASE_URL：应用中心版是 /app/...，直连版是 /。
export function localSyncBasePath(): string {
  const base = import.meta.env.BASE_URL || '/'
  return base.replace(/\/+$/, '')
}

export function normalizeSyncPeerUrl(input: string, basePath: string): string {
  let raw = String(input || '').trim()
  if (!raw) return ''
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) raw = 'http://' + raw
  try {
    const url = new URL(raw)
    if (!url.pathname || url.pathname === '/') {
      if (basePath && basePath !== '/') url.pathname = basePath
    }
    return url.toString().replace(/\/+$/, '')
  } catch {
    return raw.replace(/\/+$/, '')
  }
}

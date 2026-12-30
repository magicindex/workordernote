/**
 * 系统清单栏目的通用图标/名称偏好。
 *
 * 图标统一走 utils/list-icons.ts 的通用图标库；名称是侧栏/手机清单的显示名，
 * 不改后台/数据里的栏目本身。配置是两个用户级 JSON：
 *   system_list_icons  { [key]: iconKey }
 *   system_list_names  { [key]: 自定义名称 }
 */
import { LIST_ICONS } from './list-icons'

export type SystemNavKey = 'timetable' | 'carlog' | 'work' | 'cards' | 'notebook' | 'ceremony' | 'nudges'

export const SYSTEM_NAV_KEYS: SystemNavKey[] = [
  'timetable', 'carlog', 'work', 'cards', 'notebook', 'ceremony', 'nudges',
]

export const SYSTEM_NAV_DEFAULT_LABELS: Record<SystemNavKey, string> = {
  timetable: '课程表',
  carlog: '养车录',
  work: '工作提醒',
  cards: '信用卡账单',
  notebook: '随手记事本',
  ceremony: '人生要有仪式感',
  nudges: '提醒@他',
}

export const SYSTEM_NAV_DEFAULT_ICONS: Record<SystemNavKey, string> = {
  timetable: 'timetable',
  carlog: 'car',
  work: 'workplan',
  cards: 'card',
  notebook: 'notebook',
  ceremony: 'ceremony',
  nudges: 'bell',
}

const VALID_ICON_KEYS = new Set(LIST_ICONS.map((icon) => icon.key))

/** 读取系统栏目 JSON 映射：只接受已知栏目 key，值必须是非空字符串。 */
export function parseSystemNavMap(raw: unknown): Record<string, string> {
  let value: unknown = raw
  if (typeof raw === 'string') {
    try { value = raw ? JSON.parse(raw) : {} } catch { return {} }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const input = value as Record<string, unknown>
  const out: Record<string, string> = {}
  for (const key of SYSTEM_NAV_KEYS) {
    const entry = input[key]
    if (typeof entry === 'string' && entry.trim()) out[key] = entry.trim()
  }
  return out
}

export function systemNavLabel(key: string, custom: Record<string, string>): string {
  const fallback = SYSTEM_NAV_DEFAULT_LABELS[key as SystemNavKey] || key
  return custom[key] || fallback
}

export function systemNavIconKey(key: string, customIcons: Record<string, string>, workIcon: string): string {
  const fallback = SYSTEM_NAV_DEFAULT_ICONS[key as SystemNavKey] || 'list'
  if (key === 'work') return VALID_ICON_KEYS.has(workIcon) ? workIcon : fallback
  const picked = customIcons[key]
  return picked && VALID_ICON_KEYS.has(picked) ? picked : fallback
}

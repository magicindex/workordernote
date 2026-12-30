<template>
  <section class="surface rounded-2xl p-4 sm:p-6" data-system-placement-prefs>
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div class="min-w-0">
        <h3 class="text-sm font-bold text-foreground">系统栏目放在哪里</h3>
        <p class="mt-1 text-xs leading-5 text-muted-foreground">
          选择折叠进「系统清单」，还是拿到「我的清单」里独立显示；只影响你自己的侧栏。
        </p>
      </div>
      <span v-if="notice" class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-300" data-system-placement-notice>{{ notice }}</span>
    </div>

    <div class="mt-3 space-y-1.5">
      <div
        v-for="item in items"
        :key="item.key"
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface/50 px-3 py-2"
        :data-system-placement-row="item.key"
      >
        <div class="flex min-w-0 items-center gap-2">
          <span class="nav-symbol h-5 w-5" :class="item.tone">
            <ListIcon :name="systemNavIconKey(item.key, authStore.systemListIcons, authStore.workReminderIcon)" :size="20" />
          </span>
          <div class="min-w-0">
            <p class="text-xs font-bold text-foreground">{{ systemNavLabel(item.key, authStore.systemListNames) }}</p>
            <p class="text-[11px] text-muted-foreground">{{ enabled(item.key) ? '选择显示位置' : '栏目已关闭，先在下面打开' }}</p>
          </div>
        </div>
        <select
          class="input-field !h-8 !w-[9.5rem] !py-1 text-xs"
          :value="placement[item.key]"
          :disabled="!enabled(item.key) || savingKey === item.key"
          :data-system-placement-select="item.key"
          @change="setPlacement(item.key, ($event.target as HTMLSelectElement).value)"
        >
          <option value="system">折叠到系统清单</option>
          <option value="my">放到我的清单</option>
        </select>
      </div>
    </div>

    <p v-if="errorMsg" class="mt-2 text-[11px] font-medium text-destructive" data-system-placement-error>{{ errorMsg }}</p>

    <div class="mt-4 border-t border-border/70 pt-3" data-work-icon-prefs>
      <div class="flex flex-wrap items-center gap-3">
        <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-300">
          <ListIcon :name="authStore.workReminderIcon" :size="20" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="text-xs font-bold text-foreground">工作提醒图标</p>
          <p class="text-[11px] leading-4 text-muted-foreground">侧栏、手机清单与工作提醒页面共用；可随时更换。</p>
        </div>
        <button type="button" class="btn-secondary !h-8 !px-3 text-xs" data-work-icon-change @click="iconPickerOpen = true">
          更换图标
        </button>
      </div>
    </div>
  </section>

  <IconPickerDialog
    v-model="iconPickerOpen"
    :current="authStore.workReminderIcon"
    target-name="工作提醒"
    @select="setWorkIcon"
  />
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getAllConfigs, updateConfig } from '../api/config'
import { useAuthStore } from '../stores/auth'
import ListIcon from './ListIcon.vue'
import IconPickerDialog from './IconPickerDialog.vue'
import { parseSystemNavMap, systemNavIconKey, systemNavLabel } from '../utils/system-nav'

type SystemItemKey = 'timetable' | 'carlog' | 'work' | 'cards' | 'notebook' | 'ceremony' | 'nudges'
const authStore = useAuthStore()
const placement = ref<Record<SystemItemKey, 'system' | 'my'>>({
  timetable: 'system', carlog: 'system', work: 'system', cards: 'system', notebook: 'system', ceremony: 'system', nudges: 'system',
})
const savingKey = ref<SystemItemKey | ''>('')
const notice = ref('')
const errorMsg = ref('')
const iconPickerOpen = ref(false)

const items: { key: SystemItemKey; tone: string }[] = [
  { key: 'timetable', tone: 'bg-violet-500/12 text-violet-500' },
  { key: 'carlog', tone: 'bg-teal-500/12 text-teal-600 dark:text-teal-400' },
  { key: 'work', tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-300' },
  { key: 'cards', tone: 'bg-brand-500/12 text-brand-500' },
  { key: 'notebook', tone: 'bg-emerald-500/12 text-emerald-500' },
  { key: 'ceremony', tone: 'bg-rose-500/10 text-rose-500' },
  { key: 'nudges', tone: 'bg-sky-500/12 text-sky-500' },
]

function enabled(key: SystemItemKey): boolean {
  if (key === 'timetable') return authStore.timetableEnabled
  if (key === 'carlog') return authStore.carlogEnabled
  if (key === 'work') return authStore.workReminderEnabled
  if (key === 'cards') return authStore.creditCardEnabled
  if (key === 'notebook') return authStore.notebookEnabled
  if (key === 'ceremony') return authStore.ceremonyEnabled
  return authStore.nudgeEnabled
}

function parse(raw: string): Record<SystemItemKey, 'system' | 'my'> {
  const next: Record<SystemItemKey, 'system' | 'my'> = {
    timetable: 'system', carlog: 'system', work: 'system', cards: 'system', notebook: 'system', ceremony: 'system', nudges: 'system',
  }
  try {
    const data = raw ? JSON.parse(raw) : null
    if (data && typeof data === 'object') {
      for (const key of Object.keys(next) as SystemItemKey[]) {
        if (data[key] === 'my') next[key] = 'my'
      }
    }
  } catch { /* 按默认折叠 */ }
  return next
}

async function load() {
  try {
    const res = await getAllConfigs()
    placement.value = parse(String(res.data?.data?.system_list_placement || ''))
    authStore.setWorkReminderIcon(String(res.data?.data?.work_reminder_icon || 'workplan'))
    authStore.setSystemListIcons(parseSystemNavMap(res.data?.data?.system_list_icons))
    authStore.setSystemListNames(parseSystemNavMap(res.data?.data?.system_list_names))
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || '读取设置失败'
  }
}

async function setWorkIcon(icon: string) {
  if (!icon) return
  errorMsg.value = ''
  notice.value = ''
  try {
    const res = await updateConfig('work_reminder_icon', icon)
    if (res.data?.code === 0) {
      authStore.setWorkReminderIcon(icon)
      notice.value = '图标已保存'
      window.dispatchEvent(new CustomEvent('config-changed', { detail: { key: 'work_reminder_icon', value: icon } }))
      setTimeout(() => { notice.value = '' }, 2400)
    } else {
      errorMsg.value = res.data?.message || '保存失败'
    }
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || '保存失败'
  }
}

async function setPlacement(key: SystemItemKey, value: string) {
  const next = { ...placement.value, [key]: value === 'my' ? 'my' : 'system' } as Record<SystemItemKey, 'system' | 'my'>
  savingKey.value = key
  errorMsg.value = ''
  notice.value = ''
  try {
    const res = await updateConfig('system_list_placement', JSON.stringify(next))
    if (res.data?.code === 0) {
      placement.value = next
      notice.value = '已保存'
      window.dispatchEvent(new CustomEvent('config-changed', { detail: { key: 'system_list_placement', value: JSON.stringify(next) } }))
      setTimeout(() => { notice.value = '' }, 2400)
    } else {
      errorMsg.value = res.data?.message || '保存失败'
    }
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || '保存失败'
  } finally {
    savingKey.value = ''
  }
}

onMounted(() => { void load() })
</script>

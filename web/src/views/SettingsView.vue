<template>
  <div class="page-container mx-auto max-w-6xl animate-fade-in">
    <PageHeader title="偏好设置" description="管理你的个人功能配置" />

    <div v-if="errorMsg" class="surface mt-4 rounded-2xl px-5 py-3 text-sm text-destructive">
      {{ errorMsg }}
    </div>

    <div v-if="loading" class="mt-4 space-y-3">
      <div v-for="i in 4" :key="i" class="h-20 rounded-xl bg-muted animate-pulse"></div>
    </div>

    <template v-else>
      <div class="mt-5 flex gap-1 rounded-2xl border border-border/60 bg-muted/30 p-1" role="tablist" aria-label="偏好设置分类" data-settings-tabs>
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.key"
          :data-settings-tab="tab.key"
          class="flex-1 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition-colors"
          :class="activeTab === tab.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:bg-background/60 hover:text-foreground'"
          @click="activeTab = tab.key"
        >{{ tab.label }}</button>
      </div>

      <div v-show="activeTab === 'common' || activeTab === 'modules'" class="mt-4" data-settings-panel="config">
        <!-- 常用：外观 / 提醒两栏，外观卡底部带默认清单与背景设置 -->
        <ConfigGroupList
          v-show="activeTab === 'common'"
          ref="listRef"
          :items="items"
          :visible-groups="activeGroups"
          :columns="2"
          extra-group="appearance"
          @save="handleSave"
        >
          <template #group-extra>
            <div
              v-show="activeTab === 'common'"
              class="surface flex flex-col gap-2.5 rounded-2xl p-4 sm:flex-row sm:items-center sm:gap-3"
              data-default-list
            >
              <div class="min-w-0 flex-1">
                <h3 class="text-sm font-bold text-foreground">默认清单</h3>
                <p class="mt-1 text-xs leading-5 text-muted-foreground">
                  新建提醒没有指定清单时放这里；删除清单后，里面的提醒也会归到这里。
                </p>
              </div>
              <div v-if="lists.length" class="flex shrink-0 flex-wrap items-center gap-3">
                <select
                  v-model.number="defaultListId"
                  class="compact-input !w-auto min-w-[9rem]"
                  :disabled="savingDefault"
                  aria-label="默认清单"
                  @change="applyDefaultList"
                >
                  <option v-for="list in navLists" :key="list.id" :value="list.id">{{ list.name }}</option>
                </select>
                <span v-if="savingDefault" class="text-xs font-semibold text-muted-foreground">保存中…</span>
                <span v-else-if="defaultSaved" class="text-xs font-semibold text-emerald-500">已设为默认</span>
              </div>
              <p v-else class="text-xs text-muted-foreground">还没有清单。</p>
            </div>
            <BackgroundTonePrefs v-show="activeTab === 'common'" />
          </template>
        </ConfigGroupList>

        <!-- 栏目：左栏功能开关，右栏免打扰 + 系统栏目位置，右侧补满 -->
        <div v-show="activeTab === 'modules'" class="grid items-start gap-4 sm:gap-5 md:grid-cols-2" data-modules-two-cols>
          <ConfigGroupList ref="featureListRef" :items="featureItems" :columns="1" @save="handleSave" />
          <div class="space-y-4">
            <ConfigGroupList ref="dndListRef" :items="dndItems" :columns="1" @save="handleSave" />
            <SystemListPrefs />
          </div>
        </div>
      </div>

      <div v-show="activeTab === 'mobile'" class="mt-4" data-settings-panel="mobile">
        <!-- 手机栏目（用户 2026-11-19）：首屏页面 + 底部导航顺序，拖拽调整、预览确认后生效。 -->
        <MobileNavPrefs />
        <InstallAppCard heading="手机 App 设置说明" card-title="把工作序记加到手机主屏幕" mobile-only />
        <CalendarSyncCard :lists="navLists" />
      </div>

      <div v-show="activeTab === 'more'" class="mt-4" data-settings-panel="more">
        <UpgradeDataSafetyCard />
        <EmailSenderSettings v-if="authStore.isAdmin" />
        <AiPromptPrefs />

        <!-- 原项目信息：本应用是上游开源作品的衍生作品，按 MIT 许可保留出处与著作权 -->
        <div class="surface mt-4 rounded-2xl p-4 sm:p-6">
          <div class="flex items-start gap-3">
            <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-500/12 text-slate-500">
              <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 3 3 7.5 12 12l9-4.5L12 3ZM3 16.5 12 21l9-4.5M3 12l9 4.5 9-4.5" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </div>
            <div class="min-w-0">
              <h3 class="text-sm font-bold text-foreground">原项目信息</h3>
              <p class="mt-1 text-sm leading-relaxed text-muted-foreground">
                本应用（工作序记 / WorkOrderNote）基于开源项目
                <a class="font-semibold text-brand-600 hover:underline dark:text-brand-300" href="https://github.com/TechFunWay/reminders" target="_blank" rel="noreferrer">TechFunWay/reminders</a>
                衍生开发，遵循其 MIT 许可，原项目的著作权与出处均予保留。
              </p>
              <p class="mt-2 text-xs text-muted-foreground">
                上游项目：TechFunWay/reminders &nbsp;·&nbsp; 许可：MIT &nbsp;·&nbsp; 本项目：WorkOrderNote（工作序记）
              </p>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import ConfigGroupList from '../components/ConfigGroupList.vue'
import CalendarSyncCard from '../components/CalendarSyncCard.vue'
import InstallAppCard from '../components/InstallAppCard.vue'
import AiPromptPrefs from '../components/AiPromptPrefs.vue'
import EmailSenderSettings from '../components/EmailSenderSettings.vue'
import UpgradeDataSafetyCard from '../components/UpgradeDataSafetyCard.vue'
import SystemListPrefs from '../components/SystemListPrefs.vue'
import BackgroundTonePrefs from '../components/BackgroundTonePrefs.vue'
import MobileNavPrefs from '../components/MobileNavPrefs.vue'
import { getUserConfigMeta, updateConfig } from '../api/config'
import type { ConfigMeta } from '../api/config'
import { getLists, updateList, type ReminderList } from '../api/reminder'
import { useAuthStore } from '../stores/auth'
import { useThemeStore } from '../stores/theme'

type SettingsTab = 'common' | 'modules' | 'mobile' | 'more'
const activeTab = ref<SettingsTab>('common')
const tabs: { key: SettingsTab; label: string }[] = [
  { key: 'common', label: '常用' },
  { key: 'modules', label: '栏目' },
  { key: 'mobile', label: '手机' },
  { key: 'more', label: '更多' },
]

const items = ref<ConfigMeta[]>([])
const loading = ref(false)
const errorMsg = ref('')
const authStore = useAuthStore()
const listRef = ref<InstanceType<typeof ConfigGroupList> | null>(null)
// 「栏目」页的功能开关/免打扰是另外两个 ConfigGroupList 实例；保存后必须把
// 对应实例的 saving 复位，否则开关会一直 disabled（用户报「关闭后打不开」）。
const featureListRef = ref<InstanceType<typeof ConfigGroupList> | null>(null)
const dndListRef = ref<InstanceType<typeof ConfigGroupList> | null>(null)
const featureKeys = new Set(['credit_card_enabled', 'notebook_enabled', 'ceremony_enabled', 'timetable_enabled', 'carlog_enabled', 'work_reminder_enabled', 'nudge_enabled', 'trash_auto_clear_days'])
const dndKeys = new Set(['dnd_enabled', 'dnd_start_time', 'dnd_end_time'])
function listFor(key: string): InstanceType<typeof ConfigGroupList> | null {
  if (featureKeys.has(key)) return featureListRef.value
  if (dndKeys.has(key)) return dndListRef.value
  return listRef.value
}
const lists = ref<ReminderList[]>([])
// 默认清单只能从普通清单里选：信用卡账单是固定栏目，不适合当默认清单。
const navLists = computed(() => lists.value.filter((l) => l.template !== 'credit_card'))
const selectedGroups: Record<SettingsTab, string[]> = {
  common: ['appearance', 'reminder'],
  modules: ['features', 'dnd'],
  mobile: [],
  more: [],
}
const activeGroups = computed(() => selectedGroups[activeTab.value])
const featureItems = computed(() => {
  const list = items.value.filter((it) => it.group === 'features')
  // 「垃圾箱自动清空」放最下面（用户 2027-01-01 截图要求：和「工作提醒」调换位置，
  // 垃圾箱放最下面）。服务端按 key 字母序返回，这里只在页面展示时把这一项移到最后。
  const trash = list.filter((it) => it.key === 'trash_auto_clear_days')
  return [...list.filter((it) => it.key !== 'trash_auto_clear_days'), ...trash]
})
const dndItems = computed(() => items.value.filter((it) => it.group === 'dnd'))
const defaultListId = ref(0)
const savingDefault = ref(false)
const defaultSaved = ref(false)

onMounted(() => {
  loadMeta()
  loadLists()
})

// 默认清单是清单数据而不是配置项，所以走清单接口，不放进 ConfigGroupList。
async function loadLists() {
  try {
    const res = await getLists()
    lists.value = res.data?.data || []
    defaultListId.value = navLists.value.find(l => l.is_default)?.id || navLists.value[0]?.id || 0
  } catch {
    /* 清单读不到不影响其它偏好设置的加载 */
  }
}

async function applyDefaultList() {
  if (!defaultListId.value || savingDefault.value) return
  const previous = navLists.value.find(l => l.is_default)?.id
  if (previous === defaultListId.value) return
  savingDefault.value = true
  defaultSaved.value = false
  errorMsg.value = ''
  try {
    await updateList(defaultListId.value, { is_default: true })
    lists.value = lists.value.map(l => ({ ...l, is_default: l.id === defaultListId.value }))
    defaultSaved.value = true
    setTimeout(() => { defaultSaved.value = false }, 2500)
  } catch (err: any) {
    errorMsg.value = err.response?.data?.message || '设置默认清单失败'
    // 失败了就把下拉框拨回原来的默认清单，避免界面显示成已经改好
    defaultListId.value = previous || defaultListId.value
  } finally {
    savingDefault.value = false
  }
}

async function loadMeta() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await getUserConfigMeta()
    if (res.data?.code === 0) {
      // AI 入口样式已移到「更多 → AI 提示词」里，避免外观组重复出现。
      items.value = (Array.isArray(res.data.data) ? res.data.data : []).filter((it: ConfigMeta) => it.key !== 'assistant_entry_style')
    } else {
      errorMsg.value = res.data?.message || '加载配置失败'
    }
  } catch (err: any) {
    errorMsg.value = err.response?.data?.message || '网络错误'
  } finally {
    loading.value = false
  }
}

async function handleSave(key: string, value: string) {
  errorMsg.value = ''
  try {
    const res = await updateConfig(key, value)
    if (res.data?.code === 0) {
      const idx = items.value.findIndex((it) => it.key === key)
      if (idx >= 0) {
        items.value[idx] = { ...items.value[idx], value }
      }
      // 「信用卡账单 / 记事本栏目」是个人开关：侧栏那两行要立刻跟着变，不用重进页面。
      if (key === 'credit_card_enabled') {
        authStore.setCreditCardEnabled(value !== 'false')
      }
      if (key === 'notebook_enabled') {
        authStore.setNotebookEnabled(value !== 'false')
      }
      if (key === 'ceremony_enabled') {
        authStore.setCeremonyEnabled(value !== 'false')
      }
      if (key === 'timetable_enabled') {
        authStore.setTimetableEnabled(value === 'true')
      }
      if (key === 'carlog_enabled') {
        authStore.setCarlogEnabled(value !== 'false')
      }
      if (key === 'work_reminder_enabled') {
        authStore.setWorkReminderEnabled(value !== 'false')
      }
      if (key === 'nudge_enabled') {
        authStore.setNudgeEnabled(value !== 'false')
      }
      listFor(key)?.markSaved(key)
      // 让外壳（MainLayout）等常驻组件立刻响应外观类偏好：AI 入口样式、周起始日等。
      window.dispatchEvent(new CustomEvent('config-changed', { detail: { key, value } }))
      if (key === 'theme_mode') {
        const themeStore = useThemeStore()
        if (themeStore.mode !== value) {
          themeStore.setMode(value as 'light' | 'dark' | 'system' | 'sun')
        }
      } else if (key === 'sun_location') {
        // 位置改了就立刻重算：否则要点一下别的设置、或者刷新页面才生效。
        useThemeStore().setSunCity(value)
      }
    } else {
      errorMsg.value = res.data?.message || '保存失败'
      listFor(key)?.markFailed(key)
    }
  } catch (err: any) {
    errorMsg.value = err.response?.data?.message || '网络错误'
    listFor(key)?.markFailed(key)
  }
}
</script>

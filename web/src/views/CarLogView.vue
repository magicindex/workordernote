<template>
  <div class="page-container mx-auto max-w-6xl animate-fade-in" data-carlog-page>
    <PageHeader
      title="养车录"
      description="每次保养、维修、改装与花费都记在这里，车辆里程和耗材一目了然。"
    >
      <template #actions>
        <button type="button" class="btn-primary !h-9 !px-4 text-xs" data-carlog-add @click="openCreate">
          ＋ 记一笔
        </button>
      </template>
    </PageHeader>

    <div
      v-if="errorMsg"
      class="surface flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-sm text-destructive"
      role="alert"
      data-carlog-error
    >
      <span>{{ errorMsg }}</span>
      <button type="button" class="btn-secondary !h-8 !px-3 text-xs" @click="loadRecords">重试</button>
    </div>

    <template v-if="loading">
      <div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div v-for="i in 4" :key="i" class="surface h-24 animate-pulse rounded-2xl"></div>
      </div>
      <div class="mt-4 space-y-2.5">
        <div v-for="i in 3" :key="i" class="surface h-24 animate-pulse rounded-2xl"></div>
      </div>
    </template>

    <template v-else>
      <section class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4" data-carlog-summary>
        <div
          v-for="card in summaryCards"
          :key="card.key"
          class="surface relative overflow-hidden rounded-2xl p-4"
          :data-carlog-stat="card.key"
        >
          <span class="pointer-events-none absolute -right-4 -top-5 h-16 w-16 rounded-full" :class="card.glow" aria-hidden="true"></span>
          <div class="relative flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-bold text-muted-foreground">{{ card.label }}</p>
              <p class="mt-1.5 break-words text-base font-extrabold leading-tight tracking-tight text-foreground sm:text-xl" :data-carlog-stat-value="card.key">{{ card.value }}</p>
              <p class="mt-1 text-[11px] leading-4 text-muted-foreground">{{ card.hint }}</p>
            </div>
            <span class="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl" :class="card.tone" v-html="card.icon"></span>
          </div>
        </div>
      </section>

      <section
        v-if="records.length"
        class="surface mt-4 rounded-2xl p-3 sm:p-4"
        data-carlog-filters
      >
        <div class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <label v-if="vehicles.length > 1" class="flex min-w-0 items-center gap-2">
              <span class="whitespace-nowrap text-[11px] font-bold text-muted-foreground">车辆</span>
              <select
                v-model="activeVehicle"
                class="compact-input !h-8 !w-auto min-w-[8rem] max-w-[13rem]"
                aria-label="按车辆筛选"
                data-carlog-vehicle-filter
              >
                <option value="all">全部车辆</option>
                <option v-for="vehicle in vehicles" :key="vehicle" :value="vehicle">{{ vehicle }}</option>
              </select>
            </label>
            <span v-else class="text-[11px] font-bold text-muted-foreground">
              车辆 · <span class="text-foreground">{{ vehicles[0] }}</span>
            </span>
            <span class="text-[11px] text-muted-foreground" data-carlog-filter-count>
              当前筛选 {{ filteredRecords.length }} 笔
            </span>
            <button
              v-if="hasActiveFilters"
              type="button"
              class="ml-auto text-[11px] font-bold text-brand-600 hover:underline dark:text-brand-300"
              data-carlog-reset-filters
              @click="resetFilters"
            >清空筛选</button>
          </div>

          <div
            class="carlog-filter-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5"
            role="group"
            aria-label="按养车类型筛选"
          >
            <button
              type="button"
              class="quick-chip shrink-0"
              :class="{ active: activeCategory === 'all' }"
              :aria-pressed="activeCategory === 'all'"
              data-carlog-category-filter="all"
              @click="activeCategory = 'all'"
            >
              全部
              <span class="text-[10px] font-bold opacity-70">{{ vehicleScopedRecords.length }}</span>
            </button>
            <button
              v-for="item in categoryFilters"
              :key="item.value"
              type="button"
              class="quick-chip shrink-0"
              :class="{ active: activeCategory === item.value }"
              :aria-pressed="activeCategory === item.value"
              :data-carlog-category-filter="item.value"
              @click="activeCategory = item.value"
            >
              <i class="h-2 w-2 rounded-full" :class="item.dot" aria-hidden="true"></i>
              {{ item.label }}
              <span class="text-[10px] font-bold opacity-70">{{ item.count }}</span>
            </button>
          </div>
        </div>
      </section>

      <div
        v-if="!records.length"
        class="surface mt-5 rounded-2xl px-5 py-12 text-center"
        data-carlog-empty
      >
        <span class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-600 dark:text-teal-300">
          <svg viewBox="0 0 24 24" class="h-7 w-7" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="M5 15v-2.6L6.6 8h10.8L19 12.4V15" stroke-width="1.7" stroke-linejoin="round"/>
            <path d="M3.5 15h17v2.5H17V16H7v1.5H3.5V15Z" stroke-width="1.7" stroke-linejoin="round"/>
            <path d="M6.8 8 6 5.5h5.2M17.2 8l.8-2.5h-3" stroke-width="1.7" stroke-linecap="round"/>
            <path d="M7.4 12.3h9.2" stroke-width="1.7" stroke-linecap="round"/>
          </svg>
        </span>
        <h2 class="mt-3 text-base font-extrabold text-foreground">还没有养车记录</h2>
        <p class="mt-1 text-sm text-muted-foreground">保养、维修、改装、审车、保险、修车、装饰都可以记一笔。</p>
        <div class="mt-3 flex flex-wrap justify-center gap-1.5" aria-hidden="true">
          <span
            v-for="option in categoryOptions"
            :key="option.value"
            class="inline-flex items-center gap-1 rounded-full bg-muted/70 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground"
          >
            <i class="h-1.5 w-1.5 rounded-full" :class="option.dot"></i>{{ option.label }}
          </span>
        </div>
        <button type="button" class="btn-primary mt-5 !h-9 !px-4 text-xs" @click="openCreate">＋ 记第一笔</button>
      </div>

      <div
        v-else-if="!filteredRecords.length"
        class="surface mt-4 rounded-2xl px-4 py-9 text-center"
        data-carlog-filter-empty
      >
        <p class="text-sm font-bold text-foreground">没有符合筛选条件的记录</p>
        <button type="button" class="btn-secondary mt-3 !h-9 !px-4 text-xs" @click="resetFilters">清空筛选</button>
      </div>

      <div v-else data-carlog-records>
        <section
          v-for="group in groupedRecords"
          :key="group.key"
          class="mt-5"
          :data-carlog-month="group.key"
        >
          <div class="mb-2 flex items-end justify-between gap-2 border-b border-border/60 pb-1.5">
            <div class="flex items-baseline gap-2">
              <h2 class="text-xs font-extrabold tracking-wide text-foreground">{{ group.label }}</h2>
              <span class="text-[11px] font-semibold text-muted-foreground">{{ group.records.length }} 笔</span>
            </div>
            <p class="text-xs font-extrabold text-foreground" :data-carlog-month-total="group.key">
              {{ formatYuan(group.totalCents) }}
            </p>
          </div>

          <div class="space-y-2.5">
            <article
              v-for="record in group.records"
              :key="record.id"
              class="surface flex items-start gap-3 rounded-2xl p-3.5 sm:p-4"
              :data-carlog-record="record.id"
              :data-carlog-record-category="record.category"
            >
              <span
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                :class="categoryMeta(record.category).tone"
                v-html="categoryMeta(record.category).icon"
              ></span>

              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span
                    class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                    :class="categoryMeta(record.category).badge"
                  >{{ categoryMeta(record.category).label }}</span>
                  <span class="text-[11px] font-semibold text-muted-foreground">{{ record.date }}</span>
                  <span class="max-w-full truncate text-[11px] font-semibold text-muted-foreground/90">{{ record.vehicle || '我的车' }}</span>
                </div>
                <h3 class="mt-1.5 break-words text-sm font-extrabold leading-5 text-foreground">{{ record.title }}</h3>
                <div v-if="record.parts || record.shop" class="mt-2 flex flex-wrap gap-1.5">
                  <span
                    v-if="record.parts"
                    class="inline-flex max-w-full items-start gap-1 rounded-lg bg-muted/65 px-2 py-1 text-[11px] font-semibold leading-4 text-muted-foreground"
                  >
                    <span class="shrink-0 text-foreground/60">耗材</span>
                    <span class="min-w-0 break-words">{{ record.parts }}</span>
                  </span>
                  <span
                    v-if="record.shop"
                    class="inline-flex max-w-full items-start gap-1 rounded-lg bg-muted/65 px-2 py-1 text-[11px] font-semibold leading-4 text-muted-foreground"
                  >
                    <span class="shrink-0 text-foreground/60">地点</span>
                    <span class="min-w-0 break-words">{{ record.shop }}</span>
                  </span>
                </div>
                <p v-if="record.note" class="mt-2 whitespace-pre-line break-words text-xs leading-5 text-muted-foreground">{{ record.note }}</p>
              </div>

              <div class="flex shrink-0 flex-col items-end justify-between gap-2 self-stretch">
                <div class="text-right">
                  <p class="whitespace-nowrap text-[15px] font-extrabold text-foreground">{{ formatYuan(record.cost_cents) }}</p>
                  <p v-if="record.mileage" class="mt-0.5 whitespace-nowrap text-[11px] font-semibold text-muted-foreground">
                    {{ formatMileage(record.mileage) }} km
                  </p>
                </div>
                <div class="flex items-center gap-0.5">
                  <button
                    type="button"
                    class="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    :aria-label="`编辑「${record.title}」`"
                    title="编辑"
                    :data-carlog-edit="record.id"
                    @click="openEdit(record)"
                  >
                    <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" aria-hidden="true">
                      <path d="m4.5 19.5 4.1-.9L19 8.2a1.8 1.8 0 0 0 0-2.6l-.6-.6a1.8 1.8 0 0 0-2.6 0L5.4 15.4l-.9 4.1Z" stroke-width="1.7" stroke-linejoin="round"/>
                      <path d="m14.2 6.6 3.2 3.2" stroke-width="1.7" stroke-linecap="round"/>
                    </svg>
                  </button>
                  <button
                    type="button"
                    class="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-rose-500/10 hover:text-rose-500"
                    :aria-label="`删除「${record.title}」`"
                    title="删除"
                    :data-carlog-delete="record.id"
                    @click="askDelete(record)"
                  >
                    <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" aria-hidden="true">
                      <path d="M4 7h16M9 7V5h6v2M7 7l.8 12.2A2 2 0 0 0 9.8 21h4.4a2 2 0 0 0 2-1.8L17 7M10 11v6M14 11v6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </button>
                </div>
              </div>
            </article>
          </div>
        </section>
      </div>
    </template>

    <Modal v-model="formOpen" :title="editingId ? '编辑养车记录' : '记一笔'" size="lg">
      <form class="space-y-4" data-carlog-form @submit.prevent="saveRecord">
        <div>
          <span class="modal-label">类型</span>
          <div class="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-label="养车类型">
            <button
              v-for="option in categoryOptions"
              :key="option.value"
              type="button"
              role="radio"
              :aria-checked="form.category === option.value"
              class="rounded-xl border px-1 py-2 text-center transition"
              :class="form.category === option.value
                ? 'border-brand-500/60 bg-brand-500/10 text-brand-700 shadow-sm dark:text-brand-200'
                : 'border-border/70 bg-surface/50 text-foreground hover:border-brand-500/30'"
              :data-carlog-form-category="option.value"
              @click="form.category = option.value"
            >
              <span class="mx-auto flex h-6 w-6 items-center justify-center" :class="option.tone" v-html="option.icon"></span>
              <span class="mt-1 block text-[11px] font-bold">{{ option.label }}</span>
            </button>
          </div>
        </div>

        <label class="block">
          <span class="modal-label">项目 / 内容 <span class="text-rose-500">*</span></span>
          <input
            v-model="form.title"
            class="modal-field mt-1.5"
            maxlength="60"
            placeholder="如：更换机油、补胎、年检"
            autocomplete="off"
            data-carlog-title
          />
        </label>

        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block">
            <span class="modal-label">日期 <span class="text-rose-500">*</span></span>
            <input v-model="form.date" type="date" class="modal-field mt-1.5" data-carlog-date />
          </label>
          <label class="block">
            <span class="modal-label">车辆 <small>可不填，默认「我的车」</small></span>
            <input
              v-model="form.vehicle"
              class="modal-field mt-1.5"
              maxlength="30"
              list="carlog-vehicle-options"
              placeholder="如：我的车 / 粤B·12345"
              autocomplete="off"
              data-carlog-vehicle
            />
          </label>
        </div>
        <datalist id="carlog-vehicle-options">
          <option v-for="vehicle in vehicles" :key="vehicle" :value="vehicle"></option>
        </datalist>

        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block">
            <span class="modal-label">里程 <small>公里（km）</small></span>
            <input
              v-model="form.mileage"
              class="modal-field mt-1.5"
              inputmode="numeric"
              maxlength="8"
              placeholder="如：12345"
              autocomplete="off"
              data-carlog-mileage
            />
          </label>
          <label class="block">
            <span class="modal-label">花费 <small>元</small></span>
            <input
              v-model="form.cost"
              class="modal-field mt-1.5"
              inputmode="decimal"
              maxlength="15"
              placeholder="如：466 或 466.50"
              autocomplete="off"
              data-carlog-cost
            />
          </label>
        </div>
        <p v-if="vehicleMileageHint" class="-mt-2 text-[11px] leading-4 text-muted-foreground" data-carlog-mileage-hint>
          {{ vehicleMileageHint }}
        </p>

        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block">
            <span class="modal-label">耗材 / 配件 <small>可选</small></span>
            <input
              v-model="form.parts"
              class="modal-field mt-1.5"
              maxlength="120"
              placeholder="如：机油 4L、机滤、轮胎 ×2"
              autocomplete="off"
              data-carlog-parts
            />
          </label>
          <label class="block">
            <span class="modal-label">商家 / 地点 <small>可选</small></span>
            <input
              v-model="form.shop"
              class="modal-field mt-1.5"
              maxlength="60"
              placeholder="如：4S 店、维修厂"
              autocomplete="off"
              data-carlog-shop
            />
          </label>
        </div>

        <label class="block">
          <span class="modal-label">备注 <small>可选</small></span>
          <textarea
            v-model="form.note"
            class="modal-field mt-1.5 min-h-[76px] resize-y"
            maxlength="500"
            rows="2"
            placeholder="例如：下次 18000 km 保养"
            data-carlog-note
          ></textarea>
        </label>

        <p v-if="formError" class="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300" role="alert" data-carlog-form-error>
          {{ formError }}
        </p>

        <div class="flex gap-2 pt-1">
          <button type="button" class="btn-ghost flex-1" :disabled="saving" @click="formOpen = false">取消</button>
          <button type="submit" class="btn-primary flex-1" :disabled="saving" data-carlog-save>
            {{ saving ? '保存中…' : editingId ? '保存修改' : '保存记录' }}
          </button>
        </div>
      </form>
    </Modal>

    <ConfirmDialog
      v-model="deleteOpen"
      title="删除这条养车记录？"
      :message="deleteMessage"
      confirm-text="删除"
      :loading="deleting"
      loading-text="删除中…"
      danger
      @confirm="confirmDelete"
      @cancel="deleteTarget = null"
    />

    <Toast :message="toast.message" :type="toast.type" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import Modal from '../components/Modal.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import Toast from '../components/Toast.vue'
import {
  createCarRecord,
  deleteCarRecord,
  getCarRecords,
  updateCarRecord,
  type CarRecord,
  type CarRecordCategory,
  type CarRecordInput,
} from '../api/carlog'

interface CategoryMeta {
  label: string
  tone: string
  badge: string
  dot: string
  icon: string
}

const CATEGORY_ORDER: CarRecordCategory[] = [
  'maintenance', 'repair', 'modification', 'inspection',
  'insurance', 'bodywork', 'decoration', 'other',
]

const CATEGORY_META: Record<CarRecordCategory, CategoryMeta> = {
  maintenance: {
    label: '保养',
    tone: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300',
    badge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 3.2c2.6 3.3 5.2 5.9 5.2 9.2a5.2 5.2 0 0 1-10.4 0c0-3.3 2.6-5.9 5.2-9.2Z" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.4 13.6c.3 1.3 1.3 2.2 2.6 2.3" stroke-width="1.7" stroke-linecap="round"/></svg>',
  },
  repair: {
    label: '维修',
    tone: 'bg-blue-500/12 text-blue-600 dark:text-blue-300',
    badge: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
    dot: 'bg-blue-500',
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M14.5 6.5a4 4 0 0 0 5.2 5.2L11 20.4a2.3 2.3 0 0 1-3.3-3.3l8.7-8.7a4 4 0 0 0-1.9-1.9Z" stroke-width="1.7" stroke-linejoin="round"/><path d="M6.5 4.5 9 7 7.5 8.5 5 6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  modification: {
    label: '改装',
    tone: 'bg-violet-500/12 text-violet-600 dark:text-violet-300',
    badge: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
    dot: 'bg-violet-500',
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 7h6M14 7h6M4 12h10M18 12h2M4 17h3M11 17h9" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="7" r="2" stroke-width="1.7"/><circle cx="16" cy="12" r="2" stroke-width="1.7"/><circle cx="9" cy="17" r="2" stroke-width="1.7"/></svg>',
  },
  inspection: {
    label: '审车',
    tone: 'bg-amber-500/12 text-amber-600 dark:text-amber-300',
    badge: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="5" y="4.5" width="14" height="16" rx="2" stroke-width="1.7"/><path d="M9 4.5v-.9h6v.9" stroke-width="1.7" stroke-linejoin="round"/><path d="m8.5 13 2.2 2.2 4.5-4.6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  insurance: {
    label: '保险',
    tone: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-300',
    badge: 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300',
    dot: 'bg-cyan-500',
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 3.5 5 6.2v5c0 4.4 2.8 7.7 7 9.3 4.2-1.6 7-4.9 7-9.3v-5L12 3.5Z" stroke-width="1.7" stroke-linejoin="round"/><path d="m9 11.7 2 2 4-4.1" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  bodywork: {
    label: '修车',
    tone: 'bg-rose-500/12 text-rose-600 dark:text-rose-300',
    badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 15v-2.6L6.6 8h10.8L19 12.4V15" stroke-width="1.7" stroke-linejoin="round"/><path d="M3.5 15h17v2.5H17V16H7v1.5H3.5V15Z" stroke-width="1.7" stroke-linejoin="round"/><path d="M7.4 12.3h9.2" stroke-width="1.7" stroke-linecap="round"/><path d="m17.5 8.5.6-1.6" stroke-width="1.7" stroke-linecap="round"/></svg>',
  },
  decoration: {
    label: '装饰',
    tone: 'bg-pink-500/12 text-pink-600 dark:text-pink-300',
    badge: 'bg-pink-500/12 text-pink-700 dark:text-pink-300',
    dot: 'bg-pink-500',
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m12 3 1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7L12 3Z" stroke-width="1.7" stroke-linejoin="round"/><path d="m18.5 15 .8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  },
  other: {
    label: '其他',
    tone: 'bg-slate-500/12 text-slate-600 dark:text-slate-300',
    badge: 'bg-slate-500/12 text-slate-700 dark:text-slate-300',
    dot: 'bg-slate-400',
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor"><circle cx="6.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="17.5" cy="12" r="1.4"/></svg>',
  },
}

const categoryOptions = CATEGORY_ORDER.map((value) => ({ value, ...CATEGORY_META[value] }))

const summaryIcons = {
  total: '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9Z" stroke-width="1.7"/><path d="M4 9h16M15 13h2.2" stroke-width="1.7" stroke-linecap="round"/></svg>',
  year: '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" stroke-width="1.7"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" stroke-width="1.7" stroke-linecap="round"/></svg>',
  mileage: '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4.6 17.5a8.5 8.5 0 1 1 14.8 0" stroke-width="1.7" stroke-linecap="round"/><path d="m12 13 4-5" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="13" r="1.3" stroke-width="1.7"/></svg>',
  average: '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 18V9M10 18V5M15 18v-6M20 18V7" stroke-width="1.7" stroke-linecap="round"/><path d="M3.5 18h17" stroke-width="1.7" stroke-linecap="round"/></svg>',
}

const records = ref<CarRecord[]>([])
const loading = ref(true)
const errorMsg = ref('')
const activeVehicle = ref('all')
const activeCategory = ref<'all' | CarRecordCategory>('all')
const formOpen = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const formError = ref('')
const deleteOpen = ref(false)
const deleting = ref(false)
const deleteTarget = ref<CarRecord | null>(null)
const toast = reactive<{ message: string; type: 'success' | 'error' }>({ message: '', type: 'success' })

const today = new Date()
const currentYear = today.getFullYear()

interface CarRecordForm {
  vehicle: string
  category: CarRecordCategory
  title: string
  date: string
  mileage: string
  cost: string
  parts: string
  shop: string
  note: string
}

const form = reactive<CarRecordForm>({
  vehicle: '我的车',
  category: 'maintenance',
  title: '',
  date: localDate(new Date()),
  mileage: '',
  cost: '',
  parts: '',
  shop: '',
  note: '',
})

function pad2(value: number) {
  return String(value).padStart(2, '0')
}

function localDate(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function formatYuan(cents: number) {
  const value = Number(cents || 0) / 100
  return `¥${value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatMileage(mileage: number) {
  return Number(mileage || 0).toLocaleString('zh-CN')
}

function yuanInput(cents: number) {
  if (!cents) return ''
  return (cents / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

function categoryMeta(category: CarRecordCategory): CategoryMeta {
  return CATEGORY_META[category] || CATEGORY_META.other
}

function showToast(message: string, type: 'success' | 'error' = 'success') {
  toast.message = ''
  setTimeout(() => Object.assign(toast, { message, type }), 0)
}

function sortRecords(list: CarRecord[]) {
  return [...list].sort((a, b) => {
    const dateOrder = String(b.date || '').localeCompare(String(a.date || ''))
    return dateOrder || b.id - a.id
  })
}

const vehicles = computed(() => {
  const seen = new Set<string>()
  const out: string[] = []
  for (const record of records.value) {
    const vehicle = record.vehicle || '我的车'
    if (!seen.has(vehicle)) {
      seen.add(vehicle)
      out.push(vehicle)
    }
  }
  return out
})

const vehicleScopedRecords = computed(() => records.value.filter((record) =>
  activeVehicle.value === 'all' || (record.vehicle || '我的车') === activeVehicle.value,
))

const categoryCounts = computed(() => {
  const counts: Partial<Record<CarRecordCategory, number>> = {}
  for (const record of vehicleScopedRecords.value) {
    counts[record.category] = (counts[record.category] || 0) + 1
  }
  return counts
})

const categoryFilters = computed(() => CATEGORY_ORDER
  .filter((category) => (categoryCounts.value[category] || 0) > 0)
  .map((category) => ({
    value: category,
    label: CATEGORY_META[category].label,
    dot: CATEGORY_META[category].dot,
    count: categoryCounts.value[category] || 0,
  })))

const filteredRecords = computed(() => vehicleScopedRecords.value.filter((record) =>
  activeCategory.value === 'all' || record.category === activeCategory.value,
))

const hasActiveFilters = computed(() =>
  activeVehicle.value !== 'all' || activeCategory.value !== 'all',
)

const totalCostCents = computed(() => filteredRecords.value.reduce((sum, record) => sum + (record.cost_cents || 0), 0))
const yearCostCents = computed(() => filteredRecords.value
  .filter((record) => record.date.startsWith(`${currentYear}-`))
  .reduce((sum, record) => sum + (record.cost_cents || 0), 0))
const latestMileageRecord = computed(() => filteredRecords.value.find((record) => record.mileage > 0) || null)
const averageCostCents = computed(() => filteredRecords.value.length
  ? Math.round(totalCostCents.value / filteredRecords.value.length)
  : 0)

const summaryCards = computed(() => [
  {
    key: 'total',
    label: '累计花费',
    value: formatYuan(totalCostCents.value),
    hint: `${filteredRecords.value.length} 笔记录`,
    icon: summaryIcons.total,
    tone: 'bg-brand-500/12 text-brand-600 dark:text-brand-300',
    glow: 'bg-brand-500/10',
  },
  {
    key: 'year',
    label: '今年花费',
    value: formatYuan(yearCostCents.value),
    hint: `${currentYear} 年`,
    icon: summaryIcons.year,
    tone: 'bg-violet-500/12 text-violet-600 dark:text-violet-300',
    glow: 'bg-violet-500/10',
  },
  {
    key: 'mileage',
    label: '最近里程',
    value: latestMileageRecord.value ? `${formatMileage(latestMileageRecord.value.mileage)} km` : '—',
    hint: latestMileageRecord.value ? latestMileageRecord.value.date : '还没有填写里程',
    icon: summaryIcons.mileage,
    tone: 'bg-teal-500/12 text-teal-600 dark:text-teal-300',
    glow: 'bg-teal-500/10',
  },
  {
    key: 'average',
    label: '平均每次',
    value: formatYuan(averageCostCents.value),
    hint: '累计花费 ÷ 记录数',
    icon: summaryIcons.average,
    tone: 'bg-amber-500/12 text-amber-600 dark:text-amber-300',
    glow: 'bg-amber-500/10',
  },
])

const groupedRecords = computed(() => {
  const groups: { key: string; label: string; totalCents: number; records: CarRecord[] }[] = []
  for (const record of filteredRecords.value) {
    const key = String(record.date || '').slice(0, 7)
    let group = groups[groups.length - 1]
    if (!group || group.key !== key) {
      const [year, month] = key.split('-')
      group = {
        key,
        label: year && month ? `${year}年${Number(month)}月` : '未填日期',
        totalCents: 0,
        records: [],
      }
      groups.push(group)
    }
    group.records.push(record)
    group.totalCents += record.cost_cents || 0
  }
  return groups
})

const vehicleMileageHint = computed(() => {
  if (editingId.value !== null) return ''
  const vehicle = form.vehicle.trim() || '我的车'
  const latest = records.value.find((record) =>
    (record.vehicle || '我的车') === vehicle && record.mileage > 0)
  return latest ? `上次记录：${formatMileage(latest.mileage)} km（${latest.date}）` : ''
})

const deleteMessage = computed(() => {
  if (!deleteTarget.value) return ''
  return `「${deleteTarget.value.title}」删除后不可恢复。`
})

watch(vehicles, (list) => {
  if (activeVehicle.value !== 'all' && !list.includes(activeVehicle.value)) {
    activeVehicle.value = 'all'
  }
})

watch(categoryFilters, (filters) => {
  if (activeCategory.value !== 'all' && !filters.some((item) => item.value === activeCategory.value)) {
    activeCategory.value = 'all'
  }
})

function resetFilters() {
  activeVehicle.value = 'all'
  activeCategory.value = 'all'
}

async function loadRecords() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await getCarRecords()
    if (res.data?.code === 0) {
      records.value = sortRecords(Array.isArray(res.data.data) ? res.data.data : [])
    } else {
      errorMsg.value = res.data?.message || '读取养车记录失败'
    }
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || '网络错误，读取养车记录失败'
  } finally {
    loading.value = false
  }
}

function resetForm(category: CarRecordCategory) {
  Object.assign(form, {
    vehicle: activeVehicle.value !== 'all' ? activeVehicle.value : (vehicles.value[0] || '我的车'),
    category,
    title: '',
    date: localDate(new Date()),
    mileage: '',
    cost: '',
    parts: '',
    shop: '',
    note: '',
  })
}

function openCreate() {
  editingId.value = null
  formError.value = ''
  resetForm(activeCategory.value === 'all' ? 'maintenance' : activeCategory.value)
  formOpen.value = true
}

function openEdit(record: CarRecord) {
  editingId.value = record.id
  formError.value = ''
  Object.assign(form, {
    vehicle: record.vehicle || '我的车',
    category: record.category,
    title: record.title,
    date: record.date,
    mileage: record.mileage ? String(record.mileage) : '',
    cost: yuanInput(record.cost_cents),
    parts: record.parts || '',
    shop: record.shop || '',
    note: record.note || '',
  })
  formOpen.value = true
}

function parseMileageInput(raw: string): number | null {
  const text = raw.trim().replace(/,/g, '')
  if (!text) return 0
  if (!/^\d{1,8}$/.test(text)) return null
  return Number(text)
}

function parseCostInput(raw: string): number | null {
  const text = raw.trim().replace(/,/g, '')
  if (!text) return 0
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) return null
  const [yuan, fraction = ''] = text.split('.')
  return Number(yuan) * 100 + Number((fraction + '00').slice(0, 2))
}

async function saveRecord() {
  if (saving.value) return
  formError.value = ''
  const title = form.title.trim()
  const vehicle = form.vehicle.trim() || '我的车'
  if (!title) {
    formError.value = '请填写项目或内容'
    return
  }
  if (!form.date) {
    formError.value = '请选择日期'
    return
  }
  const mileage = parseMileageInput(form.mileage)
  if (mileage === null) {
    formError.value = '里程请填写 0～99999999 之间的整数'
    return
  }
  const costCents = parseCostInput(form.cost)
  if (costCents === null) {
    formError.value = '花费请填写不超过两位小数的金额，例如 466 或 466.50'
    return
  }
  const payload: CarRecordInput = {
    vehicle,
    category: form.category,
    title,
    date: form.date,
    mileage,
    cost_cents: costCents,
    parts: form.parts.trim(),
    shop: form.shop.trim(),
    note: form.note.trim(),
  }
  const wasEditing = editingId.value !== null
  saving.value = true
  try {
    const res = wasEditing
      ? await updateCarRecord(editingId.value as number, payload)
      : await createCarRecord(payload)
    if (res.data?.code !== 0) {
      formError.value = res.data?.message || '保存失败，请稍后重试'
      return
    }
    const saved = res.data.data as CarRecord
    if (wasEditing) {
      records.value = sortRecords(records.value.map((record) => record.id === saved.id ? saved : record))
    } else {
      records.value = sortRecords([saved, ...records.value])
    }
    // 如果新记录不在当前筛选里，把筛选放开，避免「刚保存就看不到」。
    if (activeVehicle.value !== 'all' && activeVehicle.value !== (saved.vehicle || '我的车')) {
      activeVehicle.value = 'all'
    }
    if (activeCategory.value !== 'all' && activeCategory.value !== saved.category) {
      activeCategory.value = 'all'
    }
    formOpen.value = false
    showToast(wasEditing ? '养车记录已更新' : '已记一笔')
  } catch (err: any) {
    formError.value = err?.response?.data?.message || '保存失败，请稍后重试'
  } finally {
    saving.value = false
  }
}

function askDelete(record: CarRecord) {
  deleteTarget.value = record
  deleteOpen.value = true
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  try {
    const res = await deleteCarRecord(target.id)
    if (res.data?.code !== 0) {
      deleteOpen.value = false
      showToast(res.data?.message || '删除失败，请稍后重试', 'error')
      return
    }
    records.value = records.value.filter((record) => record.id !== target.id)
    deleteOpen.value = false
    deleteTarget.value = null
    showToast('已删除这条记录')
  } catch (err: any) {
    deleteOpen.value = false
    showToast(err?.response?.data?.message || '删除失败，请稍后重试', 'error')
  } finally {
    deleting.value = false
  }
}

onMounted(() => { void loadRecords() })
</script>

<style scoped>
.carlog-filter-scroll {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.carlog-filter-scroll::-webkit-scrollbar {
  display: none;
}
</style>

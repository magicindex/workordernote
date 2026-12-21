<template>
  <div class="page-container mx-auto max-w-6xl animate-fade-in" data-carlog-page>
    <PageHeader
      title="养车录"
      description="多辆车分开记录；保养、维修、改装、保险等花费和下一次保养里程一目了然。"
    >
      <template #actions>
        <button type="button" class="btn-secondary !h-9 !px-3 text-xs" data-carlog-manage-vehicles @click="openVehicleManager">
          <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="M5 15v-2.6L6.6 8h10.8L19 12.4V15" stroke-width="1.7" stroke-linejoin="round"/>
            <path d="M3.5 15h17v2.5H17V16H7v1.5H3.5V15Z" stroke-width="1.7" stroke-linejoin="round"/>
            <path d="M6.8 8 6 5.5h5.2M17.2 8l.8-2.5h-3" stroke-width="1.7" stroke-linecap="round"/>
          </svg>
          车辆管理
        </button>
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
      <section
        v-if="vehicles.length > 1"
        class="surface mt-4 flex items-center gap-2 rounded-2xl p-2 sm:p-2.5"
        data-carlog-vehicle-switcher
      >
        <span class="hidden shrink-0 pl-1 text-[11px] font-bold text-muted-foreground sm:inline">车辆</span>
        <div class="carlog-filter-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition"
            :class="activeVehicle === 'all'
              ? 'border-brand-500/40 bg-brand-500/10 text-brand-700 shadow-sm dark:text-brand-200'
              : 'border-border/60 bg-background/40 text-muted-foreground hover:border-brand-500/30 hover:bg-muted/60 hover:text-foreground'"
            :aria-pressed="activeVehicle === 'all'"
            data-carlog-vehicle-switch="all"
            @click="activeVehicle = 'all'"
          >全部车辆</button>
          <button
            v-for="vehicle in vehicles"
            :key="`switch-${vehicle}`"
            type="button"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition"
            :class="activeVehicle === vehicle
              ? 'border-brand-500/40 bg-brand-500/10 text-brand-700 shadow-sm dark:text-brand-200'
              : 'border-border/60 bg-background/40 text-muted-foreground hover:border-brand-500/30 hover:bg-muted/60 hover:text-foreground'"
            :aria-pressed="activeVehicle === vehicle"
            :data-carlog-vehicle-switch="vehicle"
            @click="activeVehicle = vehicle"
          >
            <svg viewBox="0 0 24 24" class="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" aria-hidden="true">
              <path d="M5 15v-2.6L6.6 8h10.8L19 12.4V15" stroke-width="1.7" stroke-linejoin="round"/>
              <path d="M3.5 15h17v2.5H17V16H7v1.5H3.5V15Z" stroke-width="1.7" stroke-linejoin="round"/>
            </svg>
            <span class="max-w-[11rem] truncate">{{ vehicle }}</span>
          </button>
        </div>
        <button
          type="button"
          class="btn-secondary shrink-0 !h-8 !px-3 text-[11px]"
          data-carlog-manage-vehicles-switcher
          @click="openVehicleManager"
        >管理</button>
      </section>

      <section class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4" data-carlog-summary>
        <div
          v-for="card in summaryCards"
          :key="card.key"
          class="surface relative overflow-hidden rounded-2xl p-4"
          :data-carlog-stat="card.key"
        >
          <span class="pointer-events-none absolute -right-4 -top-5 h-16 w-16 rounded-full" :class="card.glow" aria-hidden="true"></span>
          <span class="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-xl" :class="card.tone" v-html="card.icon"></span>
          <p class="pr-10 text-[11px] font-bold text-muted-foreground">{{ card.label }}</p>
          <p class="relative mt-1.5 break-words text-base font-extrabold leading-tight tracking-tight text-foreground sm:text-2xl" :data-carlog-stat-value="card.key">{{ card.value }}</p>
          <p class="relative mt-1 text-[11px] leading-4 text-muted-foreground">{{ card.hint }}</p>
        </div>
      </section>

      <section
        v-if="records.length"
        class="surface mt-4 rounded-2xl p-4 sm:p-5"
        data-carlog-filters
      >
        <div class="grid gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-5">
          <div class="flex min-w-0 flex-col justify-center gap-3 lg:border-r lg:border-border/50 lg:pr-5">
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span class="whitespace-nowrap text-[11px] font-bold text-muted-foreground">类型筛选</span>
              <span class="rounded-full bg-muted/50 px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground" data-carlog-filter-count>当前筛选 {{ filteredRecords.length }} 笔</span>
              <button
                v-if="hasActiveFilters"
                type="button"
                class="ml-auto whitespace-nowrap text-[11px] font-bold text-brand-600 hover:underline dark:text-brand-300"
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

          <div
            class="relative overflow-hidden rounded-2xl border border-teal-500/25 bg-teal-500/[.07] p-3.5 sm:p-4"
            data-carlog-maintenance
            :data-carlog-maintenance-mode="maintenanceMode"
          >
            <span class="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-teal-500/10" aria-hidden="true"></span>
            <div class="relative flex items-start justify-between gap-3">
              <div class="flex min-w-0 items-center gap-2.5">
                <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-300">
                  <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" aria-hidden="true">
                    <path d="M4.6 17.5a8.5 8.5 0 1 1 14.8 0" stroke-width="1.7" stroke-linecap="round"/>
                    <path d="m12 13 4-5" stroke-width="1.7" stroke-linecap="round"/>
                    <circle cx="12" cy="13" r="1.3" stroke-width="1.7"/>
                  </svg>
                </span>
                <div class="min-w-0">
                  <p class="text-xs font-extrabold text-teal-800 dark:text-teal-200">{{ maintenanceMode === 'list' ? '各车保养提醒' : '保养里程提醒' }}</p>
                  <p class="mt-0.5 text-[11px] leading-4 text-muted-foreground">
                    {{ maintenanceMode === 'list' ? '点车辆查看下一次保养并设置固定保养里程' : '按最近一次保养记录计算' }}
                  </p>
                </div>
              </div>
              <span v-if="maintenanceMode === 'detail'" class="inline-flex min-w-0 max-w-[45%] shrink-0 items-center truncate rounded-full bg-background/70 px-2.5 py-1 text-[11px] font-bold text-foreground" data-carlog-reminder-vehicle>
                {{ reminderVehicle }}
              </span>
              <span v-else class="shrink-0 rounded-full bg-background/70 px-2.5 py-1 text-[11px] font-bold text-foreground">{{ vehicles.length }} 辆车</span>
            </div>

            <template v-if="maintenanceMode === 'list'">
              <div class="relative mt-3 space-y-1.5" data-carlog-maintenance-list>
                <button
                  v-for="row in maintenanceRows"
                  :key="`reminder-${row.vehicle}`"
                  type="button"
                  class="flex w-full items-center justify-between gap-3 rounded-xl border border-transparent bg-background/55 px-3 py-2 text-left transition hover:border-teal-500/30 hover:bg-background/80"
                  :data-carlog-maintenance-row="row.vehicle"
                  :data-carlog-maintenance-row-has-base="row.hasBase ? 'true' : 'false'"
                  @click="activeVehicle = row.vehicle"
                >
                  <span class="min-w-0">
                    <span class="flex min-w-0 items-center gap-1.5">
                      <span class="truncate text-xs font-extrabold text-foreground">{{ row.vehicle }}</span>
                      <span class="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold" :class="maintenanceStatus(row).tone">{{ maintenanceStatus(row).text }}</span>
                    </span>
                    <span class="mt-0.5 block truncate text-[10px] font-semibold text-muted-foreground">
                      <template v-if="row.hasBase">当前保养 {{ formatMileage(row.baseMileage) }} + 固定 {{ formatMileage(row.interval) }} km</template>
                      <template v-else>还没有保养里程</template>
                    </span>
                  </span>
                  <span class="shrink-0 text-right">
                    <span class="block text-sm font-extrabold text-foreground">
                      <template v-if="row.hasBase">{{ formatMileage(row.nextMileage) }} <span class="text-[10px] font-bold text-muted-foreground">km</span></template>
                      <template v-else>—</template>
                    </span>
                    <span class="block text-[10px] text-muted-foreground">下一次保养</span>
                  </span>
                </button>
              </div>
            </template>

            <template v-else-if="reminderDetail.hasBase">
              <div class="relative mt-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p class="text-[11px] font-semibold text-muted-foreground">下一次保养</p>
                  <p class="mt-0.5 text-[26px] font-black leading-none tracking-tight text-foreground" data-carlog-next-maintenance>
                    {{ formatMileage(reminderDetail.nextMileage) }} <span class="text-sm font-bold text-muted-foreground">km</span>
                  </p>
                </div>
                <span class="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold" :class="maintenanceStatus(reminderDetail).tone" data-carlog-maintenance-status>
                  {{ maintenanceStatus(reminderDetail).text }}
                </span>
              </div>
              <div class="relative mt-3 rounded-xl border border-teal-500/15 bg-background/60 px-3 py-2 text-[11px] font-semibold leading-5 text-muted-foreground" data-carlog-maintenance-formula>
                当前保养里程 <b class="text-foreground">{{ formatMileage(reminderDetail.baseMileage) }} km</b>
                + 固定保养里程 <b class="text-foreground">{{ formatMileage(reminderDetail.interval) }} km</b>
                = 下一次 <b class="text-foreground">{{ formatMileage(reminderDetail.nextMileage) }} km</b>
              </div>
              <div class="relative mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <label class="flex items-center gap-1.5">
                  <span class="whitespace-nowrap text-[11px] font-bold text-muted-foreground">固定保养里程</span>
                  <span class="relative inline-flex items-center">
                    <input
                      v-model="intervalDraft"
                      type="number"
                      inputmode="numeric"
                      min="100"
                      max="99999"
                      step="500"
                      class="compact-input !h-7 !w-24 !pr-8 !text-xs !font-bold"
                      :disabled="savingInterval"
                      aria-label="固定保养里程（公里）"
                      data-carlog-maintenance-interval
                      @change="saveMaintenanceInterval"
                    />
                    <span class="pointer-events-none absolute right-2.5 text-[10px] font-semibold text-muted-foreground">km</span>
                  </span>
                </label>
                <span v-if="savingInterval" class="text-[11px] text-muted-foreground">保存中…</span>
                <span v-else-if="intervalSaved" class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-300" data-carlog-interval-saved>已保存</span>
              </div>
              <p class="relative mt-2 text-[11px] leading-4 text-muted-foreground">
                当前里程 <b class="font-bold text-foreground">{{ formatMileage(reminderDetail.currentMileage) }} km</b>
                <template v-if="reminderDetail.baseDate"> · 上次保养 {{ reminderDetail.baseDate }}</template>
              </p>
            </template>

            <template v-else>
              <div class="relative mt-3 rounded-xl border border-dashed border-teal-500/30 bg-background/50 px-3 py-3">
                <p class="text-xs font-bold text-foreground">还没有保养里程</p>
                <p class="mt-1 text-[11px] leading-4 text-muted-foreground">
                  记一笔保养并填写里程后，这里会自动算出下一次保养里程。
                  <template v-if="reminderDetail.currentMileage">当前里程 {{ formatMileage(reminderDetail.currentMileage) }} km。</template>
                </p>
                <button
                  type="button"
                  class="btn-secondary mt-2 !h-8 !px-3 text-xs"
                  data-carlog-maintenance-add
                  @click="openCreateFor('maintenance', reminderVehicle)"
                >记一笔保养</button>
              </div>
            </template>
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
        <h2 class="mt-3 text-base font-extrabold text-foreground">
          {{ activeVehicle !== 'all' ? `「${activeVehicle}」还没有记录` : '还没有养车记录' }}
        </h2>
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
        v-else-if="!vehicleScopedRecords.length"
        class="surface mt-4 rounded-2xl px-4 py-9 text-center"
        data-carlog-vehicle-empty
      >
        <p class="text-sm font-bold text-foreground">「{{ activeVehicle }}」还没有记录</p>
        <p class="mx-auto mt-1 max-w-md text-xs leading-5 text-muted-foreground">
          记一笔保养、维修或花费后，这辆车的统计和下一次保养就会出现在这里。
        </p>
        <div class="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" class="btn-primary !h-9 !px-4 text-xs" data-carlog-vehicle-empty-add @click="openCreate">＋ 记一笔</button>
          <button type="button" class="btn-secondary !h-9 !px-4 text-xs" @click="activeVehicle = 'all'">查看全部车辆</button>
        </div>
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
              class="surface relative overflow-hidden rounded-2xl p-3.5 pl-4 sm:p-4 sm:pl-5"
              :data-carlog-record="record.id"
              :data-carlog-record-category="record.category"
            >
              <span class="absolute inset-y-0 left-0 w-[3px]" :class="categoryMeta(record.category).dot" aria-hidden="true"></span>
              <div class="flex items-start gap-3">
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
                  <h3 class="mt-1.5 break-words text-[15px] font-extrabold leading-6 text-foreground">{{ record.title }}</h3>
                </div>

                <div class="flex shrink-0 flex-col items-end gap-2">
                  <div class="text-right">
                    <p class="whitespace-nowrap text-base font-extrabold leading-5 text-foreground sm:text-lg">{{ formatYuan(record.cost_cents) }}</p>
                    <p class="mt-0.5 text-[10px] font-semibold text-muted-foreground">费用</p>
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
              </div>
              <dl
                v-if="(recordDetailFields.get(record.id) || []).length"
                class="carlog-detail-grid mt-3 grid gap-px overflow-hidden rounded-xl border border-border/60 bg-border/40"
                :data-carlog-detail-row="record.id"
              >
                <div
                  v-for="field in (recordDetailFields.get(record.id) || [])"
                  :key="field.key"
                  class="min-w-0 bg-background/55 px-3 py-2"
                  :data-carlog-detail-field="field.key"
                >
                  <dt class="text-[10px] font-bold text-muted-foreground" data-carlog-detail-label>{{ field.label }}</dt>
                  <dd class="mt-0.5 break-words text-xs font-semibold leading-5 text-foreground" data-carlog-detail-value>{{ field.value }}</dd>
                </div>
              </dl>
              <p v-if="record.note" class="mt-3 flex gap-2 text-xs leading-5 text-muted-foreground">
                <span class="shrink-0 font-bold text-foreground/55">{{ categoryMeta(record.category).noteLabel }}</span>
                <span class="min-w-0 whitespace-pre-line break-words">{{ record.note }}</span>
              </p>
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
          <span class="modal-label" data-carlog-title-label>{{ formMeta.titleLabel }} <span class="text-rose-500">*</span></span>
          <input
            v-model="form.title"
            class="modal-field mt-1.5"
            maxlength="60"
            :placeholder="formMeta.titlePlaceholder"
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
            <span class="modal-label" data-carlog-mileage-label>{{ formMeta.mileageLabel }} <small>公里（km）</small></span>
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
            <span class="modal-label" data-carlog-parts-label>{{ formMeta.partsLabel }} <small>可选</small></span>
            <input
              v-model="form.parts"
              class="modal-field mt-1.5"
              maxlength="120"
              :placeholder="formMeta.partsPlaceholder"
              autocomplete="off"
              data-carlog-parts
            />
          </label>
          <label class="block">
            <span class="modal-label" data-carlog-shop-label>{{ formMeta.shopLabel }} <small>可选</small></span>
            <input
              v-model="form.shop"
              class="modal-field mt-1.5"
              maxlength="60"
              :placeholder="formMeta.shopPlaceholder"
              autocomplete="off"
              data-carlog-shop
            />
          </label>
        </div>

        <label class="block">
          <span class="modal-label" data-carlog-note-label>{{ formMeta.noteLabel }} <small>可选</small></span>
          <textarea
            v-model="form.note"
            class="modal-field mt-1.5 min-h-[76px] resize-y"
            maxlength="500"
            rows="2"
            :placeholder="formMeta.notePlaceholder"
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

    <Modal v-model="vehicleManagerOpen" title="车辆管理" size="lg">
      <div class="space-y-4" data-carlog-vehicle-manager>
        <form class="flex flex-col gap-2 sm:flex-row sm:items-center" @submit.prevent="addVehicle">
          <label class="min-w-0 sm:flex-1">
            <span class="sr-only">车辆名称</span>
            <input
              v-model="newVehicleName"
              class="modal-field"
              maxlength="30"
              placeholder="输入车辆名称，如：朗逸1V122"
              :disabled="vehicleBusy"
              data-carlog-vehicle-add-input
            />
          </label>
          <button
            type="submit"
            class="btn-primary !h-10 !px-4 text-xs self-start sm:self-auto"
            :disabled="vehicleBusy"
            data-carlog-vehicle-add-submit
          >＋ 添加车辆</button>
        </form>
        <p class="text-[11px] leading-5 text-muted-foreground">
          重命名会同步更新名下记录；删除前需要先删掉该车的记录。固定保养里程可在主面板切换到车辆后修改。
        </p>
        <p
          v-if="vehicleActionError"
          class="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300"
          role="alert"
          data-carlog-vehicle-manager-error
        >{{ vehicleActionError }}</p>
        <div v-if="vehicleRows.length" class="max-h-[360px] space-y-2 overflow-y-auto pr-1" data-carlog-vehicle-list>
          <div
            v-for="row in vehicleRows"
            :key="`manager-${row.vehicle}`"
            class="rounded-xl border p-3"
            :class="activeVehicle === row.vehicle ? 'border-brand-500/40 bg-brand-500/[.05]' : 'border-border/60 bg-background/40'"
            :data-carlog-vehicle-row="row.vehicle"
            :data-carlog-vehicle-row-active="activeVehicle === row.vehicle ? 'true' : 'false'"
            :data-carlog-vehicle-record-count="row.recordCount"
          >
            <template v-if="renamingVehicle === row.vehicle">
              <form class="flex flex-col gap-2 sm:flex-row sm:items-center" @submit.prevent="submitRenameVehicle">
                <label class="min-w-0 sm:flex-1">
                  <span class="sr-only">新的车辆名称</span>
                  <input
                    v-model="renameVehicleDraft"
                    class="modal-field !h-9"
                    maxlength="30"
                    :disabled="vehicleBusy"
                    data-carlog-vehicle-rename-input
                  />
                </label>
                <div class="flex items-center gap-2 self-start sm:self-auto">
                  <button type="submit" class="btn-primary !h-9 !px-3 text-xs" :disabled="vehicleBusy" data-carlog-vehicle-rename-save>保存</button>
                  <button type="button" class="btn-ghost !h-9 !px-3 text-xs" :disabled="vehicleBusy" data-carlog-vehicle-rename-cancel @click="cancelRenameVehicle">取消</button>
                </div>
              </form>
            </template>
            <template v-else>
              <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="truncate text-sm font-extrabold text-foreground">{{ row.vehicle }}</span>
                    <span v-if="activeVehicle === row.vehicle" class="rounded-full bg-brand-500/12 px-2 py-0.5 text-[10px] font-bold text-brand-700 dark:text-brand-200">当前查看</span>
                  </div>
                  <p class="mt-1 text-[11px] text-muted-foreground">
                    {{ row.recordCount }} 条记录 · 累计 {{ formatYuan(row.totalCents) }}
                  </p>
                  <p class="mt-0.5 text-[11px] leading-5 text-muted-foreground">
                    当前里程 {{ row.currentMileage ? `${formatMileage(row.currentMileage)} km` : '—' }}
                    · 下一次保养 {{ row.hasBase ? `${formatMileage(row.nextMileage)} km` : '—' }}
                    <template v-if="row.hasBase"> · 固定 {{ formatMileage(row.interval) }} km</template>
                  </p>
                </div>
                <div class="flex shrink-0 flex-wrap items-center justify-end gap-1 self-end sm:self-auto">
                  <button
                    v-if="activeVehicle !== row.vehicle"
                    type="button"
                    class="btn-secondary !h-8 !px-2.5 text-[11px]"
                    :data-carlog-vehicle-row-switch="row.vehicle"
                    @click="switchVehicle(row.vehicle)"
                  >切换</button>
                  <button
                    type="button"
                    class="btn-ghost !h-8 !px-2.5 text-[11px]"
                    :disabled="vehicleBusy"
                    :data-carlog-vehicle-row-rename="row.vehicle"
                    @click="startRenameVehicle(row.vehicle)"
                  >重命名</button>
                  <button
                    type="button"
                    class="btn-ghost !h-8 !px-2.5 text-[11px] text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                    :disabled="vehicleBusy"
                    :data-carlog-vehicle-row-delete="row.vehicle"
                    @click="requestDeleteVehicle(row.vehicle)"
                  >删除</button>
                </div>
              </div>
            </template>
          </div>
        </div>
        <p
          v-else
          class="rounded-xl border border-dashed border-border/70 px-3 py-4 text-center text-xs text-muted-foreground"
          data-carlog-vehicle-list-empty
        >还没有车辆，先添加一辆。</p>
      </div>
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

    <ConfirmDialog
      v-model="vehicleDeleteOpen"
      title="删除车辆？"
      :message="vehicleDeleteMessage"
      confirm-text="删除"
      :loading="deletingVehicle"
      loading-text="删除中…"
      danger
      @confirm="confirmDeleteVehicle"
      @cancel="vehicleDeleteTarget = null"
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
  addCarVehicle,
  createCarRecord,
  deleteCarRecord,
  deleteCarVehicle,
  getCarRecords,
  renameCarVehicle,
  updateCarRecord,
  type CarRecord,
  type CarRecordCategory,
  type CarRecordInput,
} from '../api/carlog'
import { getAllConfigs, updateConfig } from '../api/config'

type CarDetailFieldKey = 'mileage' | 'parts' | 'shop'

interface CarDetailField {
  key: CarDetailFieldKey
  label: string
  value: string
}

interface MaintenanceRow {
  vehicle: string
  baseMileage: number
  baseDate: string
  currentMileage: number
  interval: number
  nextMileage: number
  remaining: number
  hasBase: boolean
}

interface CategoryMeta {
  label: string
  tone: string
  badge: string
  dot: string
  icon: string
  titleLabel: string
  titlePlaceholder: string
  mileageLabel: string
  partsLabel: string
  partsPlaceholder: string
  shopLabel: string
  shopPlaceholder: string
  noteLabel: string
  notePlaceholder: string
  detailOrder: CarDetailFieldKey[]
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
    titleLabel: '保养项目',
    titlePlaceholder: '如：更换机油、机滤',
    mileageLabel: '保养里程',
    partsLabel: '耗材',
    partsPlaceholder: '如：机油 4L、机滤',
    shopLabel: '门店',
    shopPlaceholder: '如：4S 店、维修厂',
    noteLabel: '保养备注',
    notePlaceholder: '例如：下次 18000 km 保养',
    detailOrder: ['mileage', 'parts', 'shop'],
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 3.2c2.6 3.3 5.2 5.9 5.2 9.2a5.2 5.2 0 0 1-10.4 0c0-3.3 2.6-5.9 5.2-9.2Z" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.4 13.6c.3 1.3 1.3 2.2 2.6 2.3" stroke-width="1.7" stroke-linecap="round"/></svg>',
  },
  repair: {
    label: '维修',
    tone: 'bg-blue-500/12 text-blue-600 dark:text-blue-300',
    badge: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
    dot: 'bg-blue-500',
    titleLabel: '维修项目',
    titlePlaceholder: '如：补胎、更换刹车片',
    mileageLabel: '维修里程',
    partsLabel: '更换配件',
    partsPlaceholder: '如：补胎片、刹车片',
    shopLabel: '维修门店',
    shopPlaceholder: '如：路边维修店、4S 店',
    noteLabel: '故障 / 维修说明',
    notePlaceholder: '例如：右前轮异响',
    detailOrder: ['mileage', 'parts', 'shop'],
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M14.5 6.5a4 4 0 0 0 5.2 5.2L11 20.4a2.3 2.3 0 0 1-3.3-3.3l8.7-8.7a4 4 0 0 0-1.9-1.9Z" stroke-width="1.7" stroke-linejoin="round"/><path d="M6.5 4.5 9 7 7.5 8.5 5 6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  modification: {
    label: '改装',
    tone: 'bg-violet-500/12 text-violet-600 dark:text-violet-300',
    badge: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
    dot: 'bg-violet-500',
    titleLabel: '改装项目',
    titlePlaceholder: '如：加装行车记录仪',
    mileageLabel: '施工里程',
    partsLabel: '改装配件',
    partsPlaceholder: '如：记录仪、脚垫',
    shopLabel: '施工门店',
    shopPlaceholder: '如：改装店',
    noteLabel: '改装说明',
    notePlaceholder: '例如：接线方式、注意事项',
    detailOrder: ['mileage', 'parts', 'shop'],
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 7h6M14 7h6M4 12h10M18 12h2M4 17h3M11 17h9" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="7" r="2" stroke-width="1.7"/><circle cx="16" cy="12" r="2" stroke-width="1.7"/><circle cx="9" cy="17" r="2" stroke-width="1.7"/></svg>',
  },
  inspection: {
    label: '审车',
    tone: 'bg-amber-500/12 text-amber-600 dark:text-amber-300',
    badge: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
    titleLabel: '审车项目',
    titlePlaceholder: '如：年检、上线检测',
    mileageLabel: '审车里程',
    partsLabel: '送检材料',
    partsPlaceholder: '如：行驶证、交强险保单',
    shopLabel: '检测站',
    shopPlaceholder: '如：机动车检测站',
    noteLabel: '检测备注',
    notePlaceholder: '例如：下次年检时间、检测结果',
    detailOrder: ['shop', 'parts', 'mileage'],
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="5" y="4.5" width="14" height="16" rx="2" stroke-width="1.7"/><path d="M9 4.5v-.9h6v.9" stroke-width="1.7" stroke-linejoin="round"/><path d="m8.5 13 2.2 2.2 4.5-4.6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  insurance: {
    label: '保险',
    tone: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-300',
    badge: 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300',
    dot: 'bg-cyan-500',
    titleLabel: '保险项目',
    titlePlaceholder: '如：交强险、商业险',
    mileageLabel: '投保里程',
    partsLabel: '保单 / 险种',
    partsPlaceholder: '如：交强险、商业险、保单号',
    shopLabel: '保险公司',
    shopPlaceholder: '如：平安、人保',
    noteLabel: '保障 / 备注',
    notePlaceholder: '例如：保单号、到期日',
    detailOrder: ['shop', 'parts', 'mileage'],
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 3.5 5 6.2v5c0 4.4 2.8 7.7 7 9.3 4.2-1.6 7-4.9 7-9.3v-5L12 3.5Z" stroke-width="1.7" stroke-linejoin="round"/><path d="m9 11.7 2 2 4-4.1" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  bodywork: {
    label: '修车',
    tone: 'bg-rose-500/12 text-rose-600 dark:text-rose-300',
    badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
    titleLabel: '维修项目',
    titlePlaceholder: '如：钣金、喷漆、换车灯',
    mileageLabel: '维修里程',
    partsLabel: '更换配件',
    partsPlaceholder: '如：前杠、车灯',
    shopLabel: '维修门店',
    shopPlaceholder: '如：钣喷店',
    noteLabel: '维修说明',
    notePlaceholder: '例如：事故 / 剐蹭位置',
    detailOrder: ['mileage', 'parts', 'shop'],
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 15v-2.6L6.6 8h10.8L19 12.4V15" stroke-width="1.7" stroke-linejoin="round"/><path d="M3.5 15h17v2.5H17V16H7v1.5H3.5V15Z" stroke-width="1.7" stroke-linejoin="round"/><path d="M7.4 12.3h9.2" stroke-width="1.7" stroke-linecap="round"/><path d="m17.5 8.5.6-1.6" stroke-width="1.7" stroke-linecap="round"/></svg>',
  },
  decoration: {
    label: '装饰',
    tone: 'bg-pink-500/12 text-pink-600 dark:text-pink-300',
    badge: 'bg-pink-500/12 text-pink-700 dark:text-pink-300',
    dot: 'bg-pink-500',
    titleLabel: '装饰项目',
    titlePlaceholder: '如：贴膜、脚垫、车衣',
    mileageLabel: '施工里程',
    partsLabel: '装饰材料',
    partsPlaceholder: '如：车膜、脚垫',
    shopLabel: '施工门店',
    shopPlaceholder: '如：贴膜店、汽配城',
    noteLabel: '装饰备注',
    notePlaceholder: '例如：施工师傅、注意事项',
    detailOrder: ['mileage', 'parts', 'shop'],
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m12 3 1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7L12 3Z" stroke-width="1.7" stroke-linejoin="round"/><path d="m18.5 15 .8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  },
  other: {
    label: '其他',
    tone: 'bg-slate-500/12 text-slate-600 dark:text-slate-300',
    badge: 'bg-slate-500/12 text-slate-700 dark:text-slate-300',
    dot: 'bg-slate-400',
    titleLabel: '项目 / 内容',
    titlePlaceholder: '如：洗车、停车费',
    mileageLabel: '里程',
    partsLabel: '材料 / 配件',
    partsPlaceholder: '如：材料、配件',
    shopLabel: '门店',
    shopPlaceholder: '如：门店',
    noteLabel: '备注',
    notePlaceholder: '补充说明',
    detailOrder: ['mileage', 'parts', 'shop'],
    icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor"><circle cx="6.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="17.5" cy="12" r="1.4"/></svg>',
  },
}

const categoryOptions = CATEGORY_ORDER.map((value) => ({ value, ...CATEGORY_META[value] }))

const DEFAULT_MAINTENANCE_INTERVAL_KM = 5000
const MIN_MAINTENANCE_INTERVAL_KM = 100
const MAX_MAINTENANCE_INTERVAL_KM = 99999
// 按车辆保存固定保养里程：不放进偏好设置 UI，由养车录页内修改；
// 作为个人配置会随双机同步自动带上。
const MAINTENANCE_INTERVAL_CONFIG_KEY = 'carlog_maintenance_intervals'
const VEHICLE_LIST_CONFIG_KEY = 'carlog_vehicles'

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
const maintenanceIntervals = ref<Record<string, number>>({})
const managedVehicles = ref<string[]>([])
const intervalDraft = ref(String(DEFAULT_MAINTENANCE_INTERVAL_KM))
const savingInterval = ref(false)
const intervalSaved = ref(false)
const vehicleManagerOpen = ref(false)
const newVehicleName = ref('')
const vehicleActionError = ref('')
const vehicleBusy = ref(false)
const renamingVehicle = ref<string | null>(null)
const renameVehicleDraft = ref('')
const vehicleDeleteOpen = ref(false)
const vehicleDeleteTarget = ref<string | null>(null)
const deletingVehicle = ref(false)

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

const formMeta = computed(() => categoryMeta(form.category))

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

function parseIntervalValue(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'string' && raw.trim() === '') return null
  const value = Math.round(Number(raw))
  if (!Number.isFinite(value)) return null
  if (value < MIN_MAINTENANCE_INTERVAL_KM || value > MAX_MAINTENANCE_INTERVAL_KM) return null
  return value
}

function parseIntervalMap(raw: unknown): Record<string, number> {
  if (!raw) return {}
  let data: unknown = raw
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch {
      return {}
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
  const out: Record<string, number> = {}
  for (const [vehicle, value] of Object.entries(data as Record<string, unknown>)) {
    const name = String(vehicle || '').trim()
    const interval = parseIntervalValue(value)
    if (name && interval !== null) out[name] = interval
  }
  return out
}

function parseVehicleList(raw: unknown): string[] {
  if (!raw) return []
  let data: unknown = raw
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(data)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of data) {
    const name = String(item || '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

function maintenanceIntervalFor(vehicle: string) {
  return maintenanceIntervals.value[vehicle] ?? DEFAULT_MAINTENANCE_INTERVAL_KM
}

function latestMileageForVehicle(vehicle: string): CarRecord | null {
  return records.value.find((record) =>
    (record.vehicle || '我的车') === vehicle && record.mileage > 0) || null
}

function latestMaintenanceForVehicle(vehicle: string): CarRecord | null {
  return records.value.find((record) =>
    (record.vehicle || '我的车') === vehicle
    && record.category === 'maintenance'
    && record.mileage > 0) || null
}

function maintenanceRowFor(vehicle: string): MaintenanceRow {
  const base = latestMaintenanceForVehicle(vehicle)
  const current = latestMileageForVehicle(vehicle)
  const interval = maintenanceIntervalFor(vehicle)
  const baseMileage = base?.mileage || 0
  const currentMileage = current?.mileage || baseMileage
  const nextMileage = base ? baseMileage + interval : 0
  return {
    vehicle,
    baseMileage,
    baseDate: base?.date || '',
    currentMileage,
    interval,
    nextMileage,
    remaining: base ? nextMileage - currentMileage : 0,
    hasBase: !!base,
  }
}

function maintenanceStatus(row: MaintenanceRow) {
  if (!row.hasBase) {
    return { text: '待记录保养', tone: 'bg-muted/70 text-muted-foreground' }
  }
  if (row.remaining < 0) {
    return { text: `已超 ${formatMileage(Math.abs(row.remaining))} km`, tone: 'bg-rose-500/12 text-rose-600 dark:text-rose-300' }
  }
  if (row.remaining === 0) {
    return { text: '到保养里程', tone: 'bg-amber-500/12 text-amber-700 dark:text-amber-300' }
  }
  if (row.remaining <= 500) {
    return { text: `还剩 ${formatMileage(row.remaining)} km`, tone: 'bg-amber-500/12 text-amber-700 dark:text-amber-300' }
  }
  return { text: `还剩 ${formatMileage(row.remaining)} km`, tone: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' }
}

const vehicles = computed(() => {
  const seen = new Set<string>()
  const out: string[] = []
  for (const vehicle of managedVehicles.value) {
    if (!seen.has(vehicle)) {
      seen.add(vehicle)
      out.push(vehicle)
    }
  }
  for (const record of records.value) {
    const vehicle = record.vehicle || '我的车'
    if (!seen.has(vehicle)) {
      seen.add(vehicle)
      out.push(vehicle)
    }
  }
  return out
})

const reminderVehicle = computed(() => {
  if (activeVehicle.value !== 'all' && vehicles.value.includes(activeVehicle.value)) {
    return activeVehicle.value
  }
  return vehicles.value[0] || ''
})

const maintenanceMode = computed<'list' | 'detail'>(() =>
  activeVehicle.value === 'all' && vehicles.value.length > 1 ? 'list' : 'detail')

const maintenanceRows = computed(() => vehicles.value.map((vehicle) => maintenanceRowFor(vehicle)))

const reminderDetail = computed(() => maintenanceRowFor(reminderVehicle.value))

const vehicleRows = computed(() => vehicles.value.map((vehicle) => {
  const scoped = records.value.filter((record) => (record.vehicle || '我的车') === vehicle)
  const row = maintenanceRowFor(vehicle)
  return {
    vehicle,
    recordCount: scoped.length,
    totalCents: scoped.reduce((sum, record) => sum + (record.cost_cents || 0), 0),
    currentMileage: row.currentMileage,
    hasBase: row.hasBase,
    nextMileage: row.nextMileage,
    interval: row.interval,
  }
}))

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

function buildDetailFields(record: CarRecord): CarDetailField[] {
  const meta = categoryMeta(record.category)
  const labels: Record<CarDetailFieldKey, string> = {
    mileage: meta.mileageLabel,
    parts: meta.partsLabel,
    shop: meta.shopLabel,
  }
  const values: Record<CarDetailFieldKey, string> = {
    mileage: record.mileage > 0 ? `${formatMileage(record.mileage)} km` : '',
    parts: record.parts || '',
    shop: record.shop || '',
  }
  return meta.detailOrder
    .map((key) => ({ key, label: labels[key], value: values[key] }))
    .filter((field) => field.value)
}

const recordDetailFields = computed(() => {
  const map = new Map<number, CarDetailField[]>()
  for (const record of records.value) map.set(record.id, buildDetailFields(record))
  return map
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

const vehicleDeleteMessage = computed(() => {
  if (!vehicleDeleteTarget.value) return ''
  return `「${vehicleDeleteTarget.value}」将从车辆管理中移除。`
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

watch([reminderVehicle, maintenanceIntervals], () => {
  intervalSaved.value = false
  if (!reminderVehicle.value) {
    intervalDraft.value = String(DEFAULT_MAINTENANCE_INTERVAL_KM)
    return
  }
  intervalDraft.value = String(maintenanceIntervalFor(reminderVehicle.value))
}, { immediate: true, deep: true })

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

async function loadVehicleConfigs() {
  try {
    const res = await getAllConfigs()
    if (res.data?.code === 0) {
      const data = res.data.data || {}
      maintenanceIntervals.value = parseIntervalMap(data[MAINTENANCE_INTERVAL_CONFIG_KEY])
      managedVehicles.value = parseVehicleList(data[VEHICLE_LIST_CONFIG_KEY])
    }
  } catch {
    /* 读取失败时使用默认的 5,000 km 与记录里的车辆名，不阻断养车录 */
  }
}

async function saveMaintenanceInterval() {
  if (savingInterval.value) return
  const vehicle = reminderVehicle.value
  if (!vehicle) return
  const previous = maintenanceIntervalFor(vehicle)
  const parsed = parseIntervalValue(intervalDraft.value)
  if (parsed === null) {
    intervalDraft.value = String(previous)
    showToast(`固定保养里程请填写 ${MIN_MAINTENANCE_INTERVAL_KM}～${MAX_MAINTENANCE_INTERVAL_KM} 公里`, 'error')
    return
  }
  if (parsed === previous) {
    intervalDraft.value = String(previous)
    return
  }

  const before = { ...maintenanceIntervals.value }
  maintenanceIntervals.value = { ...maintenanceIntervals.value, [vehicle]: parsed }
  savingInterval.value = true
  intervalSaved.value = false
  try {
    const res = await updateConfig(MAINTENANCE_INTERVAL_CONFIG_KEY, JSON.stringify(maintenanceIntervals.value))
    if (res.data?.code !== 0) {
      maintenanceIntervals.value = before
      intervalDraft.value = String(previous)
      showToast(res.data?.message || '保存固定保养里程失败', 'error')
      return
    }
    intervalSaved.value = true
    window.setTimeout(() => { intervalSaved.value = false }, 2000)
  } catch (err: any) {
    maintenanceIntervals.value = before
    intervalDraft.value = String(previous)
    showToast(err?.response?.data?.message || '保存固定保养里程失败', 'error')
  } finally {
    savingInterval.value = false
  }
}

function openVehicleManager() {
  vehicleActionError.value = ''
  newVehicleName.value = ''
  renamingVehicle.value = null
  renameVehicleDraft.value = ''
  vehicleManagerOpen.value = true
}

function switchVehicle(vehicle: string) {
  activeVehicle.value = vehicle
  vehicleManagerOpen.value = false
}

function vehicleErrorText(err: any, fallback: string) {
  return err?.response?.data?.message || fallback
}

async function addVehicle() {
  if (vehicleBusy.value) return
  vehicleActionError.value = ''
  const name = newVehicleName.value.trim()
  if (!name) {
    vehicleActionError.value = '请填写车辆名称'
    return
  }
  if (vehicles.value.includes(name)) {
    vehicleActionError.value = '已存在同名车辆'
    return
  }
  vehicleBusy.value = true
  try {
    const res = await addCarVehicle(name)
    if (res.data?.code !== 0) {
      vehicleActionError.value = res.data?.message || '添加车辆失败'
      return
    }
    newVehicleName.value = ''
    await loadVehicleConfigs()
    activeVehicle.value = name
    activeCategory.value = 'all'
    vehicleManagerOpen.value = false
    showToast('已添加车辆')
  } catch (err: any) {
    vehicleActionError.value = vehicleErrorText(err, '添加车辆失败')
  } finally {
    vehicleBusy.value = false
  }
}

function startRenameVehicle(vehicle: string) {
  vehicleActionError.value = ''
  renamingVehicle.value = vehicle
  renameVehicleDraft.value = vehicle
}

function cancelRenameVehicle() {
  renamingVehicle.value = null
  renameVehicleDraft.value = ''
}

async function submitRenameVehicle() {
  if (vehicleBusy.value) return
  const from = renamingVehicle.value
  if (!from) return
  vehicleActionError.value = ''
  const to = renameVehicleDraft.value.trim()
  if (!to) {
    vehicleActionError.value = '请填写车辆名称'
    return
  }
  if (to === from) {
    cancelRenameVehicle()
    return
  }
  if (vehicles.value.includes(to)) {
    vehicleActionError.value = '已存在同名车辆'
    return
  }
  vehicleBusy.value = true
  try {
    const res = await renameCarVehicle(from, to)
    if (res.data?.code !== 0) {
      vehicleActionError.value = res.data?.message || '重命名车辆失败'
      return
    }
    await Promise.all([loadVehicleConfigs(), loadRecords()])
    if (activeVehicle.value === from) activeVehicle.value = to
    cancelRenameVehicle()
    showToast('车辆已重命名')
  } catch (err: any) {
    vehicleActionError.value = vehicleErrorText(err, '重命名车辆失败')
  } finally {
    vehicleBusy.value = false
  }
}

function requestDeleteVehicle(vehicle: string) {
  vehicleActionError.value = ''
  const row = vehicleRows.value.find((item) => item.vehicle === vehicle)
  if (row && row.recordCount > 0) {
    vehicleActionError.value = `该车还有 ${row.recordCount} 条记录，请先删除记录`
    return
  }
  vehicleDeleteTarget.value = vehicle
  vehicleDeleteOpen.value = true
}

async function confirmDeleteVehicle() {
  const target = vehicleDeleteTarget.value
  if (!target || deletingVehicle.value) return
  deletingVehicle.value = true
  vehicleActionError.value = ''
  try {
    const res = await deleteCarVehicle(target)
    if (res.data?.code !== 0) {
      vehicleDeleteOpen.value = false
      vehicleActionError.value = res.data?.message || '删除车辆失败'
      return
    }
    await loadVehicleConfigs()
    if (activeVehicle.value === target) {
      activeVehicle.value = 'all'
      activeCategory.value = 'all'
    }
    if (renamingVehicle.value === target) cancelRenameVehicle()
    vehicleDeleteOpen.value = false
    vehicleDeleteTarget.value = null
    showToast('车辆已删除')
  } catch (err: any) {
    vehicleDeleteOpen.value = false
    vehicleActionError.value = vehicleErrorText(err, '删除车辆失败')
  } finally {
    deletingVehicle.value = false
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

function openCreateFor(category: CarRecordCategory, vehicle = '') {
  editingId.value = null
  formError.value = ''
  resetForm(category)
  if (vehicle) form.vehicle = vehicle
  formOpen.value = true
}

function openCreate() {
  openCreateFor(activeCategory.value === 'all' ? 'maintenance' : activeCategory.value)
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

onMounted(() => {
  void loadRecords()
  void loadVehicleConfigs()
})
</script>

<style scoped>
.carlog-filter-scroll {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.carlog-filter-scroll::-webkit-scrollbar {
  display: none;
}
.carlog-detail-grid {
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
}
</style>

<template>
  <div class="page-container mx-auto max-w-5xl animate-fade-in" data-work-page>
    <PageHeader
      title="工作提醒"
      :icon="authStore.workReminderIcon"
      icon-tone="bg-amber-500/10 text-amber-600 dark:text-amber-300"
      description="统一维护本职工作清单，对各项工作配置时间，到期准时提醒。主任务下可挂子任务，每个子任务单独设置提醒时间与完成进度；单主任务或整组任务都可以设置重复周期，整组完成后一起顺延到下一轮。"
    >
      <template #actions>
        <button type="button" class="btn-secondary !h-9 !px-3 text-xs" data-work-change-icon @click="iconPickerOpen = true">
          <ListIcon :name="authStore.workReminderIcon" :size="16" />
          更换图标
        </button>
        <button type="button" class="btn-primary !h-9 !px-4 text-xs" data-work-add @click="openCreateMain">
          ＋ 新建主任务
        </button>
      </template>
    </PageHeader>

    <div
      v-if="errorMsg"
      class="surface mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-sm text-destructive"
      role="alert"
      data-work-error
    >
      <span>{{ errorMsg }}</span>
      <button type="button" class="btn-secondary !h-8 !px-3 text-xs" @click="loadTasks()">重试</button>
    </div>

    <template v-if="loading">
      <div class="mt-4 flex flex-wrap gap-2">
        <div v-for="i in 4" :key="i" class="h-7 w-24 animate-pulse rounded-full bg-muted"></div>
      </div>
      <div class="mt-4 space-y-3">
        <div v-for="i in 3" :key="i" class="surface h-28 animate-pulse rounded-2xl"></div>
      </div>
    </template>

    <template v-else>
      <div class="mt-4 flex flex-wrap items-center gap-2" data-work-stats>
        <span class="work-stat" data-work-stat="main_tasks">主任务 <b>{{ stats.main_tasks }}</b></span>
        <span class="work-stat" data-work-stat="subtasks">子任务 <b>{{ stats.subtasks }}</b></span>
        <span class="work-stat" data-work-stat="open">未完成 <b>{{ stats.open }}</b></span>
        <span class="work-stat" data-work-stat="completed">已完成 <b>{{ stats.completed }}</b></span>
        <span v-if="stats.overdue" class="work-stat !bg-rose-500/10 !text-rose-600 dark:!text-rose-300" data-work-stat="overdue">
          已逾期 <b>{{ stats.overdue }}</b>
        </span>
        <span v-if="notice" class="ml-auto text-[11px] font-semibold text-emerald-600 dark:text-emerald-300" data-work-notice>
          {{ notice }}
        </span>
      </div>

      <div v-if="!tasks.length" class="surface mt-4 flex flex-col items-center gap-3 rounded-2xl px-6 py-12 text-center" data-work-empty>
        <span class="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-300">
          <ListIcon :name="authStore.workReminderIcon" :size="24" />
        </span>
        <div>
          <p class="text-sm font-bold text-foreground">还没有工作提醒</p>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">新建一个主任务，再在下面添加子任务；每个子任务都能单独设提醒时间、进度和重复周期。</p>
        </div>
        <button type="button" class="btn-primary !h-9 !px-4 text-xs" data-work-empty-add @click="openCreateMain">＋ 新建主任务</button>
      </div>

      <section v-else class="mt-4 space-y-4" data-work-list>
        <article
          v-for="task in sortedTasks"
          :key="task.id"
          class="surface overflow-hidden rounded-2xl"
          :class="{ 'overflow-visible': draggingParentId === task.id, 'work-main-ended': task.effective_completed }"
          data-work-task="main"
          :data-work-id="task.id"
          :data-work-ended="task.effective_completed ? 'true' : 'false'"
          :data-work-waiting="task.waiting_next_cycle ? 'true' : 'false'"
          :data-work-next-cycle="task.next_cycle_at || ''"
          @contextmenu.prevent.stop="openWorkMenu(task, 'main', $event)"
        >
          <div class="flex flex-wrap items-start gap-3 p-3 sm:p-4">
            <button
              v-if="task.children.length"
              type="button"
              class="work-collapse-toggle"
              :aria-expanded="isExpanded(task.id) ? 'true' : 'false'"
              :aria-label="isExpanded(task.id) ? '收起子任务' : '展开子任务'"
              :title="isExpanded(task.id) ? '收起子任务' : '展开子任务'"
              data-work-collapse-toggle
              @click="toggleExpanded(task.id)"
            >
              <svg
                viewBox="0 0 24 24"
                class="h-3.5 w-3.5 transition-transform"
                :class="{ 'rotate-90': isExpanded(task.id) }"
                fill="none"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path d="m9 6 6 6-6 6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
            <span
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              :class="task.effective_completed ? 'bg-muted text-muted-foreground' : 'bg-amber-500/10 text-amber-600 dark:text-amber-300'"
            >
              <ListIcon :name="authStore.workReminderIcon" :size="18" />
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex min-w-0 items-baseline gap-x-2">
                <h2
                  class="min-w-0 truncate text-sm font-extrabold leading-5"
                  :class="[
                    task.effective_completed ? 'text-muted-foreground' : 'text-foreground',
                    task.notes ? 'max-w-[45%] shrink-0' : 'max-w-full',
                  ]"
                  :title="task.title"
                  data-work-title
                >{{ task.title }}</h2>
                <p
                  v-if="task.notes"
                  class="min-w-0 flex-1 truncate text-[11px] leading-4"
                  :class="task.effective_completed ? 'text-muted-foreground/70' : 'text-muted-foreground'"
                  :title="task.notes"
                  data-work-notes
                >{{ task.notes }}</p>
              </div>
              <p
                class="mt-0.5 truncate text-[10px] font-bold tracking-[0.12em] text-muted-foreground"
                :title="workMainMetaText(task)"
                data-work-meta
              >
                工作安排 · 主任务
                <span v-if="task.children.length" class="ml-1.5" data-work-subcount>· {{ task.children.length }} 个子任务</span>
                <span
                  v-if="task.effective_completed"
                  class="ml-1.5"
                  data-work-ended-label
                >· {{ task.waiting_next_cycle && task.next_cycle_at ? ('等待下次循环 · ' + formatDue(task.next_cycle_at, task.repeat_rule)) : '已结束' }}</span>
              </p>
            </div>
            <div class="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:shrink-0">
              <span v-if="task.children.length" class="work-pct" :class="{ 'work-pct-ended': task.effective_completed }" data-work-main-progress>{{ task.effective_progress }}%</span>
              <button type="button" class="work-action" data-work-add-subtask @click="openCreateSub(task)">＋ 新增子任务</button>
              <button type="button" class="work-action" data-work-edit @click="openEdit(task)">编辑</button>
              <button type="button" class="work-action hover:!text-rose-500" data-work-delete @click="askDelete(task)">删除</button>
              <button type="button" class="work-action" title="更多操作" aria-label="更多操作" data-work-menu @click.stop="openWorkMenu(task, 'main', $event)">⋯</button>
            </div>
          </div>

          <!-- 主任务时间段：有子任务时显示，子任务时间只能在时间段内选择 -->
          <div
            v-if="task.children.length"
            class="mx-3 mb-3 flex min-h-[44px] flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-muted/35 px-3 py-2 sm:mx-4 sm:mb-4"
            data-work-main-range
          >
            <span class="work-field-label">主任务时间段</span>
            <button
              v-if="task.start_at && task.end_at"
              type="button"
              class="work-chip"
              :title="formatDateRange(task.start_at, task.end_at, 'yearly')"
              data-work-range-label
              @click="openEdit(task)"
            >{{ formatDateRange(task.start_at, task.end_at, task.repeat_rule) }}</button>
            <span v-else class="text-[11px] text-muted-foreground" data-work-range-empty>未设置（子任务时间不受限制）</span>
            <span v-if="task.repeat_rule !== 'none'" class="work-chip" data-work-main-repeat>{{ repeatLabel(task.repeat_rule) }}</span>
            <button type="button" class="work-action ml-auto" data-work-range-edit @click="openEdit(task)">修改时间</button>
          </div>

          <!-- 单主任务：提醒时间/重复周期/进度都设在主任务自己身上 -->
          <div
            v-if="!task.children.length"
            class="mx-3 mb-3 flex min-h-[44px] flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-muted/35 px-3 py-2 sm:mx-4 sm:mb-4"
            data-work-main-reminder
          >
            <button type="button" class="work-chip" :class="{ 'work-chip-overdue': isOverdue(task) }" :title="formatDueFull(task.due_at)" data-work-due @click="openEdit(task)">
              <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" aria-hidden="true">
                <circle cx="12" cy="12" r="8.2" stroke-width="1.7"/><path d="M12 7.5V12l3 1.8" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              {{ formatDue(task.due_at, task.repeat_rule) }}
            </button>
            <span v-if="task.repeat_rule !== 'none'" class="work-chip" data-work-repeat>
              {{ repeatLabel(task.repeat_rule) }}
            </span>
            <span v-if="task.repeat_notify_minutes > 0" class="work-chip" data-work-repeat-notify>
              {{ notifyIntervalLabel(task.repeat_notify_minutes) }}
            </span>
            <button
              type="button"
              class="work-chip"
              :class="task.effective_completed ? 'work-chip-ended' : ''"
              :disabled="task.waiting_next_cycle"
              :title="task.waiting_next_cycle ? '本轮已完成，等待下次循环' : ''"
              data-work-toggle
              @click="toggleDone(task)"
            >
              {{ task.waiting_next_cycle ? '等待下次循环' : (task.effective_completed ? '已完成' : (task.repeat_rule !== 'none' ? '完成本次' : '标记完成')) }}
            </button>
            <div class="ml-auto flex min-w-[9rem] flex-1 items-center gap-2 sm:max-w-[16rem]">
              <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div class="h-full rounded-full bg-amber-500 transition-all" :class="{ 'work-bar-ended': task.effective_completed }" :style="{ width: task.effective_progress + '%' }"></div>
              </div>
              <button type="button" class="work-pct" :class="{ 'work-pct-ended': task.effective_completed }" data-work-progress @click="openEdit(task)">{{ task.effective_progress }}%</button>
            </div>
          </div>
          <p v-else v-show="isExpanded(task.id)" class="mx-3 mb-3 text-[11px] leading-4 text-muted-foreground sm:mx-4 sm:mb-4" data-work-main-hint>
            主任务下已有 {{ task.children.length }} 个子任务，提醒时间由各子任务单独设置；主任务进度自动计算。
            <template v-if="task.repeat_rule !== 'none'">整组按「{{ repeatLabel(task.repeat_rule) }}」循环，子任务单独重复不生效。</template>
            <template v-else>子任务可各自设置重复周期。</template>
          </p>

          <!-- 子任务：像图样一样缩进挂在主任务下，每一行自己设提醒时间、进度、重复周期 -->
          <div
            v-if="task.children.length"
            v-show="isExpanded(task.id)"
            class="mx-3 mb-3 space-y-2 border-l-2 border-amber-400/40 pl-3 sm:mx-4 sm:mb-4 sm:pl-4"
            :class="{ 'work-children-ended': task.effective_completed }"
            data-work-children
          >
            <div
              v-for="child in task.children"
              :key="child.id"
              class="rounded-xl border border-border/60 bg-surface/60 p-2.5 sm:p-3"
              :class="{ 'work-subtask-dragging': draggingChildId === child.id, 'work-subtask-ended': child.effective_completed }"
              data-work-task="subtask"
              :data-work-id="child.id"
              :data-work-ended="child.effective_completed ? 'true' : 'false'"
              :data-work-waiting="child.waiting_next_cycle ? 'true' : 'false'"
              @contextmenu.prevent.stop="openWorkMenu(child, 'sub', $event)"
            >
              <div class="flex flex-wrap items-start gap-2">
                <button
                  v-if="task.children.length > 1"
                  type="button"
                  class="work-drag-handle"
                  title="按住拖动排序"
                  aria-label="按住拖动排序子任务"
                  data-work-subtask-handle
                  @pointerdown="startSubtaskDrag($event, task, child)"
                  @click.stop
                >
                  <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
                    <circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/>
                    <circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/>
                    <circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>
                  </svg>
                </button>
                <button
                  type="button"
                  class="work-check"
                  :class="{ 'work-check-done': child.effective_completed, 'work-check-waiting': child.waiting_next_cycle }"
                  :disabled="child.waiting_next_cycle"
                  :aria-pressed="child.effective_completed ? 'true' : 'false'"
                  :aria-label="child.waiting_next_cycle ? '本轮已完成，等待下次循环' : (child.effective_completed ? '取消完成' : '标记完成')"
                  :title="child.waiting_next_cycle ? '本轮已完成，等待下次循环' : (child.effective_completed ? '取消完成' : '标记完成')"
                  data-work-toggle
                  @click="toggleDone(child)"
                >
                  <svg v-if="child.effective_completed" viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" aria-hidden="true">
                    <path d="m5 12.5 4.5 4.5L19 7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                </button>
                <div class="min-w-0 flex-1">
                  <div class="flex min-w-0 items-baseline gap-x-1.5">
                    <p
                      class="min-w-0 truncate text-[13px] font-bold leading-5 text-foreground"
                      :class="[
                        { 'text-muted-foreground line-through': child.effective_completed },
                        child.notes ? 'max-w-[45%] shrink-0' : 'max-w-full',
                      ]"
                      :title="child.title"
                      data-work-title
                    >{{ child.title }}</p>
                    <p v-if="child.notes" class="min-w-0 flex-1 truncate text-[11px] leading-4" :class="child.effective_completed ? 'text-muted-foreground/70' : 'text-muted-foreground'" :title="child.notes" data-work-notes>{{ child.notes }}</p>
                  </div>
                  <p class="mt-0.5 truncate text-[10px] font-bold tracking-[0.12em] text-muted-foreground" title="工作安排 · 子任务" data-work-meta>工作安排 · 子任务</p>
                </div>
                <div class="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:shrink-0">
                  <button type="button" class="work-chip" :class="{ 'work-chip-overdue': isOverdue(child), 'work-chip-ended': child.effective_completed }" :title="formatDueFull(child.due_at)" data-work-due @click="openEdit(child)">
                    {{ formatDue(child.due_at, effectiveWorkRepeat(task, child)) }}
                  </button>
                  <span v-if="task.repeat_rule === 'none' && child.repeat_rule !== 'none'" class="work-chip" data-work-repeat>{{ repeatLabel(child.repeat_rule) }}</span>
                  <span v-if="child.repeat_notify_minutes > 0" class="work-chip" data-work-repeat-notify>{{ notifyIntervalLabel(child.repeat_notify_minutes) }}</span>
                  <span v-if="child.waiting_next_cycle" class="work-chip work-chip-ended" data-work-waiting-label>等待下次循环</span>
                  <button type="button" class="work-pct" :class="{ 'work-pct-ended': child.effective_completed }" data-work-progress @click="openEdit(child)">{{ child.effective_progress }}%</button>
                  <button type="button" class="work-action" data-work-edit @click="openEdit(child)">设置</button>
                  <button type="button" class="work-action hover:!text-rose-500" data-work-delete @click="askDelete(child)">删除</button>
                  <button type="button" class="work-action" title="更多操作" aria-label="更多操作" data-work-menu @click.stop="openWorkMenu(child, 'sub', $event)">⋯</button>
                </div>
              </div>
              <div class="mt-2 flex items-center gap-2">
                <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div class="h-full rounded-full bg-amber-500 transition-all" :class="{ 'work-bar-ended': child.effective_completed }" :style="{ width: child.effective_progress + '%' }"></div>
                </div>
              </div>
            </div>
          </div>
        </article>
      </section>
    </template>

    <!-- 新建/编辑任务：提醒时间、重复周期、完成进度都集中在这一处 -->
    <Modal v-model="formOpen" :title="formTitle" size="lg">
      <form class="space-y-4" @submit.prevent="saveForm">
        <label class="block">
          <span class="work-field-label">任务标题</span>
          <input
            v-model="form.title"
            type="text"
            maxlength="200"
            class="input-field mt-1.5"
            placeholder="例如：年度设备检修计划"
            data-work-title-input
          />
        </label>
        <label class="block">
          <span class="work-field-label">备注（可选）</span>
          <textarea
            v-model="form.notes"
            rows="3"
            class="input-field mt-1.5 !py-2 text-[13px] leading-5"
            placeholder="补充说明"
            data-work-notes-input
          ></textarea>
        </label>

        <template v-if="formHasChildren">
          <div
            class="rounded-xl border border-border/60 bg-muted/50 px-3 py-2.5 text-[11px] leading-5 text-muted-foreground"
            data-work-children-hint
          >
            主任务下已有子任务，提醒时间与完成进度由各子任务单独设置；主任务可设置整组重复周期，进度自动按子任务计算。
          </div>
          <div class="rounded-xl border border-border/60 bg-muted/50 px-3 py-2.5" data-work-main-range-form>
            <span class="work-field-label">主任务时间段</span>
            <div class="mt-1.5 grid gap-2 sm:grid-cols-2">
              <label class="block">
                <span class="work-field-label">开始日期</span>
                <input
                  v-model="form.rangeStart"
                  type="date"
                  class="input-field mt-1.5"
                  :max="form.rangeEnd || undefined"
                  data-work-main-range-start
                />
              </label>
              <label class="block">
                <span class="work-field-label">结束日期</span>
                <input
                  v-model="form.rangeEnd"
                  type="date"
                  class="input-field mt-1.5"
                  :min="form.rangeStart || undefined"
                  data-work-main-range-end
                />
              </label>
            </div>
            <label class="mt-2 block">
              <span class="work-field-label">重复周期</span>
              <select
                v-model="form.repeat_rule"
                class="input-field mt-1.5"
                data-work-main-repeat-input
              >
                <option value="none">不重复</option>
                <option value="daily">每天</option>
                <option value="weekly">每周</option>
                <option value="monthly">每月</option>
                <option value="yearly">每年</option>
              </select>
            </label>
            <p class="mt-1.5 text-[10px] leading-4 text-muted-foreground">
              子任务的提醒时间只能在主任务时间段内选择；不设置时子任务时间不受限制。时间段留空即取消限制。
            </p>
            <p class="mt-1.5 text-[10px] leading-4 text-muted-foreground">
              整组任务按此周期循环：全部子任务完成一轮后，下一轮自动顺延提醒时间。
              <template v-if="formChildrenMissingDue">有子任务未设置提醒时间，开启整组重复前请先给每个子任务设好时间。</template>
            </p>
          </div>
        </template>
        <template v-else>
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <span class="work-field-label">提醒时间</span>
              <div class="mt-1.5 flex items-stretch gap-1.5">
                <input
                  v-model="form.dueLocal"
                  type="datetime-local"
                  class="input-field min-w-0 flex-1 !py-1.5 text-[13px]"
                  :min="formParentRangeStart ? toLocalInput(formParentRangeStart) : undefined"
                  :max="formParentRangeEnd ? toLocalInput(formParentRangeEnd) : undefined"
                  data-work-due-input
                />
                <button v-if="form.dueLocal" type="button" class="btn-secondary !h-9 shrink-0 !px-3 text-xs" data-work-due-clear @click="form.dueLocal = ''">
                  清除
                </button>
              </div>
              <p
                v-if="form.parentId > 0 && formParentRangeStart && formParentRangeEnd"
                class="mt-1 text-[10px] leading-4 text-muted-foreground"
                :title="formatDateRange(formParentRangeStart, formParentRangeEnd, 'yearly')"
                data-work-parent-range-hint
              >主任务时间段：{{ formatDateRange(formParentRangeStart, formParentRangeEnd, formParentRepeat) }}；子任务提醒时间只能在此范围内选择，未填时默认当前时间。</p>
            </div>
            <div
              v-if="form.parentId > 0 && formParentRepeat !== 'none'"
              class="rounded-xl border border-border/60 bg-muted/50 px-3 py-2 text-[11px] leading-5 text-muted-foreground sm:col-span-2"
              data-work-parent-repeat-hint
            >
              主任务已设置整组重复（{{ repeatLabel(formParentRepeat) }}）；子任务按整组周期循环，子任务单独的重复周期暂不生效，重复提醒间隔仍可单独设置。
            </div>
            <label v-if="!(form.parentId > 0 && formParentRepeat !== 'none')" class="block">
              <span class="work-field-label">重复周期</span>
              <select
                v-model="form.repeat_rule"
                class="input-field mt-1.5"
                :disabled="!form.dueLocal"
                :title="!form.dueLocal ? '请先选择提醒时间' : '重复周期'"
                data-work-repeat-input
              >
                <option value="none">不重复</option>
                <option value="daily">每天</option>
                <option value="weekly">每周</option>
                <option value="monthly">每月</option>
                <option value="yearly">每年</option>
              </select>
            </label>
            <div>
              <span class="work-field-label">重复提醒间隔</span>
              <div class="mt-1.5" :class="{ 'pointer-events-none opacity-50': !form.dueLocal }">
                <RepeatNotifySelect v-model="form.repeat_notify_minutes" data-work-repeat-notify-input />
              </div>
              <p class="mt-1 text-[10px] leading-4 text-muted-foreground">到点后未完成时，按这个间隔再提醒。</p>
            </div>
            <div>
              <span class="work-field-label">完成进度</span>
              <div class="mt-1.5 flex items-center gap-2">
                <input
                  v-model.number="form.progress"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  class="h-1.5 flex-1 accent-amber-500"
                  :class="formWaiting ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'"
                  :disabled="formWaiting"
                  ref="progressRangeRef"
                  data-work-progress-range
                />
                <span class="w-11 shrink-0 text-right text-xs font-extrabold text-foreground" data-work-progress-value>{{ form.progress }}%</span>
              </div>
              <div class="mt-1.5 flex flex-wrap gap-1">
                <button
                  v-for="p in [0, 25, 50, 75, 100]"
                  :key="p"
                  type="button"
                  class="work-quick-pct"
                  :class="{ 'work-quick-pct-active': form.progress === p, 'work-quick-pct-disabled': formWaiting }"
                  :disabled="formWaiting"
                  :data-work-progress-quick="p"
                  @click="form.progress = p"
                >{{ p }}%</button>
              </div>
              <p v-if="formWaiting" class="mt-1 text-[10px] leading-4 text-muted-foreground" :title="formNextCycleAt ? formatDueFull(formNextCycleAt) : undefined" data-work-waiting-hint>
                本轮已完成，等待下次循环{{ formNextCycleAt ? '（' + formatDue(formNextCycleAt, formEffectiveRepeat) + '）' : '' }}；下次循环开始后可调整进度。
              </p>
            </div>
          </div>
          <p class="text-[11px] leading-5 text-muted-foreground">
            没有提醒时间也可以保存；设置重复周期前先选择提醒时间。进度到 100% 即视为完成；本轮全部完成后卡片变灰，到达下一次循环时间后恢复。
          </p>
        </template>

        <p v-if="formError" class="text-xs font-semibold text-destructive" data-work-form-error>{{ formError }}</p>
        <div class="flex justify-end gap-2 border-t border-border/70 pt-3">
          <button type="button" class="btn-secondary !h-9 !px-4 text-xs" @click="formOpen = false">取消</button>
          <button type="submit" class="btn-primary !h-9 !px-5 text-xs" :disabled="saving || !form.title.trim()" data-work-save>
            {{ saving ? '保存中…' : '保存' }}
          </button>
        </div>
      </form>
    </Modal>

    <IconPickerDialog
      v-model="iconPickerOpen"
      :current="authStore.workReminderIcon"
      target-name="工作提醒"
      @select="saveWorkIcon"
    />

    <ConfirmDialog
      v-model="deleteOpen"
      danger
      title="删除工作提醒？"
      :message="deleteMessage"
      confirm-text="删除"
      loading-text="删除中…"
      :loading="deleting"
      @confirm="confirmDelete"
    />

    <ContextMenu
      v-model:open="workMenu.open"
      :x="workMenu.x"
      :y="workMenu.y"
      :items="workMenuItems"
      :heading="workMenu.task?.title || ''"
      @select="onWorkMenuSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import Modal from '../components/Modal.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import RepeatNotifySelect from '../components/RepeatNotifySelect.vue'
import IconPickerDialog from '../components/IconPickerDialog.vue'
import ListIcon from '../components/ListIcon.vue'
import ContextMenu from '../components/ContextMenu.vue'
import type { ContextMenuItem } from '../components/ContextMenu.vue'
import { updateConfig } from '../api/config'
import { useAuthStore } from '../stores/auth'
import {
  createWorkTask,
  deleteWorkTask,
  getWorkTasks,
  reorderWorkTasks,
  setWorkTaskProgress,
  updateWorkTask,
  type WorkStats,
  type WorkTask,
} from '../api/work'

interface WorkClipboardNode {
  title: string
  notes: string
  due_at: string | null
  repeat_rule: string
  repeat_notify_minutes: number
}

interface WorkClipboard {
  kind: 'main' | 'sub'
  title: string
  notes: string
  due_at: string | null
  start_at: string | null
  end_at: string | null
  repeat_rule: string
  repeat_notify_minutes: number
  children: WorkClipboardNode[]
}

const WORK_CLIPBOARD_KEY = 'workReminder.clipboard.v1'

function readWorkClipboard(): WorkClipboard | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(WORK_CLIPBOARD_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<WorkClipboard> | null
    if (!parsed || (parsed.kind !== 'main' && parsed.kind !== 'sub') || typeof parsed.title !== 'string') return null
    return {
      kind: parsed.kind,
      title: parsed.title,
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
      due_at: typeof parsed.due_at === 'string' ? parsed.due_at : null,
      start_at: typeof parsed.start_at === 'string' ? parsed.start_at : null,
      end_at: typeof parsed.end_at === 'string' ? parsed.end_at : null,
      repeat_rule: typeof parsed.repeat_rule === 'string' ? parsed.repeat_rule : 'none',
      repeat_notify_minutes: Number(parsed.repeat_notify_minutes) || 0,
      children: Array.isArray(parsed.children)
        ? parsed.children.filter((child): child is WorkClipboardNode => !!child && typeof child.title === 'string').map((child) => ({
            title: child.title,
            notes: typeof child.notes === 'string' ? child.notes : '',
            due_at: typeof child.due_at === 'string' ? child.due_at : null,
            repeat_rule: typeof child.repeat_rule === 'string' ? child.repeat_rule : 'none',
            repeat_notify_minutes: Number(child.repeat_notify_minutes) || 0,
          }))
        : [],
    }
  } catch {
    return null
  }
}

const workClipboard = ref<WorkClipboard | null>(readWorkClipboard())

const authStore = useAuthStore()
const tasks = ref<WorkTask[]>([])
const stats = ref<WorkStats>({ main_tasks: 0, subtasks: 0, open: 0, completed: 0, overdue: 0 })
const loading = ref(true)
const errorMsg = ref('')
const notice = ref('')
const progressRangeRef = ref<HTMLInputElement | null>(null)
const workMenu = reactive<{
  open: boolean
  x: number
  y: number
  task: WorkTask | null
  kind: 'main' | 'sub' | null
}>({ open: false, x: 0, y: 0, task: null, kind: null })

const iconPickerOpen = ref(false)
const draggingChildId = ref(0)
const draggingParentId = ref(0)
const reordering = ref(false)
// 主任务卡片默认折叠（只显示标题/进度/操作）；展开过的主任务在当前页面内保持展开。
const expandedTaskIds = ref<Set<number>>(new Set())
const formWaiting = ref(false)
const formNextCycleAt = ref('')
const formOpen = ref(false)
const saving = ref(false)
const formError = ref('')
const form = reactive({
  id: 0,
  parentId: 0,
  title: '',
  notes: '',
  dueLocal: '',
  repeat_rule: 'none',
  repeat_notify_minutes: 0,
  rangeStart: '',
  rangeEnd: '',
  progress: 0,
  originalProgress: 0,
  version: 0,
})
const formHasChildren = ref(false)
const formKind = ref<'main' | 'sub' | 'edit'>('main')
// 子任务表单里所属主任务的时间段（ISO），用于限制 dueLocal 的可选范围。
const formParentRangeStart = ref('')
const formParentRangeEnd = ref('')
// 子任务所属主任务的整组重复周期；有值时子任务表单隐藏自己的重复设置。
const formParentRepeat = ref('none')
const formEffectiveRepeat = computed(() => {
  if (form.parentId > 0 && formParentRepeat.value !== 'none') return formParentRepeat.value
  return form.repeat_rule || 'none'
})
// 有子任务没设提醒时间时，整组重复不能保存（主任务时间段仍可先保存）。
const formChildrenMissingDue = ref(false)

const formTitle = computed(() => {
  if (form.id) return form.parentId === 0 ? '编辑主任务' : '编辑子任务'
  return formKind.value === 'sub' ? '新增子任务' : '新建主任务'
})

const deleteOpen = ref(false)
const deleting = ref(false)
const deleteTarget = ref<WorkTask | null>(null)
const deleteMessage = computed(() => {
  const target = deleteTarget.value
  if (!target) return ''
  if (target.children?.length) return `删除主任务会一并删除它下面的 ${target.children.length} 个子任务，删除后无法恢复。`
  return `「${target.title}」删除后无法恢复。`
})

const pad = (n: number) => String(n).padStart(2, '0')

function formatDue(value: string | null | undefined, rule = 'none') {
  if (!value) return '任何时候'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '任何时候'
  const now = new Date()
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  // 重复任务的日期按周期缩短：每周只看日，每月看月日，每年看完整年月日。
  // 每天/不重复维持原来的“今天/明天，本年省略年”。
  if (rule === 'weekly') return `${d.getDate()}日 ${time}`
  if (rule === 'monthly') return `${d.getMonth() + 1}月${d.getDate()}日 ${time}`
  if (rule === 'yearly') return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${time}`
  const sameDay = d.toDateString() === now.toDateString()
  const tomorrow = new Date(now)
  tomorrow.setDate(now.getDate() + 1)
  if (sameDay) return `今天 ${time}`
  if (d.toDateString() === tomorrow.toDateString()) return `明天 ${time}`
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日 ${time}`
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${time}`
}

/** 悬停提示用完整日期时间，不受重复周期缩短影响。 */
function formatDueFull(value: string | null | undefined) {
  if (!value) return '任何时候'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '任何时候'
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 工作提醒里“生效的重复周期”：整组重复优先，否则用任务自己的。 */
function effectiveWorkRepeat(task: WorkTask, child?: WorkTask) {
  if (task.repeat_rule && task.repeat_rule !== 'none') return task.repeat_rule
  return child?.repeat_rule || 'none'
}

/** 主任务卡片标题下方那行信息的完整文本；窄屏裁切时用 title 悬停看全。 */
function workMainMetaText(task: WorkTask) {
  let text = '工作安排 · 主任务'
  if (task.children.length) text += ` · ${task.children.length} 个子任务`
  if (task.effective_completed) {
    text += task.waiting_next_cycle && task.next_cycle_at
      ? ` · 等待下次循环 · ${formatDueFull(task.next_cycle_at)}`
      : ' · 已结束'
  }
  return text
}

function toLocalInput(value: string | null | undefined) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function toDateInput(value: string | null | undefined) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function formatDateSpan(value: string | null | undefined, rule = 'none') {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  if (rule === 'weekly') return `${d.getDate()}日`
  if (rule === 'monthly') return `${d.getMonth() + 1}月${d.getDate()}日`
  if (rule === 'yearly') return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
  const now = new Date()
  const base = `${d.getMonth() + 1}月${d.getDate()}日`
  return d.getFullYear() === now.getFullYear() ? base : `${d.getFullYear()}年${base}`
}

function formatDateRange(start: string | null | undefined, end: string | null | undefined, rule = 'none') {
  const a = formatDateSpan(start, rule)
  const b = formatDateSpan(end, rule)
  if (!a || !b) return ''
  return `${a} – ${b}`
}

function clampDueLocalToRange(value: string, startIso: string, endIso: string) {
  if (!value) return value
  const t = new Date(value).getTime()
  const start = new Date(startIso).getTime()
  const end = new Date(endIso).getTime()
  if (Number.isNaN(t)) return value
  if (t < start) return toLocalInput(startIso)
  if (t > end) return toLocalInput(endIso)
  return value
}

function defaultDueLocalInRange(startIso: string, endIso: string) {
  const now = Date.now()
  const start = new Date(startIso).getTime()
  const end = new Date(endIso).getTime()
  const clamped = Math.min(Math.max(now, start), end)
  return toLocalInput(new Date(clamped).toISOString())
}

function repeatLabel(rule: string) {
  return ({ none: '不重复', daily: '每天', weekly: '每周', monthly: '每月', yearly: '每年' } as Record<string, string>)[rule] || '不重复'
}

function notifyIntervalLabel(minutes: number) {
  if (!minutes) return ''
  if (minutes % 1440 === 0) return `每 ${minutes / 1440} 天再提醒`
  if (minutes % 60 === 0) return `每 ${minutes / 60} 小时再提醒`
  return `每 ${minutes} 分钟再提醒`
}

function isOverdue(task: WorkTask) {
  return !!task.due_at && !task.effective_completed && new Date(task.due_at).getTime() < Date.now()
}

function findTask(id: number): WorkTask | null {
  for (const main of tasks.value) {
    if (main.id === id) return main
    for (const child of main.children) if (child.id === id) return child
  }
  return null
}

function timeValue(value: string | null | undefined): number | null {
  if (!value) return null
  const value_ms = new Date(value).getTime()
  return Number.isNaN(value_ms) ? null : value_ms
}

/** 活动卡片：最近一个未完成子任务的提醒时间（无子任务就看自己）。 */
function nearestActiveDue(task: WorkTask): number | null {
  let best: number | null = null
  const consider = (value: string | null | undefined) => {
    const value_ms = timeValue(value)
    if (value_ms !== null && (best === null || value_ms < best)) best = value_ms
  }
  if (task.children.length) {
    for (const child of task.children) {
      if (child.effective_completed) continue
      consider(child.due_at)
    }
  } else if (!task.effective_completed) {
    consider(task.due_at)
  }
  return best
}

/** 已结束且没有下一次循环的卡片：用最后（最晚）的到期时间做兜底排序。 */
function latestDueOfTask(task: WorkTask): number | null {
  let latest: number | null = null
  const consider = (value: string | null | undefined) => {
    const value_ms = timeValue(value)
    if (value_ms !== null && (latest === null || value_ms > latest)) latest = value_ms
  }
  if (task.children.length) {
    for (const child of task.children) consider(child.due_at)
  } else {
    consider(task.due_at)
  }
  return latest
}

/**
 * 卡片排序：未结束的在前，按提醒时间从近到远；全部结束的排到底部，等待下一次循环的按
 * 下一次循环时间从近到远，永久结束的排在最后（按最后到期时间从近到远）。
 */
const sortedTasks = computed(() => {
  return tasks.value.slice().sort((a, b) => {
    const aEnded = a.effective_completed
    const bEnded = b.effective_completed
    if (aEnded !== bEnded) return aEnded ? 1 : -1
    if (aEnded) {
      const aNext = timeValue(a.next_cycle_at)
      const bNext = timeValue(b.next_cycle_at)
      const av = aNext === null ? Number.POSITIVE_INFINITY : aNext
      const bv = bNext === null ? Number.POSITIVE_INFINITY : bNext
      if (av !== bv) return av - bv
      const aDue = latestDueOfTask(a)
      const bDue = latestDueOfTask(b)
      const adv = aDue === null ? Number.NEGATIVE_INFINITY : aDue
      const bdv = bDue === null ? Number.NEGATIVE_INFINITY : bDue
      if (adv !== bdv) return bdv - adv
    } else {
      const aDue = nearestActiveDue(a)
      const bDue = nearestActiveDue(b)
      const av = aDue === null ? Number.POSITIVE_INFINITY : aDue
      const bv = bDue === null ? Number.POSITIVE_INFINITY : bDue
      if (av !== bv) return av - bv
    }
    if (a.position !== b.position) return a.position - b.position
    return a.id - b.id
  })
})

function isExpanded(id: number) {
  return expandedTaskIds.value.has(id)
}

function toggleExpanded(id: number) {
  const next = new Set(expandedTaskIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedTaskIds.value = next
}


const WORK_MENU_ICONS = {
  edit: '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  progress: '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><path d="M5 19v-7m7 7V5m7 14v-4" stroke-width="1.9" stroke-linecap="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><path d="m5 12.5 4.5 4.5L19 7" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  copy: '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><rect x="9" y="9" width="10" height="11" rx="2" stroke-width="1.7"/><path d="M5 15V5a2 2 0 0 1 2-2h8" stroke-width="1.7" stroke-linecap="round"/></svg>',
  paste: '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><rect x="6" y="5" width="12" height="15" rx="2" stroke-width="1.7"/><path d="M9 5a3 3 0 0 1 6 0M9 12h6M9 16h4" stroke-width="1.7" stroke-linecap="round"/></svg>',
  toggle: '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><path d="m9 6 6 6-6 6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  add: '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14" stroke-width="2" stroke-linecap="round"/></svg>',
  delete: '<svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
}

function openWorkMenu(task: WorkTask, kind: 'main' | 'sub', event: MouseEvent) {
  workMenu.x = event.clientX || 0
  workMenu.y = event.clientY || 0
  workMenu.task = task
  workMenu.kind = kind
  workMenu.open = true
}

const workMenuItems = computed<ContextMenuItem[]>(() => {
  const target = workMenu.task
  const kind = workMenu.kind
  if (!target || !kind) return []
  const isMain = kind === 'main'
  const hasChildren = isMain && target.children.length > 0
  const waiting = target.waiting_next_cycle
  const clip = workClipboard.value
  const pasteDisabled = !clip || (clip.kind === 'main' && !isMain)
  const pasteTitle = !clip
    ? '先复制一个任务'
    : (clip.kind === 'main' && !isMain)
      ? '主任务只能粘贴到主任务卡片上'
      : `粘贴「${clip.title}」`
  const items: ContextMenuItem[] = [
    { key: 'edit', label: '编辑', icon: WORK_MENU_ICONS.edit },
    {
      key: 'progress', label: '进度', icon: WORK_MENU_ICONS.progress,
      disabled: hasChildren || waiting,
      title: hasChildren ? '主任务进度由子任务自动计算' : waiting ? '本轮已完成，等待下次循环' : '设置完成进度',
    },
  ]
  if (!hasChildren) {
    items.push({
      key: 'complete',
      label: target.effective_completed ? '取消完成' : '标记完成',
      icon: WORK_MENU_ICONS.check,
      disabled: waiting,
      title: waiting ? '本轮已完成，等待下次循环' : (target.effective_completed ? '恢复为未完成' : '标记为已完成'),
    })
  }
  items.push(
    { key: 'copy', label: '复制', icon: WORK_MENU_ICONS.copy, title: hasChildren ? '复制主任务及子任务' : '复制任务' },
    { key: 'paste', label: '粘贴', icon: WORK_MENU_ICONS.paste, disabled: pasteDisabled, title: pasteTitle },
  )
  if (hasChildren) {
    items.push({
      key: 'toggle', label: isExpanded(target.id) ? '收起子任务' : '展开子任务',
      icon: WORK_MENU_ICONS.toggle,
    })
  }
  if (isMain) {
    items.push({ key: 'add-sub', label: '新增子任务', icon: WORK_MENU_ICONS.add })
  }
  items.push({ key: 'delete', label: '删除', icon: WORK_MENU_ICONS.delete, danger: true })
  return items
})

function onWorkMenuSelect(key: string) {
  const task = workMenu.task
  const kind = workMenu.kind
  if (!task || !kind) return
  if (key === 'edit') openEdit(task)
  else if (key === 'progress') openProgressEditor(task)
  else if (key === 'complete') void toggleDone(task)
  else if (key === 'copy') copyWorkTask(task, kind)
  else if (key === 'paste') void pasteWorkTask(task, kind)
  else if (key === 'toggle') toggleExpanded(task.id)
  else if (key === 'add-sub') openCreateSub(task)
  else if (key === 'delete') askDelete(task)
}

function copiedTitle(title: string) {
  const suffix = '（副本）'
  const chars = Array.from(title || '')
  const max = 200 - Array.from(suffix).length
  return (chars.length > max ? chars.slice(0, max).join('') : (title || '')) + suffix
}

function clampIsoToRange(value: string | null, start: string | null, end: string | null) {
  if (!value || !start || !end) return value
  const t = new Date(value).getTime()
  const s = new Date(start).getTime()
  const e = new Date(end).getTime()
  if (Number.isNaN(t) || Number.isNaN(s) || Number.isNaN(e)) return value
  if (t < s) return new Date(s).toISOString()
  if (t > e) return new Date(e).toISOString()
  return value
}

function copyWorkTask(task: WorkTask, kind: 'main' | 'sub') {
  const snapshot: WorkClipboard = {
    kind,
    title: task.title,
    notes: task.notes || '',
    due_at: task.due_at,
    start_at: task.start_at,
    end_at: task.end_at,
    repeat_rule: task.repeat_rule || 'none',
    repeat_notify_minutes: task.repeat_notify_minutes || 0,
    children: kind === 'main'
      ? task.children.map((child) => ({
          title: child.title,
          notes: child.notes || '',
          due_at: child.due_at,
          repeat_rule: child.repeat_rule || 'none',
          repeat_notify_minutes: child.repeat_notify_minutes || 0,
        }))
      : [],
  }
  workClipboard.value = snapshot
  try { localStorage.setItem(WORK_CLIPBOARD_KEY, JSON.stringify(snapshot)) } catch { /* 忽略本地存储失败 */ }
  notice.value = kind === 'main'
    ? (task.children.length ? '已复制主任务及子任务' : '已复制主任务')
    : '已复制子任务'
  setTimeout(() => { notice.value = '' }, 2600)
}

async function pasteWorkTask(target: WorkTask, kind: 'main' | 'sub') {
  const clip = workClipboard.value
  if (!clip) return
  if (clip.kind === 'main' && kind === 'sub') return
  errorMsg.value = ''
  try {
    if (clip.kind === 'main') {
      const newTitle = copiedTitle(clip.title)
      // 整组重复的主任务在「主任务还没有子任务」时不能先写重复周期（周期要有
      // 时间依据，主任务自己的提醒时间又会被子任务清掉）。先建主任务和子任务，
      // 全部挂好后再把整组重复周期补回主任务。
      const groupRepeat = clip.children.length > 0 && clip.repeat_rule !== 'none'
      const res = await createWorkTask({
        title: newTitle,
        notes: clip.notes,
        due_at: clip.due_at,
        start_at: clip.start_at,
        end_at: clip.end_at,
        repeat_rule: groupRepeat ? 'none' : clip.repeat_rule,
        repeat_notify_minutes: clip.repeat_notify_minutes,
        parent_id: 0,
        progress: 0,
      })
      const created = (res.data?.data || null) as WorkTask | null
      if (!created?.id) throw new Error('粘贴失败')
      try {
        for (const child of clip.children) {
          await createWorkTask({
            title: child.title,
            notes: child.notes,
            due_at: clampIsoToRange(child.due_at, clip.start_at, clip.end_at),
            repeat_rule: child.repeat_rule,
            repeat_notify_minutes: child.repeat_notify_minutes,
            parent_id: created.id,
            progress: 0,
          })
        }
        if (groupRepeat) {
          await updateWorkTask(created.id, {
            title: newTitle,
            notes: clip.notes,
            start_at: clip.start_at,
            end_at: clip.end_at,
            repeat_rule: clip.repeat_rule,
          })
        }
      } catch (childErr) {
        await deleteWorkTask(created.id).catch(() => {})
        throw childErr
      }
      if (clip.children.length) {
        const next = new Set(expandedTaskIds.value)
        next.add(created.id)
        expandedTaskIds.value = next
      }
      notice.value = '已粘贴主任务'
    } else {
      let parentId = 0
      let parentStart: string | null = null
      let parentEnd: string | null = null
      if (kind === 'main') {
        parentId = target.id
        parentStart = target.start_at
        parentEnd = target.end_at
      } else {
        parentId = target.parent_id
        const parent = findTask(target.parent_id)
        parentStart = parent?.start_at || null
        parentEnd = parent?.end_at || null
      }
      await createWorkTask({
        title: copiedTitle(clip.title),
        notes: clip.notes,
        due_at: clampIsoToRange(clip.due_at, parentStart, parentEnd),
        start_at: null,
        end_at: null,
        repeat_rule: clip.repeat_rule,
        repeat_notify_minutes: clip.repeat_notify_minutes,
        parent_id: parentId,
        progress: 0,
      })
      const next = new Set(expandedTaskIds.value)
      next.add(parentId)
      expandedTaskIds.value = next
      notice.value = '已粘贴子任务'
    }
    await loadTasks(true)
    setTimeout(() => { notice.value = '' }, 2600)
  } catch (err: any) {
    await loadTasks(true)
    errorMsg.value = err?.response?.data?.message || err?.message || '粘贴失败'
  }
}

function openProgressEditor(task: WorkTask) {
  openEdit(task)
  nextTick(() => {
    window.setTimeout(() => {
      const el = progressRangeRef.value
      if (!el) return
      el.focus({ preventScroll: true })
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 80)
  })
}

async function loadTasks(silent = false) {
  if (!silent) loading.value = true
  errorMsg.value = ''
  try {
    const res = await getWorkTasks()
    const payload = (res.data?.data || {}) as { tasks?: WorkTask[]; stats?: WorkStats }
    tasks.value = Array.isArray(payload.tasks) ? payload.tasks : []
    stats.value = payload.stats || { main_tasks: 0, subtasks: 0, open: 0, completed: 0, overdue: 0 }
    // 只保留仍然存在且还有子任务的主任务展开状态（删掉/没有子任务的不再占着）。
    if (expandedTaskIds.value.size) {
      const keep = new Set(tasks.value.filter((task) => task.children.length > 0).map((task) => task.id))
      const next = new Set<number>()
      for (const id of expandedTaskIds.value) if (keep.has(id)) next.add(id)
      expandedTaskIds.value = next
    }
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || '读取工作提醒失败'
  } finally {
    loading.value = false
  }
}

function resetForm() {
  formError.value = ''
  form.id = 0
  form.parentId = 0
  form.title = ''
  form.notes = ''
  form.dueLocal = ''
  form.repeat_rule = 'none'
  form.repeat_notify_minutes = 0
  form.rangeStart = ''
  form.rangeEnd = ''
  form.progress = 0
  form.originalProgress = 0
  form.version = 0
  formHasChildren.value = false
  formWaiting.value = false
  formNextCycleAt.value = ''
  formParentRangeStart.value = ''
  formParentRangeEnd.value = ''
  formParentRepeat.value = 'none'
  formChildrenMissingDue.value = false
}

function openCreateMain() {
  resetForm()
  formKind.value = 'main'
  formOpen.value = true
}

function openCreateSub(parent: WorkTask) {
  resetForm()
  formKind.value = 'sub'
  form.parentId = parent.id
  // 父任务还没有子任务时，它的 repeat_rule 是单主任务自己的周期（加了第一个
  // 子任务后主任务自己的时间/周期会被清掉），不能当成整组重复；只有父任务
  // 已经有子任务时，父任务的 repeat_rule 才是整组重复周期。
  formParentRepeat.value = parent.children.length > 0 ? (parent.repeat_rule || 'none') : 'none'
  if (parent.start_at && parent.end_at) {
    formParentRangeStart.value = parent.start_at
    formParentRangeEnd.value = parent.end_at
    // 「子任务同步显示当前时间」：新增时默认填当前时间，并收进主任务时间段内。
    form.dueLocal = defaultDueLocalInRange(parent.start_at, parent.end_at)
  }
  formOpen.value = true
}

function openEdit(task: WorkTask) {
  resetForm()
  formKind.value = 'edit'
  form.id = task.id
  form.parentId = task.parent_id
  form.title = task.title
  form.notes = task.notes || ''
  form.dueLocal = toLocalInput(task.due_at)
  form.repeat_rule = task.repeat_rule || 'none'
  form.repeat_notify_minutes = task.repeat_notify_minutes || 0
  form.progress = task.effective_progress
  form.originalProgress = task.effective_progress
  form.version = task.version
  formHasChildren.value = task.parent_id === 0 && task.children.length > 0
  formChildrenMissingDue.value = formHasChildren.value && task.children.some((child) => !child.due_at)
  formWaiting.value = task.waiting_next_cycle
  formNextCycleAt.value = task.next_cycle_at || ''
  if (task.parent_id === 0) {
    form.rangeStart = toDateInput(task.start_at)
    form.rangeEnd = toDateInput(task.end_at)
  } else {
    const parent = findTask(task.parent_id)
    formParentRepeat.value = parent?.repeat_rule || 'none'
    if (parent?.start_at && parent.end_at) {
      formParentRangeStart.value = parent.start_at
      formParentRangeEnd.value = parent.end_at
      // 既有子任务若因主任务时间段变更而落在范围外，打开编辑时先收进最近边界。
      form.dueLocal = form.dueLocal
        ? clampDueLocalToRange(form.dueLocal, parent.start_at, parent.end_at)
        : defaultDueLocalInRange(parent.start_at, parent.end_at)
    }
  }
  formOpen.value = true
}

type SubtaskDrag = {
  parentId: number
  childId: number
  pointerId: number
  startY: number
  card: HTMLElement
  container: HTMLElement
  originalIndex: number
  targetIndex: number
  moved: boolean
  centerOffset: number
}
let subtaskDrag: SubtaskDrag | null = null

/**
 * 子任务拖动排序（用指针事件，桌面鼠标与手机触摸都可用）：
 * 拖的是左侧的六点把手，拖动时整张卡片做 translateY 位移，不移动 DOM；
 * 松手时按「拖到的位置」重排数组并保存。这样卡片高度不一样也不会算错位置。
 */
function startSubtaskDrag(event: PointerEvent, parent: WorkTask, child: WorkTask) {
  if (reordering.value || subtaskDrag) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const handle = event.currentTarget as HTMLElement | null
  const card = handle?.closest('[data-work-task="subtask"]') as HTMLElement | null
  const container = handle?.closest('[data-work-children]') as HTMLElement | null
  if (!handle || !card || !container) return
  const cards = Array.from(container.querySelectorAll<HTMLElement>(':scope > [data-work-task="subtask"]'))
  const originalIndex = cards.indexOf(card)
  if (originalIndex < 0) return
  event.preventDefault()
  const rect = card.getBoundingClientRect()
  subtaskDrag = {
    parentId: parent.id,
    childId: child.id,
    pointerId: event.pointerId,
    startY: event.clientY,
    card,
    container,
    originalIndex,
    targetIndex: originalIndex,
    moved: false,
    centerOffset: rect.top + rect.height / 2 - event.clientY,
  }
  draggingChildId.value = child.id
  draggingParentId.value = parent.id
  card.classList.add('work-subtask-dragging')
  window.addEventListener('pointermove', onSubtaskDragMove, { passive: false })
  window.addEventListener('pointerup', endSubtaskDrag)
  window.addEventListener('pointercancel', cancelSubtaskDrag)
}

function onSubtaskDragMove(event: PointerEvent) {
  if (!subtaskDrag || event.pointerId !== subtaskDrag.pointerId) return
  event.preventDefault()
  const delta = event.clientY - subtaskDrag.startY
  if (!subtaskDrag.moved && Math.abs(delta) < 4) return
  subtaskDrag.moved = true
  subtaskDrag.card.style.transform = `translate3d(0, ${delta}px, 0)`
  const cards = Array.from(subtaskDrag.container.querySelectorAll<HTMLElement>(':scope > [data-work-task="subtask"]'))
  const dragCenter = event.clientY + subtaskDrag.centerOffset
  let target = 0
  for (const card of cards) {
    if (card === subtaskDrag.card) continue
    const rect = card.getBoundingClientRect()
    if (dragCenter > rect.top + rect.height / 2) target += 1
    else break
  }
  subtaskDrag.targetIndex = target
}

function cleanupSubtaskDrag() {
  if (!subtaskDrag) return
  window.removeEventListener('pointermove', onSubtaskDragMove)
  window.removeEventListener('pointerup', endSubtaskDrag)
  window.removeEventListener('pointercancel', cancelSubtaskDrag)
  subtaskDrag.card.style.transform = ''
  subtaskDrag.card.classList.remove('work-subtask-dragging')
  subtaskDrag = null
  draggingChildId.value = 0
  draggingParentId.value = 0
}

function cancelSubtaskDrag(event: PointerEvent) {
  if (!subtaskDrag || event.pointerId !== subtaskDrag.pointerId) return
  cleanupSubtaskDrag()
}

function endSubtaskDrag(event: PointerEvent) {
  if (!subtaskDrag || event.pointerId !== subtaskDrag.pointerId) return
  const { parentId, childId, originalIndex, targetIndex, moved } = subtaskDrag
  cleanupSubtaskDrag()
  if (!moved || targetIndex === originalIndex) return
  const main = tasks.value.find((task) => task.id === parentId)
  if (!main) return
  const from = main.children.findIndex((child) => child.id === childId)
  if (from < 0) return
  const [item] = main.children.splice(from, 1)
  main.children.splice(targetIndex, 0, item)
  void persistSubtaskOrder(main)
}

async function persistSubtaskOrder(main: WorkTask) {
  if (reordering.value) return
  reordering.value = true
  errorMsg.value = ''
  try {
    const res = await reorderWorkTasks(main.id, main.children.map((child) => child.id))
    if (res.data?.code !== 0) throw new Error(res.data?.message || '保存顺序失败')
    notice.value = '子任务顺序已保存'
    setTimeout(() => { notice.value = '' }, 2600)
    await loadTasks(true)
  } catch (err: any) {
    const message = err?.response?.data?.message || err?.message || '保存顺序失败'
    await loadTasks(true)
    errorMsg.value = message
  } finally {
    reordering.value = false
  }
}

async function saveWorkIcon(icon: string) {
  if (!icon) return
  errorMsg.value = ''
  try {
    const res = await updateConfig('work_reminder_icon', icon)
    if (res.data?.code !== 0) {
      errorMsg.value = res.data?.message || '更换图标失败'
      iconPickerOpen.value = true
      return
    }
    authStore.setWorkReminderIcon(icon)
    iconPickerOpen.value = false
    notice.value = '图标已更换'
    setTimeout(() => { notice.value = '' }, 2600)
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || '更换图标失败'
    iconPickerOpen.value = true
  }
}

async function saveForm() {
  if (saving.value) return
  const title = form.title.trim()
  if (!title) {
    formError.value = '请输入任务标题'
    return
  }
  saving.value = true
  formError.value = ''
  try {
    const isMain = form.parentId === 0
    const isGroup = isMain && formHasChildren.value
    const hasDue = !!form.dueLocal && !formHasChildren.value
    if (isGroup && form.repeat_rule !== 'none' && formChildrenMissingDue.value) {
      formError.value = '请先给所有子任务设置提醒时间，再开启整组重复'
      return
    }
    // 主任务时间段：开始/结束日期要么都填，要么都空；按本地 00:00 / 23:59:59 发。
    if (isMain && (!!form.rangeStart !== !!form.rangeEnd)) {
      formError.value = '请同时填写主任务时间段的开始和结束日期'
      return
    }
    let startAt: string | null = null
    let endAt: string | null = null
    if (isMain && form.rangeStart && form.rangeEnd) {
      const start = new Date(`${form.rangeStart}T00:00:00`)
      const end = new Date(`${form.rangeEnd}T23:59:59`)
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
        formError.value = '主任务时间段的结束日期不能早于开始日期'
        return
      }
      startAt = start.toISOString()
      endAt = end.toISOString()
    }
    if (!isMain && hasDue && formParentRangeStart.value && formParentRangeEnd.value) {
      const due = new Date(form.dueLocal).getTime()
      const rangeStart = new Date(formParentRangeStart.value).getTime()
      const rangeEnd = new Date(formParentRangeEnd.value).getTime()
      if (due < rangeStart || due > rangeEnd) {
        formError.value = '子任务提醒时间必须在主任务时间段内'
        return
      }
    }
    const payload = {
      title,
      notes: form.notes,
      due_at: hasDue ? new Date(form.dueLocal).toISOString() : null,
      start_at: isMain ? startAt : null,
      end_at: isMain ? endAt : null,
      repeat_rule: isGroup ? (form.repeat_rule || 'none') : (hasDue ? form.repeat_rule : 'none'),
      repeat_notify_minutes: isGroup ? 0 : (hasDue ? form.repeat_notify_minutes : 0),
      version: form.version,
    }
    if (form.id) {
      await updateWorkTask(form.id, payload)
      if (!formHasChildren.value && !formWaiting.value && form.progress !== form.originalProgress) {
        await setWorkTaskProgress(form.id, form.progress)
      }
    } else {
      await createWorkTask({ ...payload, parent_id: form.parentId, progress: form.progress })
      // 给主任务新增子任务后展开它，方便马上看到/继续加；页面刷新后仍按默认折叠。
      if (form.parentId > 0) {
        const next = new Set(expandedTaskIds.value)
        next.add(form.parentId)
        expandedTaskIds.value = next
      }
    }
    formOpen.value = false
    await loadTasks(true)
    notice.value = form.id ? '已保存' : '已创建'
    setTimeout(() => { notice.value = '' }, 2600)
  } catch (err: any) {
    formError.value = err?.response?.data?.message || '保存失败'
  } finally {
    saving.value = false
  }
}

async function toggleDone(task: WorkTask) {
  const completing = !task.effective_completed
  try {
    await setWorkTaskProgress(task.id, completing ? 100 : 0)
    await loadTasks(true)
    const next = findTask(task.id)
    const parent = task.parent_id > 0 ? findTask(task.parent_id) : null
    if (completing && parent && parent.repeat_rule !== 'none') {
      notice.value = parent.waiting_next_cycle && parent.next_cycle_at
        ? `已完成本次，整组等待下次循环：${formatDue(parent.next_cycle_at, parent.repeat_rule)}`
        : '已标记完成'
    } else if (completing && task.repeat_rule && task.repeat_rule !== 'none') {
      notice.value = next ? `已完成本次，下一次提醒：${formatDue(next.due_at, task.repeat_rule)}` : '已完成本次'
    } else {
      notice.value = completing ? '已标记完成' : '已恢复为未完成'
    }
    setTimeout(() => { notice.value = '' }, 3200)
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || '更新进度失败'
  }
}

function askDelete(task: WorkTask) {
  deleteTarget.value = task
  deleteOpen.value = true
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  errorMsg.value = ''
  try {
    await deleteWorkTask(target.id)
    deleteOpen.value = false
    deleteTarget.value = null
    await loadTasks(true)
    notice.value = '已删除'
    setTimeout(() => { notice.value = '' }, 2600)
  } catch (err: any) {
    errorMsg.value = err?.response?.data?.message || '删除失败'
    deleteOpen.value = false
  } finally {
    deleting.value = false
  }
}

// 清除提醒时间时，重复周期/重复提醒间隔一起清掉（没有提醒时间的周期没有意义）。
watch(() => form.dueLocal, (value) => {
  if (!value && !formHasChildren.value && !(form.parentId > 0 && formParentRepeat.value !== 'none')) {
    form.repeat_rule = 'none'
    form.repeat_notify_minutes = 0
  }
})

let cycleCheckTimer: number | undefined
let cycleCheckBusy = false
let dataRefreshTimer: number | undefined

// 另一端/到点通知触发的数据变化：工作提醒也重新拉一次（200ms 合并突发事件）。
function onReminderDataChanged() {
  if (dataRefreshTimer) window.clearTimeout(dataRefreshTimer)
  dataRefreshTimer = window.setTimeout(() => {
    dataRefreshTimer = undefined
    void loadTasks(true)
  }, 200)
}

/**
 * 页面一直开着时也要在「下一次循环时间」到点后恢复卡片颜色：
 * 每 30 秒看一次有没有 next_cycle_at 已经到点，有就重新拉一次；平时不发请求。
 */
async function checkCycleRestore() {
  if (cycleCheckBusy) return
  const now = Date.now()
  const due = tasks.value.some((task) => {
    const at = timeValue(task.next_cycle_at)
    return at !== null && at <= now
  })
  if (!due) return
  cycleCheckBusy = true
  try {
    await loadTasks(true)
  } finally {
    cycleCheckBusy = false
  }
}

onMounted(() => {
  void loadTasks()
  cycleCheckTimer = window.setInterval(() => { void checkCycleRestore() }, 30000)
  window.addEventListener('reminder-data-changed', onReminderDataChanged)
})
onBeforeUnmount(() => {
  cleanupSubtaskDrag()
  if (cycleCheckTimer) window.clearInterval(cycleCheckTimer)
  if (dataRefreshTimer) window.clearTimeout(dataRefreshTimer)
  window.removeEventListener('reminder-data-changed', onReminderDataChanged)
})
</script>

<style scoped>
.work-stat {
  @apply inline-flex items-center gap-1 rounded-full border border-border/60 bg-surface/70 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground;
}
.work-stat b {
  @apply text-foreground;
}
.work-chip {
  @apply inline-flex max-w-full items-center gap-1 truncate rounded-full border border-border/60 bg-surface px-2.5 py-1 text-[11px] font-bold text-foreground transition;
}
.work-chip:hover {
  @apply border-amber-400/60;
}
.work-chip-overdue {
  @apply border-rose-400/50 bg-rose-500/10 text-rose-600 dark:text-rose-300;
}
.work-chip-done {
  @apply border-emerald-400/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300;
}
.work-pct {
  @apply inline-flex min-w-[2.9rem] shrink-0 items-center justify-center rounded-full bg-amber-500/10 px-2 py-1 text-[11px] font-extrabold text-amber-700 dark:text-amber-300;
}
.work-action {
  @apply rounded-lg px-2 py-1 text-[11px] font-bold text-muted-foreground transition hover:bg-muted hover:text-foreground;
}
.work-drag-handle {
  @apply mt-0.5 flex h-5 w-4 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground/55 transition hover:bg-muted hover:text-foreground active:cursor-grabbing;
  touch-action: none;
}
.work-collapse-toggle {
  @apply mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground;
}
.work-main-ended {
  background-color: rgb(var(--color-muted) / 0.5) !important;
  border-color: rgb(var(--color-border) / 0.7) !important;
  /* 全部颜色灰化：连子任务的完成勾选、按钮、徽标一起变灰（仍可编辑）。 */
  filter: grayscale(1);
}
.work-children-ended {
  border-left-color: rgb(var(--color-muted-foreground) / 0.25) !important;
}
.work-subtask-ended {
  background-color: rgb(var(--color-muted) / 0.3) !important;
  border-color: rgb(var(--color-border) / 0.55) !important;
}
.work-pct-ended {
  background-color: rgb(var(--color-muted) / 0.75) !important;
  color: rgb(var(--color-muted-foreground)) !important;
}
.work-bar-ended {
  background-color: rgb(var(--color-muted-foreground) / 0.35) !important;
}
.work-chip-ended {
  border-color: rgb(var(--color-border) / 0.5) !important;
  background-color: rgb(var(--color-muted) / 0.5) !important;
  color: rgb(var(--color-muted-foreground)) !important;
}
.work-subtask-dragging {
  @apply relative z-10 cursor-grabbing shadow-lg ring-2 ring-amber-400/40;
  will-change: transform;
  user-select: none;
}
.work-check-waiting {
  @apply cursor-default border-muted-foreground/40 bg-muted-foreground/40 text-white opacity-100;
}
.work-check {
  @apply mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-transparent transition;
}
.work-check:hover {
  @apply border-amber-400/70;
}
.work-check-done {
  @apply border-amber-500 bg-amber-500 text-white;
}
.work-field-label {
  @apply text-[11px] font-bold text-muted-foreground;
}
.work-quick-pct {
  @apply rounded-full border border-border/60 px-2 py-0.5 text-[10px] font-bold text-muted-foreground;
}
.work-quick-pct-active {
  @apply border-amber-400/60 bg-amber-500/10 text-amber-700 dark:text-amber-300;
}
.work-quick-pct-disabled {
  @apply cursor-not-allowed opacity-50;
}
:deep(.repeat-notify .preset),
:deep(.repeat-notify .custom-number),
:deep(.repeat-notify .custom-unit) {
  @apply rounded-xl border border-border bg-surface px-2 py-1.5 text-xs;
}
</style>

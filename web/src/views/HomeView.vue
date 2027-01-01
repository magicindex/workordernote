<template>
  <div class="mx-auto max-w-6xl">
    <!-- 信用卡账单是固定栏目：这一页**只有卡片**——没有快速新建、没有提醒列表、
         没有完成记录筛选；要加东西就点「新建卡片」。 -->
    <template v-if="isCardBucketPage">
      <!-- 页面标题那一行右侧就是时间卡片：宽屏并排（有最大宽度），窄屏自动折到标题下方 -->
      <section class="mb-3 flex flex-col gap-2.5 sm:mb-5">
        <div class="min-w-0">
          <div class="page-on-bg-muted mb-2 hidden items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-muted-foreground sm:flex">
            <span class="h-2 w-2 rounded-full" :style="{ background: accentColor }"></span>
            信用卡账单
          </div>
          <h1 class="page-on-bg font-display text-2xl font-extrabold tracking-tight sm:text-3xl lg:text-4xl">信用卡账单</h1>
          <p class="page-on-bg-muted mt-2 hidden text-sm text-muted-foreground sm:block">卡片、账单日与本周待还都在这一页；一个栏目装下所有卡。</p>
          <p class="page-on-bg-muted truncate text-xs text-muted-foreground sm:hidden">卡片与本周待还都在这一页</p>
        </div>
        <!-- 到期卡片**单独一行**、放在标题下方（用户 2026-10-10 要求）：占满整行宽度，
             不再挤在标题右侧，也不再因为窄屏折行而跑到标题中间。 -->
        <div class="min-w-0 w-full" data-billing-row>
          <BillingStrip :refresh-key="weekRefreshKey" />
        </div>
      </section>
      <CreditCardPanel v-if="selectedList" :list="selectedList" @changed="onCardsChanged" @refresh-strip="weekRefreshKey += 1" />
    </template>

    <!-- 「人生要有仪式感」栏目页：条目用倒计时卡片展示（生日/纪念日/节日/考试…） -->
    <template v-else-if="isCeremonyBucketPage">
      <section class="mb-3 flex flex-col gap-2 sm:mb-5 sm:flex-row sm:items-end sm:justify-between">
        <div class="min-w-0">
          <div class="page-on-bg-muted mb-2 hidden items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-muted-foreground sm:flex">
            <ListIcon name="ceremony" :size="14" />
            <span>固定栏目</span>
          </div>
          <h1 class="page-on-bg flex items-center gap-2 text-xl font-extrabold tracking-tight sm:text-[26px]" data-ceremony-page-title>
            <ListIcon name="ceremony" :size="24" />
            {{ pageTitle }}
          </h1>
          <p class="page-on-bg-muted mt-1 text-sm text-muted-foreground">生日、纪念日、节日、考试 —— 还有多少天，一眼就看到。</p>
        </div>
      </section>
      <CeremonyPanel v-if="selectedList" :list="selectedList" @changed="onCardsChanged" @toast="(m, t) => showToast(m, t)" />
    </template>

    <template v-else>
      <section class="mb-3 flex flex-col gap-2.5 sm:mb-6 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div class="min-w-0">
          <div class="page-on-bg-muted mb-2 hidden items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-muted-foreground sm:flex">
            <ListIcon
              v-if="selectedList"
              :name="selectedList.icon"
              :size="14"
              :style="{ color: accentColor }"
            />
            <span v-else class="h-2 w-2 rounded-full" :style="{ background: accentColor }"></span>
            {{ eyebrow }}
          </div>
          <div class="flex flex-wrap items-baseline gap-x-2">
            <h1 class="page-on-bg font-display text-2xl font-extrabold tracking-tight sm:text-3xl lg:text-4xl">{{ pageTitle }}</h1>
            <p class="page-on-bg-muted truncate text-xs text-muted-foreground sm:hidden">{{ subtitle }}</p>
          </div>
          <p class="page-on-bg-muted mt-2 hidden text-sm text-muted-foreground sm:block">{{ subtitle }}</p>
        </div>
        <!-- 搜索框左边就是收窄的「新建」按钮（用户 2026-10-10 要求：折叠后的新建按钮
             调整宽度、放到搜索框左边）。点它展开整块新建卡片。 -->
        <div class="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:justify-end">
          <button
            v-if="canQuickAdd && !quickOpen"
            type="button"
            class="quick-new-button"
            data-quick-add
            data-quick-new
            title="新建提醒（快捷键 N）"
            @click="expandQuickAdd"
          >
            <svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14" stroke-width="2.2" stroke-linecap="round"/></svg>
            新建提醒
          </button>
          <label class="search-box">
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor"><circle cx="11" cy="11" r="7" stroke-width="1.8"/><path d="m16.5 16.5 4 4" stroke-width="1.8" stroke-linecap="round"/></svg>
            <input v-model="search" placeholder="搜索提醒…" @input="debouncedLoad" />
            <kbd class="hidden rounded-md border border-border bg-muted px-1.5 py-0.5 text-[10px] sm:inline">⌘ K</kbd>
          </label>
        </div>
      </section>

      <!-- 新建卡片：桌面端「待办 / 计划」默认展开（用户 2026-11-11：「默认展开，不要折叠」），
           手机端与其它页面仍是上面那个「新建提醒」按钮，点开才展开；收起后也是它。
           全部页不给新建入口（见 canQuickAdd）。卡片左上角那个圆形「＋」是**收起**按钮。 -->
      <section v-if="canQuickAdd && quickOpen" data-quick-add>
        <!-- 流光边框挂在**新建任务卡片**上（用户 2026-10-10 要求：原来错挂在「更多」面板里，
             反了）。外面这层 shell 负责 .flow-frame/.flow-glow：卡片自己有 overflow-hidden
             （用来裁左边那条品牌色竖条），把发光放在它身上会被裁掉，所以套一层不裁剪的壳。 -->
        <div class="quick-shell flow-frame flow-glow">
          <div class="quick-card card-bg" :class="{ 'quick-card-expanded': quickExpanded }">
        <div class="flex items-start gap-2 sm:gap-3">
          <button
            type="button"
            class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-brand-500/25 text-brand-500 transition hover:border-brand-500 hover:bg-brand-500/10 sm:h-8 sm:w-8"
            aria-label="收起新建窗口"
            data-quick-collapse
            title="收起新建窗口（回到「新建」按钮）"
            @click="collapseQuickAdd"
          >
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14" stroke-width="2" stroke-linecap="round"/></svg>
          </button>
          <div class="min-w-0 flex-1">
            <input
              ref="quickInput"
              v-model="quick.title"
              class="w-full bg-transparent text-[17px] font-semibold outline-none placeholder:font-medium placeholder:text-muted-foreground/65"
              :placeholder="quick.kind === 'note' ? '记一笔…' : '添加一条提醒…'"
              maxlength="200"
              @keydown.enter.prevent="submitQuick"
            />
            <p v-if="quick.notes && !quickNotesOpen && !quickExpanded" class="mt-1 break-words text-xs leading-4 text-muted-foreground sm:truncate">{{ quick.notes }}</p>
          </div>
          <button v-if="quick.title" class="btn-primary !h-9 !px-4" :disabled="saving" @click="submitQuick">{{ saving ? '保存中' : quick.kind === 'note' ? '记下' : '添加' }}</button>
        </div>

        <div class="mt-2 border-t border-border/60 pt-2 sm:mt-4 sm:pt-4">
          <!-- 计划页的输入窗口与今天页**刻意不同**（用户要求）：
               没有「记事」（计划里只有任务）、没有「今天/明天/本周末」这类相对快捷项，
               改成自定义的**开始 / 结束**（结束留空就是单点时间）+ 重复规则。 -->
          <!-- 计划页这一排：带标题的字段（开始/周期/结束/重复）统一成「标题在上、控件在下」，
               整行改成 items-end 按**底边**对齐 —— 这样带标题的控件与「重要/清单/更多」这些
               纯按钮芯片都落在同一条水平线上（用户报的「周期和控件错位」就是原来
               「开始」的按钮跟在标题同一行、而「周期」的多控件块掉了下去）。 -->
          <div v-if="isPlanned" class="flex flex-wrap items-end gap-1.5 sm:gap-2">
            <label class="field-label relative !flex flex-col items-start gap-1">
              开始
              <button ref="planStartAnchor" type="button" class="quick-chip !h-8" :class="{ active: !!quick.start_at }" @click="planStartOpen = !planStartOpen">
                {{ quick.start_at ? formatFullDue(quick.start_at) : '选择开始时间' }}
              </button>
              <LunarDatePicker v-if="planStartOpen" v-model="planStartPicked" with-time :anchor-el="planStartAnchor" @commit="commitPlanStart" />
            </label>
            <button v-if="quick.start_at" class="quick-chip !h-8" title="清掉开始时间，验证必须选择开始时间" data-plan-clear-start @click="clearPlanStart">清除开始</button>
            <!-- 任务周期（用户要求）：不再让用户手挑结束时间，而是选一个周期 ——
                 N 天 / 1 周 / 1 月 / 年终 / 1 年，或「自定义」自己挑结束时间。
                 结束时间由开始时间 + 周期算出来，落在**最后一天的 23:59**（整天都算在任务里）。 -->
            <label class="field-label !flex flex-col items-start gap-1">
              周期
              <span class="flex items-center gap-1">
                <!-- 数量输入框**所有按数量的档位都保留**（用户 2026-10-10 要求：
                     原来只有「天」能调数量，周/月/年都是写死的 1）——N 天 / N 周 / N 月 / N 年。
                     「年终」是按日历年锚定的，不是数量，所以那一档不显示输入框。 -->
                <input
                  v-if="planPeriod !== 'yearend' && planPeriod !== 'custom'"
                  v-model.number="planDays"
                  type="number"
                  min="1"
                  max="3650"
                  class="quick-chip !h-8 !w-16 !px-2 !text-[11px]"
                  data-plan-days
                  :aria-label="planCountLabel"
                  @change="applyPlanPeriod"
                />
                <select v-model="planPeriod" class="quick-chip !h-8 !px-2 !text-[11px]" data-plan-period @change="applyPlanPeriod">
                  <option value="days">{{ planDays }} 天</option>
                  <option value="week">{{ planDays }} 周</option>
                  <option value="month">{{ planDays }} 月</option>
                  <option value="yearend">年终</option>
                  <option value="year">{{ planDays }} 年</option>
                  <option value="custom">自定义</option>
                </select>
              </span>
            </label>
            <label v-if="planPeriod === 'custom'" class="field-label relative !flex flex-col items-start gap-1">
              结束
              <button ref="planEndAnchor" type="button" class="quick-chip !h-8" :class="{ active: !!quick.end_at }" @click="planEndOpen = !planEndOpen">
                {{ quick.end_at ? formatFullDue(quick.end_at) : '选择结束时间' }}
              </button>
              <LunarDatePicker v-if="planEndOpen" v-model="planEndPicked" with-time :anchor-el="planEndAnchor" @commit="commitPlanEnd" />
            </label>
            <button v-if="quick.end_at" class="quick-chip !h-8" title="清掉结束时间，改成单点时间" data-plan-clear-end @click="clearPlanEnd">清除结束</button>
            <label class="field-label !flex flex-col items-start gap-1">
              重复
              <select v-model="quick.repeat_rule" class="quick-chip !h-8 !px-2">
                <option value="none">不重复</option>
                <option value="daily">每天</option>
                <option value="weekly">每周</option>
                <option value="monthly">每月</option>
                <option value="yearly">每年</option>
              </select>
            </label>
            <button class="quick-chip !h-8" :class="{ active: quick.priority === 3 }" @click="quick.priority = quick.priority === 3 ? 0 : 3">
              <span class="text-rose-500">!!!</span> 重要
            </button>
            <label class="ml-0.5 inline-flex items-center gap-1.5" title="这条计划加到哪个清单（默认取偏好设置里的默认清单）">
              <i class="h-2 w-2 shrink-0 rounded-full" :style="{ background: listColor(quickListColor) }"></i>
              <select v-model.number="quick.list_id" class="quick-chip !h-8 max-w-[9rem] !px-2 !text-[11px]" aria-label="选择清单">
                <option v-for="list in navLists" :key="list.id" :value="list.id">{{ list.name }}</option>
              </select>
            </label>
            <button class="quick-chip !h-8" :class="{ active: quickExpanded }" @click="toggleQuickMore">
              <svg viewBox="0 0 24 24" class="hidden h-4 w-4 sm:block" fill="none" stroke="currentColor"><path d="M12 6v.01M12 12v.01M12 18v.01" stroke-width="3" stroke-linecap="round"/></svg>
              更多
            </button>
            <span v-if="quick.start_at" class="ml-auto text-xs font-semibold text-brand-600 dark:text-brand-300">
              {{ planRangeLabel }}
            </span>
          </div>
          <div v-else class="flex flex-wrap items-center gap-[3px] sm:gap-2">
            <button class="quick-chip" :class="{ active: quick.kind !== 'note' }" @click="setQuickKind('task')">任务</button>
            <button class="quick-chip" :class="{ active: quick.kind === 'note' }" @click="setQuickKind('note')">记事</button>
            <!-- 记事只有标题太单薄（用户 2026-11-11）：给一个「备注」开关，默认收起，点开写详细内容 -->
            <button
              v-if="quick.kind === 'note'"
              class="quick-chip"
              :class="{ active: quickNotesOpen }"
              data-quick-note-toggle
              @click="quickNotesOpen = !quickNotesOpen"
            >备注</button>
            <span v-if="quick.kind !== 'note'" class="mx-0.5 h-3 w-px bg-border sm:h-4"></span>
            <template v-if="quick.kind !== 'note'">
              <button class="quick-chip" :class="{ active: preset === 'today' }" @click="setPreset('today')">今天</button>
              <button class="quick-chip" :class="{ active: preset === 'tomorrow' }" @click="setPreset('tomorrow')">明天</button>
              <!-- 手机版（用户 2027-01-01）：本周末 / 选择日期 / 不重复 / 重要 收进「更多」面板，
                   主行只留 今天 / 明天 / 清单 / 更多。桌面端仍在这一排。 -->
              <button v-if="!isNarrow" class="quick-chip" :class="{ active: preset === 'weekend' }" @click="setPreset('weekend')">本周末</button>
              <!-- 日期芯片只负责「自己挑一天」（用户 2026-11-12 截图：「默认选择今天，
                   本周末后边日期不应该被选择，同时选中今天和时间，容易出现冲突，
                   这个时间控件删除不保留」）：
                     · 默认只有「今天」是亮的，这个芯片**不选中**、显示「选择日期」；
                     · 点它挑了具体某天，今天/明天/本周末才全灭、只亮它一个；
                     · 时间部分整个去掉（原来 with-time，芯片上还会显示 15:54 那种时刻，
                       和「今天」芯片的 23:59 打架）。挑了哪天，就落到那天 23:59。
                   「清空」按钮已撤掉（用户 2026-11-13：「清空没有意义」）：日期只能从
                   三个相对芯片或日期选择器来，提交时总有一个日期。 -->
              <span v-if="!isNarrow" class="relative inline-flex items-center gap-1">
                <button
                  ref="quickDateAnchor"
                  type="button"
                  class="quick-chip"
                  :class="{ active: !preset && !!quick.due_at, '!border-brand-500/50': quickDateOpen }"
                  data-quick-date
                  @click="quickDateOpen = !quickDateOpen"
                >{{ !preset && quick.due_at ? formatDayOnly(quick.due_at) : '选择日期' }}</button>
                <LunarDatePicker v-if="quickDateOpen" v-model="quickDatePicked" :anchor-el="quickDateAnchor" @commit="quickDateOpen = false" />
              </span>
              <select v-if="!isNarrow" v-model="quick.repeat_rule" class="quick-chip max-w-[6.5rem] !px-2 !text-[11px]" data-quick-repeat aria-label="重复">
                <option value="none">不重复</option>
                <option value="daily">每天</option>
                <option value="weekly">每周</option>
                <option value="monthly">每月</option>
                <option value="yearly">每年</option>
              </select>
              <button v-if="!isNarrow" class="quick-chip" :class="{ active: quick.priority === 3 }" @click="quick.priority = quick.priority === 3 ? 0 : 3">
                <span class="text-rose-500">!!!</span> 重要
              </button>
              <!-- 清单选择常显（原来藏在「更多」里）：默认是「偏好设置 → 默认清单」里那一本，
                   临时想放到别的清单就在这里改，改完只影响这一次新建。 -->
              <label class="ml-0.5 inline-flex items-center gap-1 sm:gap-1.5" title="这条提醒加到哪个清单（默认取偏好设置里的默认清单）">
                <i class="h-2 w-2 shrink-0 rounded-full" :style="{ background: listColor(quickListColor) }"></i>
                <select
                  v-model.number="quick.list_id"
                  class="quick-chip max-w-[5rem] !px-1.5 !text-[11px] sm:max-w-[9rem] sm:!px-2"
                  aria-label="选择清单"
                >
                  <option v-for="list in navLists" :key="list.id" :value="list.id">{{ list.name }}</option>
                </select>
              </label>
              <button class="quick-chip" :class="{ active: quickExpanded }" @click="toggleQuickMore">
                <svg viewBox="0 0 24 24" class="hidden h-4 w-4 sm:block" fill="none" stroke="currentColor"><path d="M12 6v.01M12 12v.01M12 18v.01" stroke-width="3" stroke-linecap="round"/></svg>
                更多
              </button>
            </template>
            <span v-if="quick.kind === 'note'" class="ml-auto text-xs font-semibold text-muted-foreground">记事保存后进入「随手记事本」</span>
          </div>

          <!-- 记事备注：默认收起，点「备注」展开；多行输入，和标题一起保存 -->
          <!-- `!h-auto` 不能省：.compact-input 自带 h-9（36px），会把 rows=3 压成一行。 -->
          <Transition name="expand">
            <div v-if="quick.kind === 'note' && quickNotesOpen" class="mt-2.5">
              <textarea
                v-model="quick.notes"
                rows="3"
                maxlength="5000"
                class="compact-input w-full resize-y !h-auto !py-2 text-sm leading-5"
                placeholder="写点详细内容…"
                data-quick-note-notes
              ></textarea>
            </div>
          </Transition>

          <!-- 无日期提示：保存前就让用户看到「这条不会进今天/计划」（0.15.4 的 bug）。
               0.18.2 起从「更多」面板搬到这里 —— 面板默认收起时也要能看到，两条分支都覆盖。 -->
          <p
            v-if="quick.kind !== 'note' && !quick.due_at && !quick.start_at"
            class="mt-2 rounded-xl bg-amber-500/12 px-3 py-2 text-[11px] font-semibold leading-4 text-amber-600 dark:text-amber-400"
            data-quick-undated-hint
          >
            这条没有日期：不会出现在「待办 / 计划」里，只在「全部」里显示为「无日期」。
            <button type="button" class="underline underline-offset-2" @click="setPreset('today')">设为今天</button>
          </p>

          <!-- 「更多」面板**不带流光**（用户 2026-10-10 要求：流光属于新建任务卡片，
               原来挂在这里是挂反了）。 -->
          <Transition name="expand">
            <div
              v-if="quickExpanded && quick.kind !== 'note'"
              class="quick-panel relative mt-3 grid gap-2.5 rounded-2xl bg-muted/65 p-3 sm:mt-4 sm:grid-cols-2 sm:gap-3 sm:p-4 lg:grid-cols-4"
              data-quick-panel
            >
              <!-- 「更多」里原来只剩「备注」一项（用户 2026-11-11 截图：「只保留备注，其他都取消，
                   备注尺寸增大 3 行」）：按农历循环 / 过期提醒频率 / 通知方式三块从快速新建里撤掉，
                   需要时点开这条的编辑面板（ReminderEditor）再改。
                   手机版（用户 2027-01-01）：把 本周末 / 选择日期 / 不重复 / 重要 也收进这里，
                   桌面端仍在芯片行；计划页的 重复/重要 不动。
                   备注从单行输入换成 3 行文本域（`!h-auto` 盖掉 .compact-input 的 h-9，rows=3 才生效），
                   整行铺满 —— 手机端也不会被压成一行的窄条。 -->
              <div
                v-if="isNarrow && !isPlanned"
                class="flex flex-wrap items-center gap-1.5"
                data-quick-more-mobile
              >
                <button class="quick-chip" :class="{ active: preset === 'weekend' }" @click="setPreset('weekend')">本周末</button>
                <span class="relative inline-flex items-center gap-1">
                  <button
                    ref="quickDateAnchor"
                    type="button"
                    class="quick-chip"
                    :class="{ active: !preset && !!quick.due_at, '!border-brand-500/50': quickDateOpen }"
                    data-quick-date
                    @click="quickDateOpen = !quickDateOpen"
                  >{{ !preset && quick.due_at ? formatDayOnly(quick.due_at) : '选择日期' }}</button>
                  <LunarDatePicker v-if="quickDateOpen" v-model="quickDatePicked" :anchor-el="quickDateAnchor" @commit="quickDateOpen = false" />
                </span>
                <select v-model="quick.repeat_rule" class="quick-chip max-w-[6.5rem] !px-2 !text-[11px]" data-quick-repeat aria-label="重复">
                  <option value="none">不重复</option>
                  <option value="daily">每天</option>
                  <option value="weekly">每周</option>
                  <option value="monthly">每月</option>
                  <option value="yearly">每年</option>
                </select>
                <button class="quick-chip" :class="{ active: quick.priority === 3 }" data-quick-priority @click="quick.priority = quick.priority === 3 ? 0 : 3">
                  <span class="text-rose-500">!!!</span> 重要
                </button>
              </div>
              <label class="field-label sm:col-span-2 lg:col-span-4">
                备注
                <textarea
                  v-model="quick.notes"
                  rows="3"
                  maxlength="5000"
                  class="compact-input w-full resize-y !h-auto !py-2 text-sm leading-5"
                  placeholder="可选"
                  data-quick-panel-notes
                ></textarea>
              </label>
              <!-- 底部提交按钮：手机端填完备注后无需滚回顶部再点添加 -->
              <div class="sm:col-span-2 lg:col-span-4">
                <button class="btn-primary w-full" :disabled="saving || !quick.title?.trim()" @click="submitQuick">{{ saving ? '保存中…' : '添加提醒' }}</button>
              </div>
            </div>
          </Transition>
        </div>
          </div>
        </div>
      </section>

      <!-- 标题工具栏：条数 / 过期提示 / 未完成·全部 / 刷新（导出只在电脑上出现） -->
      <div class="list-toolbar">
        <div class="list-toolbar-count">
          <span class="count-number">{{ view === 'completed' ? completedItems.length : (isNoteBucketPage && courseNotesOnly ? displayItems.length : items.length) }}</span>
          <span class="count-unit">项</span>
          <span
            v-if="view !== 'completed' && overdueCount"
            class="count-overdue"
            :title="`已经过了提醒时间还没做的：${overdueCount} 项`"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M12 8v5m0 3h.01M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>
            {{ overdueCount }} 项已过期
          </span>
        </div>
        <div class="list-toolbar-actions">
          <!-- 「全部」页的时间范围条：今天 / 昨天 / 本周 / 上周 / 本月 / 今年 / 自定义。
               默认「本月」（旧的按月翻页），状态开关与它各自独立。
               导出**不受**这里影响——导出永远是所有数据（见 runExport）。 -->
          <div v-if="isAllPage" class="flex flex-wrap items-center gap-1" data-range-bar>
            <button
              v-for="opt in listRangeOptions"
              :key="opt.value"
              type="button"
              class="quick-chip !h-7"
              :class="{ active: listRange === opt.value }"
              :data-range="opt.value"
              @click="setListRange(opt.value)"
            >{{ opt.label }}</button>
            <template v-if="listRange === 'custom'">
              <input v-model="rangeFrom" type="date" class="compact-input !h-8 !w-auto" aria-label="开始日期" data-range-from />
              <span class="text-[11px] text-muted-foreground">至</span>
              <input v-model="rangeTo" type="date" class="compact-input !h-8 !w-auto" aria-label="结束日期" data-range-to />
              <button class="quick-chip !h-7" :disabled="!rangeFrom || !rangeTo" @click="loadItems">查询</button>
            </template>
          </div>
          <!-- 未完成 / 全部：只有「全部」页需要它（用户要求：今天页与计划页取消这个开关，
               一律只显示未完成）。选择记在本地（跟人走、跟设备走），与清单筛选一致。
               记事本页固定显示全部记事，所以那里也收起这个开关。 -->
          <div
            v-if="view === 'all' && !isNoteBucketPage"
            class="seg-group"
            role="group"
            aria-label="显示范围"
          >
            <button
              type="button"
              class="seg-btn"
              :class="{ 'seg-btn-on': listStatus === 'open' }"
              :aria-pressed="listStatus === 'open'"
              title="只看还没完成的"
              @click="setListStatus('open')"
            >未完成</button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'seg-btn-on': listStatus === 'all' }"
              :aria-pressed="listStatus === 'all'"
              title="未完成和已完成都显示（含记事）"
              @click="setListStatus('all')"
            >全部</button>
          </div>
          <!-- 排序（用户 2026-10-12：「给清单页面增加排序功能（升序/倒序）」）：按**到期时间**
               排整页 —— 日期卡片整体倒过来，卡片内的条目也倒序。「已逾期」始终第一、
               「无日期」始终最后（见 listSortDir 的说明）。选择记在本地。
               记事本栏目不给这个按钮：记事没有到期时间，那一页有自己「新在前」的规矩。 -->
          <button
            v-if="view !== 'completed' && !isNoteBucketPage"
            type="button"
            class="toolbar-btn inline-flex"
            data-sort-toggle
            :data-sort-dir="listSortDir"
            :aria-pressed="listSortDir === 'desc'"
            :title="listSortDir === 'asc'
              ? '按到期时间升序：近的在前（逾期 → 今天 → 明天 …）。点一下改成倒序'
              : '按到期时间倒序：远的在前（日期卡片整体倒过来）。点一下改回升序'"
            @click="toggleListSort"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
              <path v-if="listSortDir === 'asc'" d="M12 19V5m0 0-5 5m5-5 5 5" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
              <path v-else d="M12 5v14m0 0 5-5m-5 5-5-5" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>{{ listSortDir === 'asc' ? '时间升序' : '时间倒序' }}</span>
          </button>
          <button
            v-if="isNoteBucketPage"
            class="toolbar-btn inline-flex"
            :class="{ 'is-on': courseNotesOnly }"
            :aria-pressed="courseNotesOnly"
            title="只显示课程表保存过来的备注"
            data-course-notes-filter
            @click="courseNotesOnly = !courseNotesOnly"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M5 4.5h14v15l-7-3-7 3v-15Z" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 8h6M9 11.5h4" stroke-width="1.6" stroke-linecap="round"/></svg>
            <span>课程备注</span>
          </button>
          <button
            class="toolbar-btn inline-flex"
            :class="{ 'is-spinning': loading }"
            :disabled="loading"
            aria-label="刷新"
            title="重新读取这一页的数据"
            @click="loadData"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>刷新</span>
          </button>
          <!-- 导出表格：手机上不提供（屏幕小、CSV 也不好用），电脑上照旧。
               点开的是导出对话框（选清单与列），不再直接下载。 -->
          <button data-export-open class="toolbar-btn hidden sm:inline-flex" @click="exportOpen = true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>导出表格</span>
          </button>
          <button
            v-if="view === 'completed'"
            class="toolbar-btn hidden sm:inline-flex"
            :disabled="!completedItems.length"
            @click="printOpen = true"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M7 9V4h10v5M7 19H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 15h10v6H7z" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>打印</span>
          </button>
        </div>
      </div>

      <!-- 已完成的时间段筛选。记录来源包含 completions 历史（重复提醒的每次完成），
           所以这里的数字通常远大于「有 completed_at 的提醒数」。 -->
      <section v-if="view === 'completed'" class="mb-4 rounded-2xl bg-muted/55 p-3 sm:p-4">
        <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            v-for="opt in rangeOptions"
            :key="opt.value"
            class="quick-chip"
            :class="{ active: completedRange === opt.value }"
            @click="setCompletedRange(opt.value)"
          >{{ opt.label }}</button>
        </div>
        <!-- 后端算出来的实际区间（含当天）+ 生效的清单筛选。放在这里是为了让
             「这个时间段是哪几天、还筛了哪些清单」一眼可见：条数不对时能立刻
             看出是哪一层筛选造成的，而不是只能猜。 -->
        <p v-if="completedSpan" class="mt-2 text-[11px] font-medium text-muted-foreground">
          当前区间：<span class="font-bold text-foreground/80">{{ completedSpan }}</span>
          <template v-if="completedFilterSummary">
            <span class="mx-1">·</span>清单：<span class="font-bold text-foreground/80">{{ completedFilterSummary }}</span>
          </template>
        </p>
        <!-- 选择显示哪些清单的完成记录；不选=全部。选择记在本地。 -->
        <!-- 筛选用**全部**清单（含「信用卡账单」栏目）：卡片提醒也会出现在完成记录里，
             能按它筛；而「新建提醒的清单下拉」仍用 navLists（不能往卡片栏目里塞任务）。 -->
        <ListFilter v-model="completedListFilter" :lists="lists" class="mt-3" />
        <div v-if="completedRange === 'custom'" class="mt-3 flex flex-wrap items-center gap-2">
          <input v-model="customFrom" type="date" class="compact-input !w-auto" aria-label="开始日期" />
          <span class="text-xs text-muted-foreground">至</span>
          <input v-model="customTo" type="date" class="compact-input !w-auto" aria-label="结束日期" />
          <button class="btn-primary !h-9 !px-4" :disabled="!customFrom || !customTo" @click="loadItems">查询</button>
        </div>
      </section>

      <!-- 历史逾期（用户 2026-11-01）：当前显示月份之前仍未完成的逾期项。
           只读提醒，不做完成/删除/跳转；与当前列表重复的条目已经在上面的计算里剔除。
           没有内容（或不是按月页面）时整张卡片不出现。 -->
      <section
        v-if="!loading && historyOverdueItems.length"
        class="day-card mb-3"
        data-history-overdue
      >
        <header class="day-card-head">
          <span class="day-card-label">
            <span data-history-overdue-range>{{ historyOverdueRangeLabel }}</span>
            <span class="ml-2 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">未完成</span>
          </span>
          <span class="day-card-count" data-history-overdue-count>逾期 {{ historyOverdueItems.length }} 条</span>
        </header>
        <div class="day-card-body">
          <article
            v-for="item in historyOverdueItems"
            :key="`history-${item.id}`"
            class="reminder-row history-overdue-row"
            :data-history-overdue-item="item.id"
          >
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300" aria-hidden="true">
              <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9" stroke-width="1.8"/><path d="M12 7v5l3 2" stroke-width="1.8" stroke-linecap="round"/></svg>
            </span>
            <div class="min-w-0 flex-1">
              <h3 class="min-w-0 break-words text-sm font-bold leading-5 sm:truncate sm:text-[15px]">{{ item.title }}</h3>
              <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-medium text-muted-foreground">
                <span class="font-bold text-amber-600 dark:text-amber-300">{{ historyOverdueDate(item) }}</span>
                <template v-if="item.list_name">
                  <span class="h-1 w-1 rounded-full bg-border"></span>
                  <span>{{ item.list_name }}</span>
                </template>
              </div>
            </div>
          </article>
        </div>
      </section>

      <section v-if="loading" class="space-y-3">
        <div v-for="n in 4" :key="n" class="h-20 animate-pulse rounded-2xl bg-surface/80"></div>
      </section>

      <!-- 已完成：只读的完成记录，不能「完成 / 稍后提醒」；底层提醒还在时才可以编辑或删除。
           与「按天分卡片」的列表同一套外观：整段是一张卡片，行与行之间用横线分隔。 -->
      <section v-else-if="view === 'completed' && completedItems.length" class="day-card">
        <div class="day-card-body">
        <article v-for="entry in completedItems" :key="`${entry.source}-${entry.id}`" class="reminder-row reminder-completed">
          <button class="complete-button cursor-default" disabled :aria-label="entry.kind === 'note' ? '记事' : '已完成'">
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor"><path d="m6 12 4 4 8-9" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <button class="min-w-0 flex-1 text-left" :disabled="!entry.reminder_exists" @click="openCompletedEntry(entry)">
            <div class="flex items-center gap-2">
              <div
                v-if="entry.kind === 'note'"
                class="note-markdown note-markdown-title min-w-0 break-words text-sm font-bold leading-5 sm:text-[15px]"
                data-note-title-markdown
                v-html="renderMarkdown(entry.title, { allowLinks: false })"
              ></div>
              <h3 v-else class="min-w-0 break-words text-sm font-bold leading-5 sm:truncate sm:text-[15px]">{{ entry.title }}</h3>
              <span v-if="entry.kind === 'note'" class="tiny-badge">记事</span>
              <span v-else-if="entry.repeat_rule && entry.repeat_rule !== 'none'" class="tiny-badge">{{ ruleLabel(entry.repeat_rule) }}</span>
            </div>
            <!-- 已完成：完成时段、完成时间、清单合并到同一行（用户 2027-01-01 要求）。 -->
            <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-medium text-muted-foreground sm:mt-2" data-completed-meta>
              <span
                v-if="entry.kind !== 'note' && completionSpanRange(entry)"
                class="inline-flex max-w-full min-w-0 flex-wrap items-center gap-1 rounded-lg bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                data-completion-span
              >
                <span class="font-extrabold">完成时段</span>
                <span class="break-words">{{ completionSpanRange(entry) }}</span>
                <span class="whitespace-nowrap rounded-md bg-amber-400/20 px-1.5 py-0.5 font-extrabold text-amber-600 dark:bg-amber-400/10 dark:text-amber-300">{{ completionSpanDuration(entry) }}</span>
              </span>
              <span class="inline-flex items-center gap-1 whitespace-nowrap text-emerald-600 dark:text-emerald-400" data-completed-time>
                <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9" stroke-width="1.8"/><path d="M12 7v5l3 2" stroke-width="1.8" stroke-linecap="round"/></svg>
                {{ formatCompletedAt(entry.completed_at) }}
              </span>
              <template v-if="entry.list_name">
                <span class="h-1 w-1 rounded-full bg-border"></span>
                <span data-completed-list>{{ entry.list_name }}</span>
              </template>
              <template v-if="!entry.reminder_exists">
                <span class="h-1 w-1 rounded-full bg-border"></span>
                <span>提醒已删除</span>
              </template>
            </div>
            <!-- 记事的内容本身就是 Markdown；其它条目的备注仍走时间线。 -->
            <div
              v-if="entry.kind === 'note' && entry.notes"
              class="note-markdown note-markdown-body mt-1.5 text-xs leading-4 text-muted-foreground"
              data-note-content-markdown
              v-html="renderMarkdown(entry.notes, { allowLinks: false })"
            ></div>
            <!-- 备注时间线（用户 2026-11-13）：新建备注用条目的创建时间、
                 完成备注用这次完成的时间，两条按时间戳拼在一起。 -->
            <NoteTimeline
              v-else-if="completedEntryTimeline(entry).length"
              :entries="completedEntryTimeline(entry)"
              class="mt-1.5"
            />
          </button>
          <div class="row-actions">
            <!-- 撤销完成（用户 2026-11-09：点错了一条未结束的提醒，提前结束了，要求一键撤销）。
                 一次性任务清掉 completed_at；重复提醒删掉那一次完成并把到期时间退回去。
                 手机上没有 hover，这个按钮常显，所以带文字而不只是一个图标。 -->
            <button
              v-if="canUndoCompleted(entry)"
              class="row-action !w-auto gap-1 px-2 text-[11px] font-bold text-brand-600 hover:!bg-brand-500/10 hover:!text-brand-600 dark:text-brand-300 dark:hover:!text-brand-300"
              title="撤销完成，恢复为未完成"
              data-undo-completed
              :data-undo-source="entry.source"
              @click.stop="undoCompleted(entry)"
            >
              <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><path d="M9 14 4 9l5-5" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h9a7 7 0 1 1-7 7" stroke-width="1.8" stroke-linecap="round"/></svg>
              <span>撤销</span>
            </button>
            <button v-if="entry.reminder_exists" class="row-action hover:!text-rose-500" title="删除提醒" @click="removeCompleted(entry)">
              <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor"><path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
          </div>
        </article>
        </div>
      </section>

      <!-- 按天分卡片（用户要求「同一天的放同一个卡片」）：一天一张卡，卡的标题行是
           日期与条数，卡内是那一天的条目。分组顺序沿用接口给的顺序（今天页的
           「逾期置顶」、记事本的「新在前」都不打乱），不另外排序。 -->
      <section v-else-if="view !== 'completed' && items.length" class="space-y-3">
        <article
          v-for="group in dayGroups"
          :key="group.key"
          class="day-card"
          :data-day-group="group.key"
        >
          <header class="day-card-head">
            <span class="day-card-label">{{ group.label }}</span>
            <span class="day-card-weekday" v-if="group.weekday">{{ group.weekday }}</span>
            <span class="day-card-count">{{ group.items.length }} 条</span>
          </header>
          <div class="day-card-body">
            <article
              v-for="item in group.items"
              :key="item.id"
              class="reminder-row group"
              :class="{ 'reminder-completed': !!item.completed_at && item.kind !== 'note', 'reminder-overdue': isOverdue(item), 'reminder-highlight': highlightedId === item.id, 'course-note-row': isCourseNote(item) }"
              :data-reminder-row="item.id"
            >
              <!-- 记事行前面那个位置放**它所属清单的图标**（记事本图标）并用清单颜色上色，
                   不再画一个点了也没用的勾选框（用户 2026-10-17：「随手记事本 页面，
                   项目列表前边的复选按钮改成 记事本图标，颜色与列表颜色一致」）。
                   任务行仍然是勾选框，样式与行为一点没动。 -->
              <button
                class="complete-button"
                :class="{ 'complete-button-note cursor-default': item.kind === 'note' }"
                :disabled="item.kind === 'note'"
                :aria-label="item.kind === 'note' ? '记事，无需完成' : item.completed_at ? '恢复提醒' : '完成提醒'"
                :style="item.kind === 'note' ? { color: listColor(item.list_color) } : undefined"
                @click.stop="toggleComplete(item)"
              >
                <ListIcon v-if="item.kind === 'note'" :name="iconOfItem(item)" :size="19" :data-course-note-icon="isCourseNote(item) ? 'timetable' : undefined" />
                <svg v-else-if="item.completed_at" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor"><path d="m6 12 4 4 8-9" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
              <button
                class="min-w-0 flex-1 text-left"
                @click="onItemClick(item, $event)"
                @dblclick.stop="onItemDoubleClick(item)"
              >
                <div class="flex items-center gap-2">
                  <!-- 任务标题的字体颜色来自所属清单的 text_color（空＝跟随主题），
                       在侧栏「编辑清单」里单独配置；清单色仍用于圆点/图标和日历色块。
                       计划页（用户 2026-10-29）：标题单独占一行、允许自动换行（原来桌面端
                       sm:truncate 会把长名字截掉，移动端又会跟徽标抢宽度）。 -->
                  <!-- 记事内容支持 Markdown：加粗 / 列表 / 代码块等按格式显示；
                       任务标题保持纯文本（不受影响）。 -->
                  <div
                    v-if="item.kind === 'note'"
                    class="note-markdown note-markdown-title min-w-0 break-words text-sm font-bold leading-5 sm:text-[15px]"
                    :style="listTextStyle(item.list_text_color)"
                    data-note-title-markdown
                    v-html="renderMarkdown(item.title, { allowLinks: false })"
                  ></div>
                  <h3
                    v-else
                    class="min-w-0 break-words text-sm font-bold leading-5"
                    :class="isPlanned ? 'text-[15px]' : 'sm:truncate sm:text-[15px]'"
                    :style="listTextStyle(item.list_text_color)"
                  >{{ item.title }}</h3>
                  <span v-if="item.priority" class="priority-mark" :class="`priority-${item.priority}`">{{ '!'.repeat(item.priority) }}</span>
                  <template v-if="!isPlanned">
                    <span v-if="isCourseNote(item)" class="tiny-badge !bg-sky-500/12 !text-sky-600 dark:!text-sky-300" data-course-note-badge>课程备注</span>
                    <span v-else-if="item.kind === 'note'" class="tiny-badge">记事</span>
                    <span v-if="item.repeat_rule !== 'none'" class="tiny-badge">{{ repeatBadge(item) }}</span>
                    <span v-if="item.repeat_notify_minutes" class="tiny-badge">过期提醒</span>
                    <!-- 循环周期：其余页面仍显示第几次。手机端隐藏（用户 2026-11-11：
                         「每月后边哪个第x次也是」——跟着「第 x 期」一起收掉，只留「每月」）。 -->
                    <span v-if="item.cycle_index" class="tiny-badge hidden !text-brand-600 dark:!text-brand-300 sm:inline-flex" data-cycle-badge>
                      第 {{ item.cycle_index }} 次
                    </span>
                  </template>
                </div>
                <!-- 计划页第二行（用户 2026-10-29）：循环周期 + 倒计时同一行，不再挤在标题行里。
                     倒计时跟着页面每分钟的 clockNow 走（下面 setInterval 已经在跳）。 -->
                <div
                  v-if="isPlanned && planStatusLine(item)"
                  class="mt-1 flex items-center gap-1.5 overflow-hidden text-[11px] font-medium text-muted-foreground"
                  data-plan-status
                >
                  <span v-if="item.repeat_rule !== 'none'" class="tiny-badge whitespace-nowrap" data-plan-cycle>{{ repeatBadge(item) }}</span>
                  <span
                    v-if="item.cycle_index"
                    class="tiny-badge whitespace-nowrap !text-brand-600 dark:!text-brand-300"
                    data-cycle-badge
                    :data-cycle-remaining="cycleRemaining(item)"
                  >{{ cycleRemaining(item) || `第 ${item.cycle_index} 次` }}</span>
                  <span
                    v-else-if="itemRemaining(item)"
                    class="whitespace-nowrap font-bold"
                    :class="isOverdue(item) || remainingUrgent(item) ? 'text-rose-500' : 'text-brand-600 dark:text-brand-300'"
                    data-item-remaining
                  >{{ itemRemaining(item) }}</span>
                  <span v-if="item.repeat_notify_minutes" class="tiny-badge whitespace-nowrap">过期提醒</span>
                </div>
                <!-- 备注（用户 2026-11-13「新建备注」和「完成备注」不是同一条）：
                     已完成的行按时间戳把两条拼在一起显示；还没完成的行只显示新建备注。 -->
                <NoteTimeline
                  v-if="item.kind !== 'note' && item.completed_at && noteTimelineOf(item).length"
                  :entries="noteTimelineOf(item)"
                  class="mt-1"
                />
                <div
                  v-else-if="item.notes && item.kind === 'note'"
                  class="note-markdown note-markdown-body mt-0.5 text-xs leading-4 text-muted-foreground sm:mt-1"
                  data-note-content-markdown
                  v-html="renderMarkdown(item.notes, { allowLinks: false })"
                ></div>
                <p
                  v-else-if="item.notes"
                  class="mt-0.5 text-xs leading-4 text-muted-foreground sm:mt-1"
                  :class="isPlanned ? 'truncate' : 'break-words sm:truncate'"
                >{{ item.notes }}</p>
                <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-medium text-muted-foreground sm:mt-2">
                  <span
                    class="inline-flex items-center gap-1"
                    :class="{ 'text-rose-500': isOverdue(item) }"
                    :data-created-range="showCreatedRange(item) ? createdRangeLabel(item) : undefined"
                  >
                    <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9" stroke-width="1.8"/><path d="M12 7v5l3 2" stroke-width="1.8" stroke-linecap="round"/></svg>
                    <template v-if="showCreatedRange(item)">{{ createdRangeLabel(item) }}</template>
                    <template v-else>{{ dueLabel(item) }}</template>
                  </span>
                  <span class="inline-flex items-center gap-2">
                    <span class="hidden h-1 w-1 rounded-full bg-border sm:block"></span>
                    <span>{{ [item.list_name, ...(item.channels || []).map(channelName)].join(' · ') }}</span>
                  </span>
                  <!-- 行尾倒计时（用户 2026-10-20）：已逾期的写「已逾期 N 天 H 小时」，
                       未逾期的写「剩余 N 天 H 小时 M 分」；计划页的倒计时已经挪到卡片第二行
                       （循环周期同一行），这里不再重复。 -->
                  <template v-if="itemRemaining(item) && !isPlanned">
                    <span class="h-1 w-1 rounded-full bg-border"></span>
                    <span
                      class="font-bold"
                      :class="isOverdue(item) || remainingUrgent(item) ? 'text-rose-500' : 'text-brand-600 dark:text-brand-300'"
                      data-item-remaining
                    >{{ itemRemaining(item) }}</span>
                  </template>
                </div>
                <!-- 完成时段（用户 2026-10-22）：接口连已完成的条目一起返回时，
                     已完成任务后边同样补上「录入 → 完成 · 共多久」。 -->
                <div
                  v-if="item.completed_at && item.kind !== 'note' && completionSpanRange(item)"
                  class="mt-1.5 inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                  data-completion-span
                >
                  <span class="font-extrabold">完成时段</span>
                  <span class="break-words">{{ completionSpanRange(item) }}</span>
                  <span class="whitespace-nowrap rounded-md bg-amber-400/20 px-1.5 py-0.5 font-extrabold text-amber-600 dark:bg-amber-400/10 dark:text-amber-300">{{ completionSpanDuration(item) }}</span>
                </div>
              </button>
              <div class="row-actions">
                <button v-if="!item.completed_at && item.due_at && item.kind !== 'note'" class="row-action" title="稍后提醒" @click="snooze(item, 10)">
                  <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor"><path d="M12 8v4l3 2M5 3l-2 3m16-3 2 3M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z" stroke-width="1.8" stroke-linecap="round"/></svg>
                </button>
                <button class="row-action hover:!text-rose-500" title="删除" @click="removeItem(item)">
                  <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor"><path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </button>
              </div>
            </article>
          </div>
        </article>
      </section>

      <section v-else class="empty-state">
        <div class="empty-art" aria-hidden="true">
          <span class="empty-ring"></span>
          <span class="empty-check"><svg viewBox="0 0 24 24" class="h-8 w-8" fill="none" stroke="currentColor"><path d="m6 12 4 4 8-9" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <span class="empty-dot dot-one"></span><span class="empty-dot dot-two"></span><span class="empty-dot dot-three"></span>
        </div>
        <h3 class="mt-5 text-lg font-extrabold">{{ emptyTitle }}</h3>
        <p class="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">{{ emptyText }}</p>
        <button v-if="canQuickAdd" class="btn-primary mt-5" @click="expandQuickAdd">添加第一条提醒</button>
      </section>

      <!-- 月份翻页：只在「按月看」时出现——「全部」页选了「本月」，或普通清单页
           （记事本页按记录时间倒序看全部，不分月，所以不出现）。 -->
      <div
        v-if="monthScoped"
        class="mt-4 flex items-center justify-center gap-2 sm:gap-4"
        data-month-nav
      >
        <button class="btn-ghost !h-9 !px-3 text-xs sm:text-sm" :disabled="!canPrevMonth" data-month-prev @click="shiftMonth(-1)">‹ 上个月</button>
        <span class="min-w-[7rem] text-center text-sm font-extrabold" data-month-label>{{ monthLabel }}</span>
        <button class="btn-ghost !h-9 !px-3 text-xs sm:text-sm" :disabled="!canNextMonth" data-month-next @click="shiftMonth(1)">下个月 ›</button>
      </div>

      <!-- 单击任务先看只读详情，双击直接编辑（与日历同一套查看页） -->
      <ReminderViewDialog :item="viewItem" @close="viewItem = null" @edit="editFromView" />

      <!-- 提醒编辑器：与日历视图共用同一个组件，改一处两边同时生效 -->
      <ReminderEditor
        v-model="editorOpen"
        :reminder-id="editingId"
        :lists="navLists"
        :channels="selectableChannels"
        @saved="onEditorSaved"
        @deleted="onEditorDeleted"
      />

      <!-- 打印完成记录：勾选要打印的列，纸张方向/字号按列数自动适配 -->
      <PrintDialog
        v-model="printOpen"
        :items="completedItems"
        :range-label="completedSpan"
        :list-label="completedFilterSummary"
        :site-title="authStore.siteTitle || '工作序记'"
      />

      <!-- 导出对话框：选清单与列。导出永远是所有数据（不带页面上的月份/时间范围）。 -->
      <ExportDialog v-model="exportOpen" :lists="lists" @confirm="runExport" />

      <Toast :message="toast.message" :type="toast.type" />

      <!-- 完成备注弹窗：点前边的圆扣不再直接完成，先在这里写一句备注（可留空）。
           回车确定、Esc 取消、默认聚焦备注框，见 CompleteNoteDialog。 -->
      <CompleteNoteDialog
        v-model="completeVisible"
        :title="completeTarget?.title || ''"
        :loading="completing"
        @confirm="confirmComplete"
      />

      <ConfirmDialog
        v-model="removeVisible"
        danger
        title="删除这条提醒？"
        :message="`「${removeTarget?.title || ''}」删除后无法恢复。`"
        confirm-text="删除"
        loading-text="删除中…"
        :loading="removeLoading"
        @confirm="confirmRemove"
      />

      <ConfirmDialog
        v-model="backfillConfirmOpen"
        title="是否补记内容？"
        :message="backfillMessage"
        confirm-text="补记"
        cancel-text="取消"
        @confirm="confirmBackfill"
        @cancel="cancelBackfill"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import Toast from '../components/Toast.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import NoteTimeline from '../components/NoteTimeline.vue'
import { renderMarkdown } from '../utils/markdown'
import CompleteNoteDialog from '../components/CompleteNoteDialog.vue'
import ListFilter from '../components/ListFilter.vue'
import ListIcon from '../components/ListIcon.vue'
import BillingStrip from '../components/BillingStrip.vue'
import LunarDatePicker from '../components/LunarDatePicker.vue'
import PrintDialog from '../components/PrintDialog.vue'
import ExportDialog from '../components/ExportDialog.vue'
import CreditCardPanel from '../components/CreditCardPanel.vue'
import CeremonyPanel from '../components/CeremonyPanel.vue'
import { listColorHex, listTextStyle } from '../utils/list-colors'
import { buildNoteTimeline } from '../utils/note-timeline'
import { remainingText } from '../utils/remaining'
import { useIsNarrow } from '../utils/use-narrow'
import {
  overdueStamp as overdueStampShared,
  overdueDeadlineAt,
  isOverdueAt as isOverdueShared,
} from '../utils/overdue'
import { getAllConfigs } from '../api/config'
import ReminderEditor from '../components/ReminderEditor.vue'
import ReminderViewDialog from '../components/ReminderViewDialog.vue'
import {
  completeReminder, createReminder, deleteReminder, exportReminders, getChannelStatuses, getCompletedHistory, getLists,
  convertLunarDate, getReminder, getReminderMonths, getReminders, listIdsParam, retractCompletion, restoreReminder, snoozeReminder, updateReminder,
  type ChannelStatus, type CompletedItem, type CompletedRangeOption, type ReminderChannel,
  type ReminderItem, type ReminderKind, type ReminderList, type SaveReminderInput, type CalendarItem
} from '../api/reminder'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
// 手机端统一判定（≤640px）：新建卡片的默认形态要按它分桌面/手机，见 quickOpenByDefault。
const isNarrow = useIsNarrow()
// 「首页」看板点某条任务 → 跳到它所在的清单，并带上 ?highlight=<id>：
// 这里把那条滚进视野 + 闪一下底色，用户一眼能找到（用户 2026-10-14：「首页点击提醒定位到对应清单」）。
const highlightedId = ref(0)
const items = ref<ReminderItem[]>([])
// 年度循环条目（生日、纪念日）的 due_at 是「第一次」的日期。列表行如果直接拿它算逾期，
// 2011 年的生日会显示「已逾期 5000 多天」；这里按当前年份补出这一轮的到期日再展示。
// 原始 due_at 仍保留在 items 里，编辑时不会被改成今年。
const cycleDue = ref<Record<number, string>>({})
let cycleDueToken = 0

function solarYearlyDue(due: Date, now: Date) {
  const lastDay = new Date(now.getFullYear(), due.getMonth() + 1, 0).getDate()
  return new Date(now.getFullYear(), due.getMonth(), Math.min(due.getDate(), lastDay),
    due.getHours(), due.getMinutes(), due.getSeconds(), due.getMilliseconds())
}

// 把年度循环条目的 due_at 换到「当前这一轮」。历史逾期卡片拿到的也是原始
// due_at（可能停在 2011 年），必须共用这一份换算，否则会把生日算成十几年前逾期。
function resolveYearlyDue(item: ReminderItem, now: Date, lunarMap: Record<number, string>): ReminderItem {
  if (item.repeat_rule !== 'yearly' || !item.due_at) return item
  const due = new Date(item.due_at)
  if (Number.isNaN(due.getTime()) || due > now) return item
  const iso = item.calendar === 'lunar' ? lunarMap[item.id] : solarYearlyDue(due, now).toISOString()
  return iso ? { ...item, due_at: iso } : item
}

// 农历年度循环要调接口换算；公历不需要请求，所以只有农历条目才走网络。
async function cycleDueMap(rows: ReminderItem[]): Promise<Record<number, string>> {
  const now = new Date(clockNow.value)
  const out: Record<number, string> = {}
  const lunarItems = rows.filter((item) => item.repeat_rule === 'yearly'
    && item.calendar === 'lunar' && item.lunar_anchor && item.due_at
    && new Date(item.due_at) <= now)
  if (!lunarItems.length) return out
  let lunarYear = now.getFullYear()
  try {
    const today = await convertLunarDate({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() })
    if (today.data?.data?.lunar_year) lunarYear = today.data.data.lunar_year
  } catch { /* 换算失败就退回公历年份 */ }
  const cache: Record<string, { year: number; month: number; day: number } | null> = {}
  for (const item of lunarItems) {
    const rawDue = item.due_at
    if (!rawDue) continue
    const [month, day] = String(item.lunar_anchor).split(':').map(Number)
    if (!month || !day) continue
    const key = `${lunarYear}:${month}:${day}`
    if (!(key in cache)) {
      try {
        const res = await convertLunarDate({ lunar_year: lunarYear, lunar_month: month, lunar_day: day })
        cache[key] = res.data?.data || null
      } catch { cache[key] = null }
    }
    const c = cache[key]
    if (!c) continue
    const due = new Date(rawDue)
    out[item.id] = new Date(c.year, c.month - 1, c.day, due.getHours(), due.getMinutes(), due.getSeconds()).toISOString()
  }
  return out
}

async function loadCycleDue() {
  const token = ++cycleDueToken
  const out = await cycleDueMap(items.value)
  if (token === cycleDueToken) cycleDue.value = out
}

const displayItems = computed(() => {
  const now = new Date(clockNow.value)
  const rows = items.value.map((item) => resolveYearlyDue(item, now, cycleDue.value))
  return isNoteBucketPage.value && courseNotesOnly.value ? rows.filter(isCourseNote) : rows
})
// 「已完成」的数据源与普通列表不同（历史表 ∪ 完成记录），单独存一份。
const completedItems = ref<CompletedItem[]>([])
// 后端算出来的实际区间文案（含当天），显示在筛选器下方供核对。
const completedSpan = ref('')
// 打印弹窗开关
const printOpen = ref(false)
// 生效中的清单筛选；空字符串=没筛（全部）。条数对不上时，第一眼要能看出
// 是不是这层筛选造成的——它就写在「当前区间」后面。
const completedFilterSummary = computed(() => {
  const ids = completedListFilter.value
  if (!ids.length) return ''
  const names = lists.value.filter((l) => ids.includes(l.id)).map((l) => l.name)
  return names.length ? names.join('、') : `${ids.length} 个清单`
})
// 用户要求：已完成页默认显示「本月」全部清单的已完成内容（原来默认「全部」）。
const completedRange = ref<CompletedRangeOption>('month')
// 已完成页显示哪些清单；空数组 = 全部
const COMPLETED_FILTER_KEY = 'ui_completed_lists'
// 「未完成 / 全部」开关记在本地：这类偏好跟人走、跟设备走，不必上服务端。
const LIST_STATUS_KEY = 'ui_list_status'
const completedListFilter = ref<number[]>(readCompletedFilter())
function readCompletedFilter(): number[] {
  try {
    const raw = localStorage.getItem(COMPLETED_FILTER_KEY)
    const arr = raw ? JSON.parse(raw) : []
    return Array.isArray(arr) ? arr.filter((n) => typeof n === 'number' && n > 0) : []
  } catch { return [] }
}
watch(completedListFilter, (v) => {
  try { localStorage.setItem(COMPLETED_FILTER_KEY, JSON.stringify(v)) } catch { /* 隐私模式忽略 */ }
  if (view.value === 'completed') void loadItems()
})

// 列表页的「未完成 / 全部」：'all' 时后端连已完成的也返回（记事因此可见）。
// 「已完成」页有自己的口径，不受这个开关影响（模板里也不显示它）。
const listStatus = ref<'open' | 'all'>(readListStatus())
const showCompleted = computed(() => listStatus.value === 'all')
function readListStatus(): 'open' | 'all' {
  try { return localStorage.getItem(LIST_STATUS_KEY) === 'all' ? 'all' : 'open' } catch { return 'open' }
}
function setListStatus(next: 'open' | 'all') {
  if (listStatus.value === next) return
  listStatus.value = next
  try { localStorage.setItem(LIST_STATUS_KEY, next) } catch { /* 隐私模式忽略 */ }
  void loadItems()
}

// 清单页排序（用户 2026-10-12 要求：「给清单页面增加排序功能（升序/倒序）」，按**到期时间**排、
// 整页重排）。升序 = 时间早的在前（默认，与原来完全一致，不动任何既有行为）；倒序 = 远的在前。
// 两条既有规矩不参与反转，因为它们不是「某一天」：
//   · **「已逾期」永远第一** —— 它是「欠着的事」的收件箱（用户 2026-10-09 明确要求逾期置顶）；
//   · **「无日期」永远最后** —— 它没有到期时间，排在哪一头都是错的。
// 其余日期卡片整体倒过来，卡片内部（先看没做完的）也按到期时间反向。
// 选择记在本地：这类偏好跟人走、跟设备走，不必上服务端（与「未完成 / 全部」一致）。
const LIST_SORT_KEY = 'ui_list_sort_dir'
const listSortDir = ref<'asc' | 'desc'>(readListSortDir())
function readListSortDir(): 'asc' | 'desc' {
  try { return localStorage.getItem(LIST_SORT_KEY) === 'desc' ? 'desc' : 'asc' } catch { return 'asc' }
}
function toggleListSort() {
  const next: 'asc' | 'desc' = listSortDir.value === 'asc' ? 'desc' : 'asc'
  listSortDir.value = next
  try { localStorage.setItem(LIST_SORT_KEY, next) } catch { /* 隐私模式忽略 */ }
}
const customFrom = ref('')
const customTo = ref('')
const lists = ref<ReminderList[]>([])
const selectableChannels = ref<ChannelStatus[]>([])
const loading = ref(true)
const saving = ref(false)
const search = ref('')
const quickInput = ref<HTMLInputElement | null>(null)
// 新建入口的形态（用户 2026-10-10 要求，2026-11-11 又调了一次）：
//   · **桌面端「待办 / 计划」两页默认展开整块输入窗口**（用户 2026-11-11：「待办、计划 页面中
//     新建提醒 默认展开，不要折叠」）——刷新、切页后仍然展开，只有点左上角圆圈＋或按 Esc
//     （标题为空时）才收起；收起后是一个「新建提醒」按钮，点它再展开。
//   · **手机端保持原样**（用户同一句：「手机版保持现状」）：默认收成一个「新建提醒」按钮，
//     小屏常驻表单会把列表顶下去。见 quickOpenByDefault。
//   · **「全部」页没有新建入口**（见 canQuickAdd）；其它清单页沿用原来的收起形态。
//   · 展开后：「芯片行」可见、「更多」面板仍默认收起（quickExpanded = false）。
function quickOpenByDefault() {
  return !isNarrow.value && (route.name === 'Home' || route.name === 'Planned')
}
const quickOpen = ref(quickOpenByDefault())
const quickExpanded = ref(false)
// 记事备注：默认收起（用户 2026-11-11），点「备注」展开写详细内容
const quickNotesOpen = ref(false)
const preset = ref('today')
// 到期时间是从哪来的：'auto' = 打开表单时按「今天当前时刻」自动填的；'preset' = 点了
// 今天/明天/本周末；'custom' = 自己挑了具体某天。
//
// 为什么要记：新建卡片会**在页面上挂很久**（用户 2026-11-13 报的：待办页放着不动，
// 过一会再提交，弹「结束时间不能早于现在」）。auto 的到期时刻是打开那一刻算的，
// 放置一会儿就过期了；提交时按当前时刻重算才不会假报错。计划页的开始时间同理。
const quickDueSource = ref<'auto' | 'preset' | 'custom'>('auto')
const quickStartSource = ref<'auto' | 'custom'>('auto')
const editorOpen = ref(false)
const clockNow = ref(Date.now())
const toast = reactive<{ message: string; type: 'success' | 'error' }>({ message: '', type: 'success' })

// 新建提醒的默认结束时间：**写死 23:59**。
//
// 用户 2026-10-13 明确：「今天 / 明天 / 本周末这些芯片的时间一律 23:59，除非自己手动
// 自定义设定结束时间，否则不做改变」——所以不再跟任何后台设置联动（原来跟着
// task_expire_time 走，顺手把那个配置项删掉了，见 server/sysconfig/registry.go）。
// 逾期判定看的是个人偏好「逾期提醒时间」（task_overdue_time，见 overdueTimeParts），
// 与这里的默认时刻互不影响。
const DEFAULT_DUE_TIME = '23:59'
// 默认到期时间（用户 2026-11-11）：「默认选择今天当前时间」——不再用当天 23:59。
// 芯片（今天/明天/本周末）仍按 23:59 走（2026-10-13 的口径没变），只有默认值改了。
// 计划页的「开始时间」也用这个：同样默认当前时间，结束时间留给用户手选。
function defaultQuickDue(): string {
  const d = new Date()
  d.setSeconds(0, 0)
  return toLocalIso(d)
}

// 新建卡片的默认值：待办页 = 今天当前时间到期；计划页 = 开始时间当前、结束留空。
// 用户 2026-11-11 原话：「默认选择今天当前时间，计划开始时间也是默认选择当前时间，
// 结束时间需要手工选择」。
function applyQuickDefaults() {
  const planned = isPlanned.value
  quick.due_at = planned ? null : defaultQuickDue()
  quick.start_at = planned ? defaultQuickDue() : null
  quick.end_at = null
  quickDueSource.value = 'auto'
  quickStartSource.value = 'auto'
  quickExpanded.value = false
  quickNotesOpen.value = false
  preset.value = planned ? '' : 'today'
}
// 「任务过期多久算逾期」按**分钟**存，现在是个人偏好：读当前用户合并后的配置。
const overdueGraceMinutes = ref(30)
// 「逾期提醒时间」（个人偏好 task_overdue_time，默认 23:59）：**到期日当天过了这个点
// 就算逾期**，与任务写了几点无关（写 00:00 表示按到期时刻算、不按天顺延）。
const overdueTimeParts = computed(() => clockParts(authStore.reminderOverdueTime))
function clockParts(value: string): { h: number; m: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim())
  if (!match) return { h: 23, m: 59 }
  const h = Number(match[1])
  const m = Number(match[2])
  if (h < 0 || h > 23 || m < 0 || m > 59) return { h: 23, m: 59 }
  return { h, m }
}
/**
 * 快速新建里的「剩余时间」：距离所选结束时间还有多久（用户 2026-10-13 要求
 * 「新建提醒 增加剩余时间（实时显示时：分）」）。
 *
 * 分钟级实时（页面本来就有 clockNow 每分钟跳一次）。超过一天就先写天数，
 * 后面仍是「时:分」——用户要的时:分不被天数吃掉。
 */

const blankInput = (): SaveReminderInput => ({
  title: '', notes: '', kind: 'task', list_id: 0, priority: 0, due_at: defaultQuickDue(),
  start_at: null, end_at: null,
  all_day: false, repeat_rule: 'none', calendar: 'solar', repeat_notify_minutes: 0, channels: ['inapp'],
})
const quick = reactive<SaveReminderInput>(blankInput())
// 「全部」页的月份游标（YYYY-MM）与可翻范围（有数据的最早/最晚月，用户要求只在
// 有数据的月份之间翻）。范围由 /items/months 提供，翻到两端时箭头置灰。
// 用本地月份：toISOString 是 UTC，上海月初 0–8 点会被算成上个月。
const monthCursor = ref(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`)
const monthRange = ref<{ first: string; last: string }>({ first: '', last: '' })
const monthLabel = computed(() => {
  const [y, m] = monthCursor.value.split('-')
  return `${y} 年 ${Number(m)} 月`
})
const canPrevMonth = computed(() => !!monthRange.value.first && monthCursor.value > monthRange.value.first)
const canNextMonth = computed(() => !!monthRange.value.last && monthCursor.value < monthRange.value.last)
function shiftMonth(delta: number) {
  const [y, m] = monthCursor.value.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  monthCursor.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  void loadItems()
}
async function loadMonthRange() {
  try {
    const res = await getReminderMonths()
    const data = res.data?.data || {}
    monthRange.value = { first: data.first || '', last: data.last || '' }
    // 首次进入时如果当月超出范围（比如数据是往月的），挪到范围内最近的月份
    if (data.first && monthCursor.value < data.first) monthCursor.value = data.first
    if (data.last && monthCursor.value > data.last) monthCursor.value = data.last
  } catch { /* 拿不到范围就保持现状：箭头置灰、只看当月 */ }
}
const editingId = ref<number | null>(null)

const view = computed(() => String(route.meta.reminderView || 'today'))
// 「全部」页的时间范围条。默认「本月」（＝原来的按月翻页），其余范围用 from/to 请求。
// **不**写进 localStorage：范围描述的是「这一屏在看什么」，刷新回到默认「本月」才不会
// 让人以为数据丢了（状态开关那种长期偏好才需要记住）。
type ListRangeOption = 'today' | 'yesterday' | 'week' | 'lastweek' | 'month' | 'year' | 'custom'
const isAllPage = computed(() => route.name === 'AllReminders')
// 新建入口出现在哪些页（用户要求「全部页面取消新建提醒」）：
// 已完成页本来就没有；「全部」页是翻月/查历史用的浏览页，也一并去掉。
const canQuickAdd = computed(() => view.value !== 'completed' && !isAllPage.value)
const listRange = ref<ListRangeOption>('month')
const listRangeOptions: { value: ListRangeOption; label: string }[] = [
  { value: 'today', label: '今天' },
  { value: 'yesterday', label: '昨天' },
  { value: 'week', label: '本周' },
  { value: 'lastweek', label: '上周' },
  { value: 'month', label: '本月' },
  { value: 'year', label: '今年' },
  { value: 'custom', label: '自定义' },
]
const rangeFrom = ref('')
const rangeTo = ref('')
function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
function startOfDay(d: Date): Date { return new Date(d.getFullYear(), d.getMonth(), d.getDate()) }
function addDays(d: Date, n: number): Date { const x = new Date(d); x.setDate(x.getDate() + n); return x }
// 选中的范围换算成 from/to（YYYY-MM-DD，含起不含止，与后端口径一致）。
// 「本月」返回空对象——它走原来的 month=YYYY-MM 与底部翻月。
const rangeWindow = computed<{ from?: string; to?: string }>(() => {
  const today = startOfDay(new Date())
  switch (listRange.value) {
    case 'today':
      return { from: dateKey(today), to: dateKey(addDays(today, 1)) }
    case 'yesterday':
      return { from: dateKey(addDays(today, -1)), to: dateKey(today) }
    case 'week': {
      const monday = addDays(today, -((today.getDay() + 6) % 7))
      return { from: dateKey(monday), to: dateKey(addDays(monday, 7)) }
    }
    case 'lastweek': {
      const monday = addDays(today, -((today.getDay() + 6) % 7) - 7)
      return { from: dateKey(monday), to: dateKey(addDays(monday, 7)) }
    }
    case 'year':
      return { from: `${today.getFullYear()}-01-01`, to: `${today.getFullYear() + 1}-01-01` }
    case 'custom': {
      const from = rangeFrom.value || undefined
      const to = rangeTo.value ? dateKey(addDays(new Date(`${rangeTo.value}T00:00:00`), 1)) : undefined
      return { from, to }
    }
    default:
      return {}
  }
})
function setListRange(value: ListRangeOption) {
  listRange.value = value
  if (value === 'custom') {
    // 自定义先给「本月」的初值，用户改完再点「查询」，避免先请求一次空区间。
    if (!rangeFrom.value) {
      const today = startOfDay(new Date())
      rangeFrom.value = dateKey(new Date(today.getFullYear(), today.getMonth(), 1))
      rangeTo.value = dateKey(today)
    }
    return
  }
  if (value === 'month') {
    // 回到「本月」时刷新一次可翻月份范围：中间切走过其它范围后，箭头才不会停在
    // 之前那份（或空的）范围上。
    void loadMonthRange().then(() => loadItems())
    return
  }
  void loadItems()
}
// 什么时候按「月」看：全部页（非范围条模式）与普通清单页；记事本页按记录时间倒序
// 看全部，不分月。
const monthScoped = computed(() => view.value === 'all' && !isNoteBucketPage.value && (!isAllPage.value || listRange.value === 'month'))
// 历史逾期卡片（用户 2026-11-01）：按月页面只显示本月，上月及更早的未完成逾期项
// 会被月份窗口挡掉。这里单独取「今天页」的全时段逾期（服务端口径），再按当前显示
// 月之前过滤；卡片只读，不提供完成/删除等操作。
const historyOverdueRaw = ref<ReminderItem[]>([])
const historyCycleDue = ref<Record<number, string>>({})
let historyOverdueToken = 0

const historyOverdueItems = computed(() => {
  if (!monthScoped.value) return []
  const now = new Date(clockNow.value)
  // 当前列表里已经显示的项目以列表为准（跨月时间段任务可能同时落在两边）。
  const shown = new Set(items.value.map((item) => item.id))
  const rows: ReminderItem[] = []
  for (const raw of historyOverdueRaw.value) {
    if (shown.has(raw.id)) continue
    const item = resolveYearlyDue(raw, now, historyCycleDue.value)
    if (!isOverdue(item)) continue
    const stamp = overdueStamp(item)
    if (stamp === null || Number.isNaN(stamp)) continue
    const d = new Date(stamp)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    if (key >= monthCursor.value) continue
    rows.push(item)
  }
  return rows.sort((a, b) => (overdueStamp(a) || 0) - (overdueStamp(b) || 0))
})

const historyOverdueRangeLabel = computed(() => {
  const rows = historyOverdueItems.value
  if (!rows.length) return ''
  const keys = rows.map((item) => {
    const d = new Date(overdueStamp(item) || 0)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }).sort()
  const [fy, fm] = keys[0].split('-').map(Number)
  const [ly, lm] = keys[keys.length - 1].split('-').map(Number)
  if (fy === ly && fm === lm) return `${fy} 年 ${fm} 月`
  return fy === ly
    ? `${fy} 年 ${fm} 月—${lm} 月`
    : `${fy} 年 ${fm} 月—${ly} 年 ${lm} 月`
})

function historyOverdueDate(item: ReminderItem) {
  const stamp = overdueStamp(item)
  if (stamp === null) return ''
  const d = new Date(stamp)
  const now = new Date(clockNow.value)
  const monthDay = `${d.getMonth() + 1}月${d.getDate()}日`
  return d.getFullYear() === now.getFullYear() ? monthDay : `${d.getFullYear()}年${monthDay}`
}

async function loadHistoryOverdue() {
  const token = ++historyOverdueToken
  if (!monthScoped.value) {
    historyOverdueRaw.value = []
    historyCycleDue.value = {}
    return
  }
  try {
    // view=today 会带上所有逾期项（不受月份窗口限制），正是历史卡片要的来源。
    const res = await getReminders({
      view: 'today',
      list_id: selectedListID.value,
      q: search.value || undefined,
    })
    const rows = res.data.data || []
    const cycle = await cycleDueMap(rows)
    if (token !== historyOverdueToken) return
    historyOverdueRaw.value = rows
    historyCycleDue.value = cycle
  } catch {
    if (token === historyOverdueToken) {
      historyOverdueRaw.value = []
      historyCycleDue.value = {}
    }
  }
}
// 只有「全部」页选了非「本月」范围时才带 from/to。导出**不**受它影响。
const dateWindow = computed(() => (isAllPage.value && listRange.value !== 'month' ? rangeWindow.value : {}))
// 计划页的输入窗口与今天页不同：只用自定义时间/时间段，没有任何相对快捷项，
// 也没有「记事」（计划里只有任务）。见模板里的 v-if="isPlanned" 一支。
const isPlanned = computed(() => view.value === 'planned')

// 计划页循环卡片上的倒计时：当前这一轮的到期时间还剩多久。
// 口径是页面自己的 clockNow（每分钟跳一次），不单独起定时器；
// 用户要的是「天 / 小时 / 分」都写出来，所以不用时:分那种紧凑格式。
function spanText(diff: number): string {
  const total = Math.abs(diff)
  const days = Math.floor(total / 86_400_000)
  const hours = Math.floor((total % 86_400_000) / 3_600_000)
  const minutes = Math.max(1, Math.floor((total % 3_600_000) / 60_000))
  const parts: string[] = []
  if (days > 0) parts.push(`${days} 天`)
  if (days > 0 || hours > 0) parts.push(`${hours} 小时`)
  parts.push(`${minutes} 分`)
  return parts.join(' ')
}

function cycleRemaining(item: { due_at?: string | null }): string {
  if (!item.due_at) return ''
  const at = new Date(item.due_at).getTime()
  if (!Number.isFinite(at)) return ''
  const diff = at - clockNow.value
  return `${diff < 0 ? '已逾期' : '剩余'} ${spanText(diff)}`
}

/** 行尾倒计时：未完成、有日期的条目才有（用户 2026-10-20）。 */
/** 剩余不足 24 小时（用户 2026-10-20：倒计时只剩小时数时变红，其余字色不变）。 */
function remainingUrgent(item: ReminderItem): boolean {
  const deadline = overdueDeadlineAt(item, overdueTimeParts.value)
  if (deadline === null) return false
  const target = deadline + overdueGraceMinutes.value * 60_000
  return target - clockNow.value < 24 * 3_600_000
}

function itemRemaining(item: ReminderItem): string {
  // 与「已逾期」判定同一口径：截止日当天的过期时间 + 宽限才算逾期，
  // 所以倒计时也数到那个时刻，不能直接拿 due_at（否则今天 00:10 到期的一条中午就显示已逾期）。
  const deadline = overdueDeadlineAt(item, overdueTimeParts.value)
  if (deadline === null) return ''
  const target = deadline + overdueGraceMinutes.value * 60_000
  const diff = target - clockNow.value
  return `${diff < 0 ? '已逾期' : '剩余'} ${spanText(diff)}`
}

/** 计划页卡片第二行有没有内容：循环周期、这一轮倒计时、过期提醒，有一个就占一行。 */
function planStatusLine(item: ReminderItem): boolean {
  return item.repeat_rule !== 'none'
    || !!item.cycle_index
    || !!itemRemaining(item)
    || !!item.repeat_notify_minutes
}
const planStartOpen = ref(false)
const planEndOpen = ref(false)
const planStartAnchor = ref<HTMLElement | null>(null)
const planEndAnchor = ref<HTMLElement | null>(null)
const planStartPicked = computed({
  get: () => (quick.start_at ? new Date(quick.start_at) : null),
  set: value => {
    quick.start_at = value ? toLocalIso(value) : null
    quickStartSource.value = value ? 'custom' : 'auto'
  },
})
const planEndPicked = computed({
  get: () => (quick.end_at ? new Date(quick.end_at) : null),
  set: value => { quick.end_at = value ? toLocalIso(value) : null },
})
function commitPlanStart() {
  planStartOpen.value = false
  // 用户 2026-11-11：「结束时间需要手工选择」——只选开始时间时**不自动补结束**；
  // 只有之前已经选过结束（或点过周期）才跟着重算，避免结束时间早于新的开始时间。
  if (quick.end_at) applyPlanPeriod()
}
function commitPlanEnd() { planEndOpen.value = false }
function clearPlanStart() {
  quick.start_at = null
  quick.end_at = null
}
function clearPlanEnd() { quick.end_at = null; planPeriod.value = 'none' }

// 「任务周期」：开始时间 + 周期 → 结束时间（最后一天的 23:59）。
// 1 天 = 当天；N 天 = 开始那天往后的第 N 天（含首尾）；1 周 = 7 天；
// 1 月 = 下个月同一天的前一天；年终 = 当年 12-31；1 年 = 明年同一天的前一天。
const planPeriod = ref<'days' | 'week' | 'month' | 'yearend' | 'year' | 'custom' | 'none'>('days')
const planDays = ref(1)
function endOfDay(d: Date) {
  const x = new Date(d)
  x.setHours(23, 59, 0, 0)
  return x
}
/**
 * 周期 → 结束时刻（落在最后一天的 23:59）。
 *
 * `n` 是**数量**，各档位都通用（用户 2026-10-10 要求：天/周/月/年都能调数量）：
 *   · N 天 → 开始那天起 N 天；· N 周 = N×7 天；· N 月 = N 个自然月；
 *   · N 年 = N 个自然年；· 年终 = 开始那一年的 12-31（锚定日历年，不用数量）。
 * 都用「日期 + 天数 − 1」的算法，所以结束日当天整天都算在任务里。
 */
function periodEnd(startIso: string, kind: string, n: number): Date {
  const start = new Date(startIso)
  const base = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const count = Math.min(3650, Math.max(1, Math.round(n) || 1))
  switch (kind) {
    case 'week': return endOfDay(new Date(base.getFullYear(), base.getMonth(), base.getDate() + count * 7 - 1))
    case 'month': return endOfDay(new Date(base.getFullYear(), base.getMonth() + count, base.getDate() - 1))
    case 'year': return endOfDay(new Date(base.getFullYear() + count, base.getMonth(), base.getDate() - 1))
    case 'yearend': return endOfDay(new Date(base.getFullYear(), 11, 31))
    default: return endOfDay(new Date(base.getFullYear(), base.getMonth(), base.getDate() + count - 1))
  }
}
/** 按当前周期重算结束时间；「自定义」交给用户自己挑，不动 end_at。 */
function applyPlanPeriod() {
  if (planPeriod.value === 'custom' || planPeriod.value === 'none') return
  if (!quick.start_at) return
  const end = periodEnd(quick.start_at, planPeriod.value, planDays.value)
  quick.end_at = toLocalIso(end)
}

/** 当前周期档位对应的数量输入框可访问名（读屏用；不影响界面）。 */
const planCountLabel = computed(() => ({
  days: '任务周期天数',
  week: '任务周期周数',
  month: '任务周期月数',
  year: '任务周期年数',
} as Record<string, string>)[planPeriod.value] || '任务周期数量')
const planRangeLabel = computed(() => {
  if (!quick.start_at) return ''
  const start = formatFullDue(quick.start_at)
  if (!quick.end_at) return start
  const end = new Date(quick.end_at)
  const pad = (n: number) => String(n).padStart(2, '0')
  const sameDay = new Date(quick.start_at).toDateString() === end.toDateString()
  return `${start} – ${sameDay ? `${pad(end.getHours())}:${pad(end.getMinutes())}` : formatFullDue(quick.end_at)}`
})
const selectedListID = computed(() => route.name === 'ReminderList' ? Number(route.params.id) : undefined)
const selectedList = computed(() => lists.value.find(x => x.id === selectedListID.value))
// 「信用卡账单」是固定栏目：这一页只渲染卡片面板（见模板最上面那一支），
// 快速新建、提醒列表、完成记录筛选都不出现。栏目被后台关掉时不认这一页。
// 卡片有增删改时 +1，头部时间卡片据此重新拉一次（它自己管数据）
const weekRefreshKey = ref(0)
function onCardsChanged() {
  weekRefreshKey.value += 1
  void loadData()
}
const isCardBucketPage = computed(() => selectedList.value?.template === 'credit_card' && authStore.creditCardEnabled)
// 「记事本」也是固定栏目：它不是卡片页那种特殊页面，而是一个内容全是记事的普通清单页
// （按记录时间倒序、固定显示全部）。偏好关掉时不认这一页。
const isNoteBucketPage = computed(() => selectedList.value?.template === 'notebook' && authStore.notebookEnabled)

const courseNotesOnly = ref(false)
function isCourseNote(item: ReminderItem) {
  return item.kind === 'note' && item.title.startsWith('课程备注：')
}

// 「人生要有仪式感」：固定栏目，页面是倒计时卡片（不是普通清单列表）
const isCeremonyBucketPage = computed(() => selectedList.value?.template === 'ceremony' && authStore.ceremonyEnabled)
// 下拉/筛选里能选的只有普通清单（信用卡/记事本栏目不是「清单」，不该出现在这些地方）
const navLists = computed(() => lists.value.filter((l) => l.template !== 'credit_card' && l.template !== 'notebook' && l.template !== 'ceremony'))
const pageTitle = computed(() => selectedList.value?.name || String(route.meta.title || '待办'))
const eyebrow = computed(() => selectedList.value ? '我的清单' : view.value === 'today' ? '近 7 天要办的' : '工作序记')
const accentColor = computed(() => selectedList.value ? listColor(selectedList.value.color) : view.value === 'completed' ? '#10b981' : '#3182f6')
const subtitle = computed(() => {
  if (isNoteBucketPage.value) return `${items.value.length} 条记事，按记录时间倒序`
  if (selectedList.value) return `${selectedList.value.open_count || 0} 件事情正在等你`
  if (view.value === 'today') {
    // 待办页＝今天到第 7 天（用户 2026-10-16），副标题把区间写出来，免得以为只看今天。
    const start = new Date()
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
    const head = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(start)
    const tail = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(end)
    return `${head} – ${tail}`
  }
  if (view.value === 'planned') return '按时间整理好接下来的安排'
  if (view.value === 'completed') return '每一个勾选，都是向前一步'
  return '所有未完成的提醒都在这里'
})
const overdueCount = computed(() => displayItems.value.filter(isOverdue).length)
const emptyTitle = computed(() => view.value === 'completed'
  ? (completedRange.value === 'all' ? '还没有完成记录' : '这个时间段没有记录')
  : view.value === 'today' ? '近 7 天都清空了' : monthScoped.value ? '这个月还没有提醒' : '这里还没有提醒')
const emptyText = computed(() => view.value === 'completed'
  ? (completedRange.value === 'all' ? '完成的提醒会安静地收在这里。' : '换一个时间段看看，或者选「全部」。')
  : '把脑海里惦记的事情记下来，剩下的交给 Reminder。')

const quickDateOpen = ref(false)
const quickDateAnchor = ref<HTMLElement | null>(null)
// 「补记」：选择器里挑了过去的日期时，先弹确认；确认后把开始时间设成
// 历史日期 + 当前时刻、结束时间设成历史日期 23:59，并在备注前加「补记！」。
// 创建时间仍由后端写今天，这里不改。
const quickBackfill = ref(false)
const backfillConfirmOpen = ref(false)
const backfillDate = ref<Date | null>(null)
const backfillPrev = ref<null | {
  due_at: string | null
  start_at: string | null
  end_at: string | null
  notes: string
  preset: string
  dueSource: 'auto' | 'preset' | 'custom'
  backfill: boolean
}>(null)
const backfillMessage = computed(() => {
  const d = backfillDate.value
  if (!d) return ''
  const now = new Date()
  const pad2 = (n: number) => String(n).padStart(2, '0')
  const label = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
  return `这个日期已经过去。补记会把开始时间记为 ${label} ${pad2(now.getHours())}:${pad2(now.getMinutes())}、结束时间记为 ${label} 23:59（创建时间仍是今天），并在备注里加上「补记！」。`
})

// 新建框里那个「任务清单」选择框该默认选谁：
//   - 在某个具体清单页面（/admin/list/:id）→ 跟着当前清单走；
//   - 今天 / 计划 / 全部 / 已完成       → 用后台设置的默认清单。
// 只依赖「路由里的清单」和「后台默认清单」这两个来源，别依赖整个 lists 数组：
// 别人同步过来的实时刷新会重取清单列表，那样会把用户刚手动选的清单冲掉。
const defaultListID = computed(() => navLists.value.find(x => x.is_default)?.id || navLists.value[0]?.id || 0)
const quickTargetListID = computed(() => selectedListID.value || defaultListID.value || 0)
watch([selectedListID, defaultListID], () => {
  quick.list_id = quickTargetListID.value
}, { immediate: true })

// 自己挑具体日期：只取「年月日」，时间统一补到 23:59（与今天/明天/本周末同一口径），
// 然后把预设芯片全灭 —— 选中状态永远只有一个来源，不会「今天 + 某个时间」同时亮。
const quickDatePicked = computed({
  get: () => (quick.due_at ? new Date(quick.due_at) : null),
  set: value => {
    // 没有「清空日期」入口了：选择器回传 null 时保持原值，别把日期意外抹掉
    if (!value) return
    // 手机端「取消」会把打开时的旧值再 emit 一遍；同一天就当作没改 ——
    // 否则「取消」反而把 15:54 改写成 23:59，还把亮着的「今天」熄掉。
    const current = quick.due_at ? new Date(quick.due_at) : null
    if (current
      && current.getFullYear() === value.getFullYear()
      && current.getMonth() === value.getMonth()
      && current.getDate() === value.getDate()) {
      return
    }
    const picked = new Date(value.getFullYear(), value.getMonth(), value.getDate())
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    if (picked.getTime() < today.getTime()) {
      // 历史日期：先别改表单，弹「是否补记内容」；确认后再落开始/结束/备注。
      backfillPrev.value = {
        due_at: quick.due_at ?? null,
        start_at: quick.start_at ?? null,
        end_at: quick.end_at ?? null,
        notes: quick.notes || '',
        preset: preset.value,
        dueSource: quickDueSource.value,
        backfill: quickBackfill.value,
      }
      backfillDate.value = picked
      backfillConfirmOpen.value = true
      return
    }
    // 今天/未来：回到普通「当天 23:59」；如果之前是补记，把补记字段和自动备注清掉。
    quickBackfill.value = false
    quick.start_at = null
    quick.end_at = null
    if ((quick.notes || '').startsWith(BACKFILL_NOTE)) {
      quick.notes = (quick.notes || '').replace(/^补记！\s*/, '')
    }
    const { h, m } = clockParts(DEFAULT_DUE_TIME)
    const d = new Date(value.getFullYear(), value.getMonth(), value.getDate(), h, m, 0, 0)
    quick.due_at = toLocalIso(d)
    preset.value = ''
    quickDueSource.value = 'custom'
  },
})

const BACKFILL_NOTE = '补记！'

function confirmBackfill() {
  const d = backfillDate.value
  if (!d) return
  const now = new Date()
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), now.getHours(), now.getMinutes(), 0, 0)
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 0, 0)
  quick.due_at = toLocalIso(end)
  quick.start_at = toLocalIso(start)
  quick.end_at = toLocalIso(end)
  const notes = (quick.notes || '').trim()
  quick.notes = notes.startsWith(BACKFILL_NOTE) ? notes : `${BACKFILL_NOTE}${notes ? ' ' + notes : ''}`
  preset.value = ''
  quickDueSource.value = 'custom'
  quickBackfill.value = true
  backfillConfirmOpen.value = false
  backfillDate.value = null
  backfillPrev.value = null
}

function cancelBackfill() {
  const p = backfillPrev.value
  if (p) {
    quick.due_at = p.due_at
    quick.start_at = p.start_at
    quick.end_at = p.end_at
    quick.notes = p.notes
    preset.value = p.preset
    quickDueSource.value = p.dueSource
    quickBackfill.value = p.backfill
  }
  backfillConfirmOpen.value = false
  backfillDate.value = null
  backfillPrev.value = null
}

// toLocalIso 序列化为带本地时区偏移的 RFC3339 串（后端 time.Time 只认
// RFC3339），既保住所选墙钟时间又不会因缺时区后缀被拒。
function toLocalIso(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const offsetMinutes = -d.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const absOffset = Math.abs(offsetMinutes)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(absOffset / 60))}:${pad(absOffset % 60)}`
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
function debouncedLoad() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(loadItems, 250)
}

let lastQuickPage = ''
function quickPageKey() {
  return route.name === 'Home' || route.name === 'Planned' ? String(route.name) : ''
}
watch(() => route.fullPath, () => {
  // 切换页面（或换清单 / 换查询参数）时，新建窗口回到**这一页的默认形态**：
  // 桌面端「待办 / 计划」展开，其它页面（以及手机端）收起（见 quickOpenByDefault）。
  quickOpen.value = quickOpenByDefault()
  quickExpanded.value = false
  // 只在「待办 ↔ 计划 ↔ 其它页」之间切换时重置默认值，避免换查询参数把用户正在填的内容冲掉。
  const page = quickPageKey()
  if (page !== lastQuickPage) {
    lastQuickPage = page
    applyQuickDefaults()
  }
  loadRouteData()
  openRequestedEditor()
})

// 日历页点标题会带着 ?edit=<id> 跳过来。这里打开那条提醒的编辑面板，
// 并立刻把参数从地址上抹掉，免得刷新或返回时又弹出一次。
async function openRequestedEditor() {
  const raw = route.query.edit
  const id = Number(Array.isArray(raw) ? raw[0] : raw)
  if (raw === undefined || !Number.isFinite(id) || id <= 0) return
  const rest = { ...route.query }
  delete rest.edit
  router.replace({ path: route.path, query: rest })
  try {
    const res = await getReminder(id)
    if (res.data?.data) editItem(res.data.data)
  } catch {
    showToast('这条提醒已不存在', 'error')
  }
}

async function loadData() {
  loading.value = true
  try {
    const [listRes, channelRes] = await Promise.all([getLists(), getChannelStatuses()])
    lists.value = listRes.data.data || []
    selectableChannels.value = channelRes.data.data || []
    // 快速新建不再提供「通知方式」开关（用户 2026-11-11：「更多」只留备注），
    // 渠道一律按「已绑定且启用」默认全选；想给某一条单独改渠道，到条目的编辑面板里改。
    quick.channels = selectableChannels.value
      .filter(channel => channel.channel === 'inapp' || (channel.bound && channel.status === 'active'))
      .map(channel => channel.channel)
    if (!quick.channels.length) quick.channels = ['inapp']
    // 清单选择框的默认值由 quickTargetListID 的 watcher 统一负责（进具体清单跟随、其余用后台默认）
    // 「全部」页要按月翻：每次（含首屏 onMounted → loadData 这条路径）先拿一次可用月份范围，
    // 否则首屏进来 monthRange 是空的、两个箭头都置灰（翻月点击无效）。
    if (view.value === 'all') await loadMonthRange()
    await loadItems()
    // 数据到位后再定位一次（从首页看板点进来时，高亮的那条此刻才在 DOM 里）
    applyHighlightFromRoute()
  } catch (err: any) {
    showToast(err.response?.data?.message || '读取提醒失败', 'error')
  } finally {
    loading.value = false
  }
}
async function loadRouteData() {
  loading.value = true
  try {
    if (selectedListID.value && !lists.value.some(list => list.id === selectedListID.value)) {
      await loadData()
      return
    }
    // 信用卡账单页只有卡片：这一页不需要（也不该）拉提醒列表。
    if (isCardBucketPage.value) return
    // 需要按「月」看的视图先拿一次可用月份范围（只在两端之间可翻）。
    if (monthScoped.value) await loadMonthRange()
    await loadItems()
  } catch (err: any) {
    showToast(err.response?.data?.message || '读取提醒失败', 'error')
  } finally {
    loading.value = false
  }
}
async function loadItems() {
  // 信用卡账单页不显示提醒列表；卡片面板自己会去拉卡片与本周待还。
  if (isCardBucketPage.value) return
  // 历史卡片与列表并行取；非按月页面（记事本/已完成等）会在这里同步清空。
  const historyTask = loadHistoryOverdue()
  if (view.value === 'completed') {
    const res = await getCompletedHistory({
      range: completedRange.value,
      from: completedRange.value === 'custom' ? customFrom.value || undefined : undefined,
      to: completedRange.value === 'custom' ? customTo.value || undefined : undefined,
      // 已完成页自己带清单筛选；进具体清单时（列表页）仍有 selectedListID 兜底
      list_ids: listIdsParam(completedListFilter.value),
      list_id: completedListFilter.value.length ? undefined : selectedListID.value,
      q: search.value || undefined,
    })
    // 接口返回 { items, span }：span 是后端算出来的实际区间，直接显示出来，
    // 免得「这个时间段到底是哪几天」只能靠猜（用户核对条数时最需要它）。
    const payload = res.data.data || {}
    completedItems.value = payload.items || []
    completedSpan.value = payload.span?.label || ''
    return
  }
  const res = await getReminders({
    view: view.value,
    list_id: selectedListID.value,
    q: search.value || undefined,
    // 今天页与计划页固定只看未完成（开关已经取消）；「全部」页才跟随 未完成/全部；
    // 记事本页固定看全部——记事创建即完成，不开「全部」的话这一页会永远是空的。
    status: isNoteBucketPage.value
      ? 'all'
      : view.value !== 'all' ? undefined : (showCompleted.value ? 'all' : undefined),
    // 时间窗口二选一：普通视图按 month 翻月；「全部」页选了其它范围时用 from/to。
    // 记事本页不带时间窗口（记的是流水账，不该被月份藏起来）。
    month: monthScoped.value ? monthCursor.value : undefined,
    from: dateWindow.value.from,
    to: dateWindow.value.to,
    // 记事本按生效时间倒序（记事没有 due_at，默认排序会把它们甩到最后）。
    sort: isNoteBucketPage.value ? 'created_desc' : undefined,
  })
  items.value = res.data.data || []
  void loadCycleDue()
  await historyTask
}
// 导出对话框：选清单（默认全选，含信用卡/记事本系统栏目）与列（默认全选）。
// 导出永远是**所有数据**：不带页面上的月份与时间范围（用户要求）。
const exportOpen = ref(false)
const exporting = ref(false)
async function runExport(payload: { lists: number[]; columns: string[] }) {
  if (exporting.value) return
  exporting.value = true
  const completed = view.value === 'completed'
  try {
    const res = await exportReminders({
      scope: completed ? 'completed' : 'active',
      view: completed ? undefined : view.value,
      range: completed ? completedRange.value : undefined,
      from: completed && completedRange.value === 'custom' ? customFrom.value || undefined : undefined,
      to: completed && completedRange.value === 'custom' ? customTo.value || undefined : undefined,
      // 清单筛选来自对话框（默认全选；空数组不会发生——确定键在未选时禁用）。
      lists: listIdsParam(payload.lists),
      columns: payload.columns.join(','),
      q: search.value || undefined,
      // 「未完成 / 全部」开关不是时间范围，导出仍跟随它：这是列表页既有的口径，
      // 旧用例（verify-040）与界面「导出所见即所得」都依赖它。
      status: !completed && view.value === 'all' && showCompleted.value ? 'all' : undefined,
    })
    const filename = completed ? 'completed-list.csv' : 'task-list.csv'
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    window.URL.revokeObjectURL(url)
    showToast(`已导出 ${filename}`, 'success')
  } catch (err: any) {
    showToast(err?.response?.data?.message || '导出失败', 'error')
  } finally {
    exporting.value = false
  }
}
async function submitQuick() {
  if (!quick.title?.trim() || saving.value) return
  // 计划页必须有开始时间：计划任务就是「有预设」的任务，没有时间就没有预设可言。
  if (isPlanned.value && !quick.start_at) {
    planStartOpen.value = true
    showToast('请先选择开始时间', 'error')
    return
  }
  saving.value = true
  try {
    // 没设日期的提醒不会出现在按到期时间过滤的「今天 / 计划」视图里：留在原地
    // 重新拉取会让用户以为没保存成功（接口 200、列表却毫无变化），所以切到
    // 「全部」并说明原因；已经在「全部 / 清单」里时行为不变。
    // 记事一律进「记事本」固定栏目（后端 createReminder 归一），所以单独说明去处，
    // 并且保持「记事」模式不变，方便连着记好几条。
    const isNote = quick.kind === 'note'
    const planned = isPlanned.value
    // 提交前按**当前时刻**校正「自动填的日期」：新建卡片可能已经挂了很久，
    // 打开那一刻算出来的到期/开始时间早就过去了；不重算会误报
    // 「结束时间不能早于现在」（用户 2026-11-13 报的 bug）。
    if (planned) {
      if (quickStartSource.value === 'auto') {
        const fresh = defaultQuickDue()
        if (quick.start_at && quick.end_at) {
          // 结束时间跟着平移，保住用户选的周期长度（本来就没结束时间就仍是单点）
          const delta = new Date(fresh).getTime() - new Date(quick.start_at).getTime()
          if (delta > 0) quick.end_at = toLocalIso(new Date(new Date(quick.end_at).getTime() + delta))
        }
        quick.start_at = fresh
      }
    } else if (!isNote) {
      if (quickDueSource.value === 'auto') {
        quick.due_at = defaultQuickDue()
      } else if (quickDueSource.value === 'preset' && preset.value) {
        // 芯片是**相对日期**：午夜之后「今天」就该是新的今天，提交时重算一次。
        quick.due_at = presetDue(preset.value)
      }
    }
    // 计划页：只用时间段（结束留空＝单点），due_at 由后端按开始时间归位。
    // 非计划页：日期只有「自动默认 / 芯片 / 自己挑」三种来源，状里没有日期时按今天兜底
    // —— 否则会存出「无日期」的任务：保存成功、今天页里却找不到（用户报过的那个 bug）。
    // 记事由后端统一清空日期，这里给不给都不影响。
    const fallbackDue = quick.due_at || defaultQuickDue()
    const payload: SaveReminderInput = planned
      ? { ...quick, kind: 'task', title: quick.title.trim(), due_at: null, end_at: quick.end_at || null }
      : { ...quick, title: quick.title.trim(), due_at: isNote ? null : fallbackDue }
    if (!isNote) {
      const startMs = payload.start_at ? new Date(payload.start_at).getTime() : (payload.due_at ? new Date(payload.due_at).getTime() : 0)
      if (payload.end_at && payload.start_at && new Date(payload.end_at).getTime() <= startMs) {
        saving.value = false
        showToast('结束时间要晚于开始时间', 'error')
        return
      }
      // 报错要说准是哪一格：只有结束时间才叫「结束时间」，单点任务的是「到期时间」。
      const endMs = payload.end_at ? new Date(payload.end_at).getTime() : 0
      const dueMs = payload.due_at ? new Date(payload.due_at).getTime() : 0
      // 补记是明确允许过去的：跳过「不能早于现在」的普通校验。
      if (!quickBackfill.value) {
        if (endMs && endMs < Date.now() - 60_000) {
          saving.value = false
          showToast('结束时间不能早于现在', 'error')
          return
        }
        if (!payload.end_at && dueMs && dueMs < Date.now() - 60_000) {
          saving.value = false
          showToast('到期时间不能早于现在', 'error')
          return
        }
      }
    }
    await createReminder(payload)
    Object.assign(quick, blankInput(), {
      kind: isNote ? 'note' : 'task',
      list_id: quickTargetListID.value,
      // 计划页：开始时间回到当前时刻、结束留空；待办页：到期回到「今天当前时间」
      due_at: planned ? null : defaultQuickDue(),
      start_at: planned ? defaultQuickDue() : null,
      end_at: null,
    })
    // 任务周期跟着复位（下一条重新选开始时间时按默认 1 天算）
    planPeriod.value = 'days'
    planDays.value = 1
    // 归位到「今天」：新建提醒默认带当天「过期时间」，芯片状态也要跟着点亮。
    // 保存后回到这一页的默认形态：桌面端「待办 / 计划」继续展开（用户 2026-11-11：
    // 「不要折叠」，方便连着建几条）；手机端与其它页面仍按原来的「提交后自动收起」
    // （用户 2026-10-11 要求，小屏常驻表单会顶掉列表）。
    preset.value = isNote || planned ? '' : 'today'
    quickDueSource.value = 'auto'
    quickStartSource.value = 'auto'
    quickBackfill.value = false
    quickExpanded.value = false
    quickNotesOpen.value = false
    quickOpen.value = quickOpenByDefault()
    if (isNote) {
      // 记事本页要立刻把新记的这条显示出来（其它视图它本来就不出现）。
      await loadItems()
      showToast('记事已保存到「随手记事本」')
    } else {
      await loadItems()
      showToast(planned ? '计划任务已添加' : '提醒已添加')
    }
    changed()
  } catch (err: any) {
    showToast(err.response?.data?.message || '添加失败', 'error')
  } finally {
    saving.value = false
    quickInput.value?.focus()
  }
}
// 任务 / 记事 切换。记事没有排期，切过去时把已经填好的日期、重复、优先级等
// 一并清掉，免得界面上留下选不了也删不掉的残留值；后端保存时还会再清一次。
function setQuickKind(kind: ReminderKind) {
  quick.kind = kind
  // 备注面板只在记事模式有意义：切走就收起，切回来也是收起态（用户要求默认收起）
  quickNotesOpen.value = false
  if (kind === 'note') {
    quick.due_at = null
    quick.priority = 0
    quick.repeat_rule = 'none'
    quick.calendar = 'solar'
    quick.repeat_notify_minutes = 0
    preset.value = ''
    quickExpanded.value = false
  } else {
    // 记事 → 任务：切到记事时日期被清空了，切回来得补一个默认的「今天」，
    // 否则芯片一个都不亮（提交虽然会按今天兜底，但界面上看起来像没选日期）。
    if (!quick.due_at && !quick.start_at && !isPlanned.value) {
      quick.due_at = defaultQuickDue()
      preset.value = 'today'
      quickDueSource.value = 'auto'
    }
    if (isNoteBucketPage.value) {
      // 记事本页的目标清单是栏目本身（不在下拉的普通清单里）；改成任务时要挪回
      // 默认清单，否则下拉框显示不出选中项。
      quick.list_id = defaultListID.value
    }
  }
}
// 记事本页快速新建默认就是「记事」：这一页做的主要是记一笔。离开时恢复「任务」。
watch(isNoteBucketPage, (on) => {
  if (on) setQuickKind('note')
  // 这里必须走 setQuickKind：直接 `quick.kind = 'task'` 会把日期留在 null，
  // 从一个清单页跳到另一个清单页时 applyQuickDefaults 不会跑，芯片就一个都不亮。
  else if (quick.kind === 'note') setQuickKind('task')
}, { immediate: true })
// 已完成页的时间段选项。「全部」放第一个并作为默认，这样角标数字和列表条数
// 从一开始就是一致的；其余按时间由近到远排；自定义需要选完起止日期再点查询。
const rangeOptions: { value: CompletedRangeOption; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'today', label: '今天' },
  { value: 'yesterday', label: '昨天' },
  { value: 'week', label: '本周' },
  { value: 'lastweek', label: '上周' },
  { value: 'month', label: '本月' },
  { value: 'lastmonth', label: '上月' },
  { value: 'year', label: '今年' },
  { value: 'custom', label: '自定义' },
]
function setCompletedRange(option: CompletedRangeOption) {
  completedRange.value = option
  if (option !== 'custom') loadItems()
}
// 完成记录显示到分钟即可，且不显示「今天/明天」这类相对说法——它描述的是过去。
function formatCompletedAt(value: string | null | undefined) {
  if (!value) return ''
  return formatFullDue(value)
}
type CompletionSpanEntry = {
  start_at?: string | null
  end_at?: string | null
  due_at?: string | null
  scheduled_for?: string | null
  created_at?: string | null
  completed_at?: string | null
}
/**
 * 「完成时段」的原始数据；缺任一端或时间非法时返回 null，那一行不显示。
 * 时间段任务按开始日期 00:00 到实际完成时间（提交时间）展示，总时长也按这个算
 * （用户 2026-12-27 截图：12月22日 00:00 – 12月26日 18:44，共几天几小时）；
 * 完成时间早于开始日期时退回原来的结束日期 23:59，避免出现倒挂时段；
 * 非当天任务（例如明天）按任务所在日期 00:00–23:59 展示；
 * 当天任务仍从计划开始时间（没有就用录入时间）算到实际完成时间。
 * 开始时间晚于完成时间（比如提前完成）时退回录入时间，避免出现未来起点。
 */
function completionSpanInfo(entry: CompletionSpanEntry) {
  if (entry.start_at && entry.end_at) {
    const startDate = new Date(entry.start_at)
    const endDate = new Date(entry.end_at)
    if (!Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime())) {
      const start = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 0, 0, 0, 0)
      const completed = entry.completed_at ? new Date(entry.completed_at) : null
      if (completed && !Number.isNaN(completed.getTime()) && completed.getTime() >= start.getTime()) {
        return { start, end: completed, span: completed.getTime() - start.getTime() }
      }
      const end = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate(), 23, 59, 0, 0)
      return { start, end, span: Math.max(0, end.getTime() - start.getTime()) }
    }
  }
  // 非当天任务：按任务原定日期展示整天，不拿录入/完成时刻凑时长。
  const scheduledAt = entry.scheduled_for || entry.due_at || entry.start_at
  if (scheduledAt) {
    const scheduled = new Date(scheduledAt)
    const today = new Date()
    if (!Number.isNaN(scheduled.getTime())
      && (scheduled.getFullYear() !== today.getFullYear()
        || scheduled.getMonth() !== today.getMonth()
        || scheduled.getDate() !== today.getDate())) {
      const start = new Date(scheduled.getFullYear(), scheduled.getMonth(), scheduled.getDate(), 0, 0, 0, 0)
      const end = new Date(scheduled.getFullYear(), scheduled.getMonth(), scheduled.getDate(), 23, 59, 0, 0)
      return { start, end, span: Math.max(0, end.getTime() - start.getTime()) }
    }
  }
  if (!entry.completed_at) return null
  const end = new Date(entry.completed_at)
  if (Number.isNaN(end.getTime())) return null
  let start: Date | null = null
  if (entry.start_at) {
    const planned = new Date(entry.start_at)
    if (!Number.isNaN(planned.getTime()) && planned.getTime() <= end.getTime()) start = planned
  }
  if (!start && entry.created_at) {
    const created = new Date(entry.created_at)
    if (!Number.isNaN(created.getTime())) start = created
  }
  if (!start) return null
  // 同步过来的数据可能有时钟差：结束早于开始时按 0 算，不显示负数。
  return { start, end, span: Math.max(0, end.getTime() - start.getTime()) }
}
/** 起止时间：时间段按开始日期 00:00 → 实际完成；非当天任务按日期 00:00–23:59；普通当天任务按计划开始（或录入）→ 完成。 */
function completionSpanRange(entry: CompletionSpanEntry) {
  const info = completionSpanInfo(entry)
  return info ? `${formatSpanStamp(info.start)} – ${formatSpanStamp(info.end)}` : ''
}
/** 总时长单独拿出来，模板里用明亮色显示，和起止时间区分开。 */
function completionSpanDuration(entry: CompletionSpanEntry) {
  const info = completionSpanInfo(entry)
  return info ? `共 ${formatSpanDuration(info.span)}` : ''
}
/** 时段两端：同年不写年份，跨年才补上，避免一行太长。 */
function formatSpanStamp(d: Date) {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = d.getFullYear() === now.getFullYear()
    ? `${d.getMonth() + 1}月${d.getDate()}日`
    : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
  return `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** 总时长按「天 / 小时 / 分钟」给到能看懂的最大两级；不足一分钟单独说。 */
function formatSpanDuration(ms: number) {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 1) return '不足 1 分钟'
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  if (days) return hours ? `${days} 天 ${hours} 小时` : `${days} 天`
  if (hours) return mins ? `${hours} 小时 ${mins} 分钟` : `${hours} 小时`
  return `${mins} 分钟`
}
async function openCompletedEntry(entry: CompletedItem) {
  if (!entry.reminder_exists) return
  try {
    const res = await getReminder(entry.reminder_id)
    if (res.data?.data) editItem(res.data.data)
  } catch (err: any) {
    showToast(err.response?.data?.message || '这条提醒已不存在', 'error')
  }
}
function removeCompleted(entry: CompletedItem) {
  if (!entry.reminder_exists) return
  removeItem({ id: entry.reminder_id, title: entry.title })
}
// 「撤销完成」：用户 2026-11-09 误点了一条未结束的提醒，想在已完成里一键撤回。
// 能不能撤由后端算（记事、信用卡还款记录、同一条提醒较早的完成都不行），
// 前端只认 entry.undoable，避免按钮点了才报错。
function canUndoCompleted(entry: CompletedItem) {
  return !!entry.undoable && entry.reminder_exists && entry.kind !== 'note'
}
async function undoCompleted(entry: CompletedItem) {
  if (!canUndoCompleted(entry)) return
  try {
    // 两种来源两条路：一次性任务清 completed_at，重复提醒删那一次完成并退回排期。
    if (entry.source === 'history') await retractCompletion(entry.id)
    else await restoreReminder(entry.reminder_id)
    await loadItems()
    changed()
    showToast('已撤销完成，提醒恢复为未完成')
  } catch (err: any) {
    showToast(err.response?.data?.message || '撤销失败', 'error')
  }
}
// 「今天 / 明天 / 本周末」是**选中**语义，不是开关：再点一次不该把日期清掉。
//
// 0.15.4 上线当天踩到的真 bug：这三个芯片原来是 toggle，用户在「今天」页点了
// 已经亮着的「今天」，`due_at` 被清成 null，任务就存成「无日期」——今天页里
// 找不到，去「全部」看只显示「无日期」。用户报的正是这一条。
// 芯片永远只负责选中（用户 2026-11-13 把「清空」按钮撤掉了）。
/** 「今天 / 明天 / 本周末」对应的到期时刻（当天 23:59）。提交时也会用它重算一次。 */
function presetDue(kind: string): string {
  const d = new Date()
  d.setSeconds(0, 0)
  if (kind === 'tomorrow') d.setDate(d.getDate() + 1)
  if (kind === 'weekend') { const add = (6 - d.getDay() + 7) % 7 || 7; d.setDate(d.getDate() + add) }
  // 所有芯片的时间一律 23:59（用户 2026-10-13；原来今天＝20:00、明天/本周末＝09:00）
  const { h, m } = clockParts(DEFAULT_DUE_TIME)
  d.setHours(h, m, 0, 0)
  return toLocalIso(d)
}
function setPreset(kind: string) {
  preset.value = kind
  quickDueSource.value = 'preset'
  quick.due_at = presetDue(kind)
}
// 「按农历循环」的快速新建入口已于 2026-11-11 撤掉（「更多」只留备注），
// 这里只保留回退：重复规则不是每月/每年时，把残留的 lunar 拉回公历，
// 避免旧草稿带着 lunar + 每天 这种组合被后端拒绝。
watch(() => quick.repeat_rule, rule => {
  if (rule !== 'monthly' && rule !== 'yearly') quick.calendar = 'solar'
})

// 单击任务先弹只读查看页；双击直接进编辑器。单击延迟用于区分双击。
const viewItem = ref<CalendarItem | null>(null)
let itemClickTimer: ReturnType<typeof setTimeout> | null = null
function toViewItem(item: ReminderItem): CalendarItem {
  return {
    id: item.id,
    title: item.title,
    color: item.color,
    list_id: item.list_id,
    list_name: item.list_name,
    list_color: item.list_color,
    list_text_color: item.list_text_color,
    list_icon: iconOfItem(item),
    due_at: item.due_at || '',
    due_date: String(item.due_at || '').slice(0, 10),
    start_at: item.start_at,
    end_at: item.end_at,
    all_day: item.all_day,
    completed: !!item.completed_at,
    kind: item.kind,
    priority: item.priority,
    repeat_rule: item.repeat_rule,
    notes: item.notes,
    completed_at: item.completed_at,
  }
}
function onItemClick(item: ReminderItem, event: MouseEvent) {
  // 双击的第二次 click 不排查看页，交给 dblclick 直接开编辑器。
  if (event.detail > 1) return
  if (itemClickTimer) clearTimeout(itemClickTimer)
  itemClickTimer = setTimeout(() => {
    itemClickTimer = null
    viewItem.value = toViewItem(item)
  }, 220)
}
function onItemDoubleClick(item: ReminderItem) {
  if (itemClickTimer) {
    clearTimeout(itemClickTimer)
    itemClickTimer = null
  }
  viewItem.value = null
  editItem(item)
}
function editFromView() {
  if (!viewItem.value) return
  const id = viewItem.value.id
  viewItem.value = null
  editingId.value = id
  editorOpen.value = true
}
function editItem(item: ReminderItem) {
  editingId.value = item.id
  editorOpen.value = true
}
// ReminderEditor 保存成功后回调：刷新列表并通知其它视图。
async function onEditorSaved() {
  await loadItems()
  changed()
  showToast('提醒已保存')
}
/** 编辑弹窗里直接删除（用户 2026-10-13 加）：刷新列表并提示。 */
async function onEditorDeleted() {
  await loadItems()
  changed()
  showToast('提醒已删除')
}
// 完成备注弹窗的状态（用户 2026-11-12）：点圆扣 → 记下要完成的这条 → 弹窗。
// 取消只是关窗，什么都不发；确定才真的调完成接口（备注可留空）。
const completeVisible = ref(false)
const completeTarget = ref<ReminderItem | null>(null)
const completing = ref(false)

function toggleComplete(item: ReminderItem) {
  // 记事默认就是完成，没有「完成 / 恢复」这回事：恢复会把它变成一个没有
  // 日期的未完成任务。要改类型请用编辑器里的「类型」切换。
  if (item.kind === 'note') return
  if (item.completed_at) {
    // 「恢复提醒」是反向操作，不写备注，保持原来的一键恢复。
    void restoreCompleted(item)
    return
  }
  completeTarget.value = item
  completeVisible.value = true
}

async function restoreCompleted(item: ReminderItem) {
  try {
    await restoreReminder(item.id)
    await loadItems()
    changed()
    showToast('已恢复提醒')
  } catch (err: any) { showToast(err.response?.data?.message || '操作失败', 'error') }
}

/** 弹窗里点「确定」：带备注完成。空备注也照样完成（用户要求）。 */
async function confirmComplete(note: string) {
  const item = completeTarget.value
  if (!item || completing.value) return
  completing.value = true
  try {
    await completeReminder(item.id, note)
    completeVisible.value = false
    await loadItems()
    changed()
    showToast(item.repeat_rule !== 'none' ? '已完成，下一次提醒已安排' : '做得好，已完成')
  } catch (err: any) {
    showToast(err.response?.data?.message || '操作失败', 'error')
  } finally {
    completing.value = false
  }
}
// 删除确认走应用内浮层（见 ConfirmDialog）：原生 confirm 在飞牛 App 的网页
// 视图里是系统级弹窗，与应用样式割裂，手机端也容易被当成浏览器提示忽略。
const removeVisible = ref(false)
// 只用到 id 和标题，这样已完成页的历史记录也能复用同一个删除确认浮层。
const removeTarget = ref<{ id: number; title: string } | null>(null)
const removeLoading = ref(false)

function removeItem(item: { id: number; title: string }) {
  removeTarget.value = item
  removeVisible.value = true
}

async function confirmRemove() {
  const item = removeTarget.value
  if (!item) return
  removeLoading.value = true
  try {
    await deleteReminder(item.id)
    await loadItems()
    changed()
    showToast('提醒已删除')
    removeVisible.value = false
    removeTarget.value = null
  } catch (err: any) {
    showToast(err.response?.data?.message || '删除失败', 'error')
  } finally { removeLoading.value = false }
}
async function snooze(item: ReminderItem, minutes: number) {
  const until = new Date(Date.now() + minutes * 60_000)
  try {
    await snoozeReminder(item.id, until.toISOString())
    await loadItems()
    changed()
    showToast(`已稍后 ${minutes} 分钟提醒`)
  } catch (err: any) { showToast(err.response?.data?.message || '设置稍后提醒失败', 'error') }
}
// 展开新建窗口并把光标放进去。侧栏「新建提醒」、手机悬浮 +、快捷键 N、
// 列表空状态那个「添加第一条提醒」都走这里（MainLayout 派发 open-quick-reminder 事件）。
//
// 「全部」页没有新建入口（用户要求），从那里点新建就先去「今天」页 ——
// 注意顺序：先 await 导航，再置 quickOpen —— 否则会被 route.fullPath 的
// watcher（切页收起）盖掉，出现「跳过去了却没展开」。
async function expandQuickAdd() {
  if (isAllPage.value) await router.push({ name: 'Home' })
  quickExpanded.value = false
  quickOpen.value = true
  await nextTick()
  quickInput.value?.focus()
  quickInput.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
function collapseQuickAdd() {
  quickOpen.value = false
  quickExpanded.value = false
}
// 「更多」展开：手机键盘打开时视口只有一半高，面板会落在键盘下面，看起来像「点了没反应」
// （用户 2026-11-11 报的就是这个）。先收起键盘，再把面板滚进可见区域。
async function toggleQuickMore() {
  quickExpanded.value = !quickExpanded.value
  if (!quickExpanded.value) {
    // 手机版日期选择器在「更多」面板里；面板收起时把选择器一起关掉，
    // 避免下次展开时凭空又弹出来。
    if (isNarrow.value) quickDateOpen.value = false
    return
  }
  if (isNarrow.value) (document.activeElement as HTMLElement | null)?.blur?.()
  await nextTick()
  document.querySelector('[data-quick-panel]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}
/** 逾期判定用的「生效时间」：稍后提醒优先；**有时间段的任务看最后一天**（用户要求：
    「计时最后一天遵守后台偏好设置的过期时间」—— 3 天期的任务要到第 3 天过完、
    再加上宽限时间才算逾期）；其余看到期时间。
    记事没有排期，永远不算逾期；已完成的也不算。
    逾期分组卡片与行上的「已逾期」标记共用这一个函数，避免两处口径跑偏。 */
// 逾期判定的口径统一放在 utils/overdue.ts（首页看板用的是同一份，抄一份迟早跑偏）：
// 生效时间不看 snoozed_until、按「逾期提醒时间」当天算、再加宽限分钟。
function overdueStamp(item: ReminderItem): number | null {
  return overdueStampShared(item)
}
function isOverdue(item: ReminderItem) {
  // 过了「宽限时间」才算逾期：默认时间就是当前时刻，不留余量的话新建即逾期
  return isOverdueShared(item, {
    cutoff: overdueTimeParts.value,
    graceMinutes: overdueGraceMinutes.value,
    now: clockNow.value,
  })
}
// 日期按钮用完整格式：选中后能直接核对年月日时分，避免跨年日期歧义。
function formatFullDue(value: string | null | undefined) {
  if (!value) return ''
  const d = new Date(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** 列表行的备注时间线：新建备注 + 完成备注（循环任务会带上历次完成备注）。 */
function noteTimelineOf(item: ReminderItem) {
  return buildNoteTimeline(item)
}
/** 已完成页一行的时间线：条目的新建备注 + 这一次的完成备注。 */
function completedEntryTimeline(entry: CompletedItem) {
  return buildNoteTimeline({
    notes: entry.notes,
    created_at: entry.created_at,
    completed_at: entry.completed_at,
    completed_note: entry.note,
  })
}

/** 只要「年/月/日」，给新建卡片那个日期芯片用（用户 2026-11-12：不要时间）。 */
function formatDayOnly(value: string | null | undefined) {
  if (!value) return ''
  const d = new Date(value)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}
function formatDue(value: string | null | undefined) {
  if (!value) return ''
  const d = new Date(value)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1)
  const day = sameDay ? '今天' : d.toDateString() === tomorrow.toDateString() ? '明天' : new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(d)
  return `${day} ${d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}`
}
/** 待办卡片的信息行要能看出「创建 → 结束」，但创建时间只读、只在列表展示；
    计划页的循环项目不显示创建时间，已完成卡片沿用原来的完成时段文案。 */
function showCreatedRange(item: ReminderItem): boolean {
  if (isPlanned.value || (item.repeat_rule || 'none') !== 'none' || item.cycle_index || item.kind !== 'task' || item.completed_at || !item.created_at) return false
  const end = item.end_at || item.due_at
  if (!end) return false
  // 历史数据里有用过期时间补建的任务，created_at 会晚于结束时间；这种卡片不再显示「创建 – 结束」。
  return new Date(item.created_at).getTime() < new Date(end).getTime()
}

function createdRangeLabel(item: ReminderItem): string {
  const created = formatDue(item.created_at)
  const end = item.end_at ? formatDue(item.end_at) : dueLabel(item)
  return `创建 ${created} – ${end}`
}

/** 列表行里的时间：记事显示**记录时间**，有计划时间段就显示「开始 – 结束」，
    否则沿用原来的相对日期。
    记事没有到期时间，原来一律显示「无日期」——记事本里每条都看不出是哪天记的
    （用户要求补上）。记事创建即完成，completed_at 就是它的记录时刻。 */
function dueLabel(item: ReminderItem) {
  if (item.kind === 'note') {
    const stamp = item.completed_at || item.created_at
    return stamp ? `记于 ${formatDue(stamp)}` : '无日期'
  }
  if (item.start_at) {
    // 稍后提醒不改展示时间（用户 2026-10-14），行里始终显示原来的排期
    const startText = formatDue(item.start_at)
    if (!item.end_at) return startText
    const sameDay = new Date(item.start_at).toDateString() === new Date(item.end_at).toDateString()
    const endText = sameDay
      ? new Date(item.end_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
      : formatDue(item.end_at)
    return `${startText} – ${endText}`
  }
  return item.due_at ? formatDue(item.due_at) : '无日期'
}

/** 一条提醒「算哪一天」：有计划时间段看开始时间，否则看到期时间；记事看记录时间。
    都取不到就归到「无日期」那一组（永远排在最后）。 */
function dayKeyOf(item: ReminderItem): string {
  const stamp = item.kind === 'note'
    ? (item.completed_at || item.created_at)
    : (item.start_at || item.due_at)
  if (!stamp) return 'undated'
  const d = new Date(stamp)
  if (Number.isNaN(d.getTime())) return 'undated'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
function dayLabelOf(key: string): { label: string; weekday: string } {
  if (key === 'undated') return { label: '无日期', weekday: '' }
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const now = new Date()
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((midnight(date) - midnight(now)) / 86400000)
  // 待办页是「今天到第 7 天」这一段（用户 2026-10-16），所以近三天用口语词标出来。
  const relative = diffDays === 0 ? '今天' : diffDays === 1 ? '明天' : diffDays === 2 ? '后天' : diffDays === -1 ? '昨天' : ''
  const base = y === now.getFullYear() ? `${m}月${d}日` : `${y}年${m}月${d}日`
  return { label: relative ? `${relative} · ${base}` : base, weekday: WEEKDAY_CN[date.getDay()] }
}

/** 按天分组：同一天的条目放进同一张卡片（用户要求：「同一天的放同一个卡片」）。
    组与组之间沿用 items 的既有顺序（接口已按各视图的口径排好），只分组、不重排；
    但**卡片内部**把已完成的排到后面 —— 「先看没做完的」这条规矩在分卡片之后落在
    每张卡片里（跨卡片不再保证：昨天已完成的条目本来就排在今天之前）。

    另外（用户 2026-10-09 追加要求）：**逾期未完成的**不再按各自的日期散在各处，
    统一收进最前面那张「已逾期」卡片 —— 一眼先看到欠着的事，再按天看后面的安排。 */
const dayGroups = computed(() => {
  const groups: { key: string; label: string; weekday: string; items: ReminderItem[] }[] = []
  const byKey = new Map<string, (typeof groups)[number]>()
  const overdue: (typeof groups)[number] = { key: 'overdue', label: '已逾期', weekday: '', items: [] }
  // 逾期的判断与行里的「已逾期」标记同一套口径（overdueStamp）。
  for (const item of displayItems.value) {
    if (isOverdue(item)) {
      overdue.items.push(item)
      continue
    }
    const key = dayKeyOf(item)
    let group = byKey.get(key)
    if (!group) {
      group = { key, ...dayLabelOf(key), items: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.items.push(item)
  }
  const dated = groups.filter(g => g.key !== 'undated')
  const undated = groups.filter(g => g.key === 'undated')
  // 倒序：日期卡片整体倒过来（最远的日期在最上面）；「无日期」仍然收尾（见 listSortDir 的说明）。
  // 记事本栏目不参与：它按「新在前」排（接口 created_desc），那是它自己的规矩不是到期时间。
  const desc = listSortDir.value === 'desc' && !isNoteBucketPage.value
  const ordered = [...(desc ? [...dated].reverse() : dated), ...undated]
  const seq = (rows: ReminderItem[]) => (desc ? [...rows].reverse() : rows)
  for (const group of ordered) {
    const open = group.items.filter((i) => !i.completed_at)
    const done = group.items.filter((i) => !!i.completed_at)
    // 卡片内部：没做完的仍然在前；同一段里按到期时间，倒序时反向。
    group.items = [...seq(open), ...seq(done)]
  }
  overdue.items = overdue.items.sort((a, b) => (overdueStamp(a) || 0) - (overdueStamp(b) || 0))
  // 「已逾期」卡片永远第一；卡片内部在倒序时也反过来（最近逾期的在前）。
  if (desc) overdue.items = [...overdue.items].reverse()
  // 逾期排第一（没有逾期条目时这张卡片不出现），「无日期」永远排最后。
  return overdue.items.length ? [overdue, ...ordered] : ordered
})
function channelName(ch: ReminderChannel) { return ({ inapp: '站内', email: '邮件', sms: '短信', feishu: '飞书', qq: 'QQ', dingtalk: '钉钉' } as Record<string, string>)[ch] || ch }
function ruleLabel(rule: string) { return ({ daily: '每天', weekly: '每周', monthly: '每月', yearly: '每年' } as Record<string, string>)[rule] || '循环' }

/** 循环徽标：年度循环写清「农历9月17日 每年 / 公历10月13日 每年」，其余沿用原口径。 */
function repeatBadge(item: ReminderItem) {
  const suffix = ruleLabel(item.repeat_rule)
  if (item.repeat_rule === 'yearly') {
    if (item.calendar === 'lunar' && item.lunar_anchor) {
      const [month, day] = String(item.lunar_anchor).split(':').map(Number)
      if (month && day) return `农历${month < 0 ? '闰' : ''}${Math.abs(month)}月${day}日 ${suffix}`
    }
    if (item.calendar !== 'lunar' && item.due_at) {
      const due = new Date(item.due_at)
      if (!Number.isNaN(due.getTime())) return `公历${due.getFullYear()}年${due.getMonth() + 1}月${due.getDate()}日 ${suffix}`
    }
  }
  return item.calendar === 'lunar' ? `农历${suffix}` : suffix
}
// 清单色表在 utils/list-colors.ts（侧栏/筛选/标题/日历共用一份，改一处不会走样）。
function listColor(color: string) { return listColorHex(color) }

// 条目接口不带 list_icon（只有清单接口有），记事行前面那个图标就从已加载的清单里查一份。
const listIcons = computed<Record<number, string>>(() => {
  const map: Record<number, string> = {}
  for (const l of lists.value) map[l.id] = l.icon || 'list'
  return map
})
function iconOfItem(item: ReminderItem) { return isCourseNote(item) ? 'timetable' : (listIcons.value[item.list_id] || 'list') }

// 快速新建里那个清单下拉当前选中项的色名（色点跟清单同色）
const quickListColor = computed(() => navLists.value.find((l) => l.id === quick.list_id)?.color || 'blue')
function changed() { window.dispatchEvent(new CustomEvent('reminder-data-changed')) }
function showToast(message: string, type: 'success' | 'error' = 'success') { toast.message = ''; setTimeout(() => Object.assign(toast, { message, type }), 0) }

let clockTimer: ReturnType<typeof setInterval> | undefined
function refreshRealtimeData() {
  clockNow.value = Date.now()
  void loadItems()
}

// 管理员/用户在偏好里把「信用卡账单」或「记事本」栏目关掉后，还停在那一页的窗口
// 要送回「今天」。
watch([selectedList, () => authStore.creditCardEnabled, () => authStore.notebookEnabled], () => {
  const template = selectedList.value?.template
  if (template === 'credit_card' && !authStore.creditCardEnabled) {
    void router.replace('/admin')
  }
  if (template === 'notebook' && !authStore.notebookEnabled) {
    void router.replace('/admin')
  }
})

async function loadOverdueGrace() {
  try {
    const res = await getAllConfigs()
    const cfg = (res.data?.data || {}) as Record<string, unknown>
    const v = Number(cfg.task_overdue_after_minutes ?? 30)
    if (Number.isFinite(v) && v >= 0) overdueGraceMinutes.value = v
    // 默认结束时间已经写死 23:59（DEFAULT_DUE_TIME），不再读配置
  } catch { /* 拿不到就按默认 30 分钟 / 23:59 */ }
}
/** 从 URL 的 ?highlight= 取要高亮的那条，滚过去闪一下。 */
function applyHighlightFromRoute() {
  const raw = Number(route.query.highlight || 0)
  if (!raw) {
    highlightedId.value = 0
    return
  }
  highlightedId.value = raw
  void nextTick(() => {
    const el = document.querySelector(`[data-reminder-row="${raw}"]`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
  window.setTimeout(() => { highlightedId.value = 0 }, 4000)
}

onMounted(() => {
  lastQuickPage = quickPageKey()
  applyQuickDefaults()
  loadData()
  void loadOverdueGrace()
  openRequestedEditor()
  clockTimer = setInterval(() => { clockNow.value = Date.now() }, 60_000)
  window.addEventListener('open-quick-reminder', expandQuickAdd)
  window.addEventListener('reminder-realtime', refreshRealtimeData)
  window.addEventListener('reminder-realtime-resume', refreshRealtimeData)
  window.addEventListener('keydown', onShortcut)
  applyHighlightFromRoute()
})
onBeforeUnmount(() => {
  window.removeEventListener('open-quick-reminder', expandQuickAdd)
  window.removeEventListener('reminder-realtime', refreshRealtimeData)
  window.removeEventListener('reminder-realtime-resume', refreshRealtimeData)
  window.removeEventListener('keydown', onShortcut)
  clearTimeout(searchTimer)
  clearInterval(clockTimer)
})
function onShortcut(e: KeyboardEvent) {
  if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
    e.preventDefault(); expandQuickAdd()
  }
  // Esc：还没写东西就收起新建窗口（写了标题时留给输入框自己处理，避免误丢内容）
  if (e.key === 'Escape' && quickOpen.value && !quick.title.trim()) {
    collapseQuickAdd()
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault(); (document.querySelector('.search-box input') as HTMLInputElement)?.focus()
  }
}
</script>

<style scoped>
.search-box { @apply flex h-10 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-border/80 bg-surface/80 px-3 text-muted-foreground shadow-sm backdrop-blur transition focus-within:border-brand-500/40 focus-within:ring-4 focus-within:ring-brand-500/10 sm:h-11 sm:w-64 sm:flex-none; }
.search-box input { @apply min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/65; }
.quick-card { @apply relative overflow-hidden rounded-[24px] border border-border/70 p-2.5 shadow-[0_20px_50px_-30px_rgba(15,23,42,.35)] backdrop-blur-xl transition-all sm:p-5; }
/* 手机端新建卡片精简（用户 2027-01-01）：芯片更矮更窄、间距收紧，
   让 任务/记事/今天/明天/清单/更多 尽量排在一行；桌面端保持原尺寸。 */
@media (max-width: 640px) {
  .quick-card .quick-chip { height: 26px; padding-left: 7px; padding-right: 7px; gap: 3px; }
}
/* 收起态的「新建」按钮（用户要求：新建提醒控件折叠成一个按钮、放到搜索框左边）：
   **实线边框 + 流光**（.flow-frame 那条旋转的 1px 光带，见 style.css）——
   边框本身仍是实线，光带叠在它上面转，所以看起来是「实线在流动」。 */
/* 蓝紫过渡色（用户 2026-10-11 要求：见左侧菜单栏第一个「新建提醒」按钮那套渐变色），
   底色深、字用白色。**不加流光**（用户 2026-10-11 第二次明确：收缩态这个按钮取消流光、
   只留底色；流光仍在展开后的新建卡片上）。 */
.quick-new-button { @apply inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl border border-solid border-white/25 bg-gradient-to-r from-blue-500 to-indigo-500 px-2.5 text-sm font-bold text-white shadow-[0_14px_30px_-14px_rgba(59,130,246,.8)] transition hover:brightness-105 sm:h-11 sm:px-3.5; }
/* 流光外壳：圆角与卡片一致（.flow-frame::before 的 1px 光带靠 border-radius: inherit），
   自己不裁剪，好让 .flow-glow::after 那团柔光露出来。 */
.quick-shell { @apply relative rounded-[24px]; }
.quick-card::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 3px; background: linear-gradient(#3b82f6, #6366f1); opacity: .75; }
.field-label { @apply block text-[11px] font-bold text-muted-foreground; }
/* 按天分卡片：一天一张卡（用户要求「同一天的放同一个卡片」）。
   行自己仍是一张张小卡（.reminder-row 的形状、悬停、逾期红条都不动），
   外面这层负责「这一天」的标题与分组底色。 */
/* 按天分卡片：一天一张卡（用户要求「同一天的放同一个卡片」）。
   卡片里的条目**不再各自是一张小卡**（用户 2026-10-09：「合并的自身卡片将不再使用，
   使用横线分割」）—— 去掉边框/圆角/阴影/悬浮位移，行与行之间用一条细横线分隔，
   整张卡片只有一个外框，看起来就是「这一天的清单」。 */
.day-card { @apply overflow-hidden rounded-2xl border border-border/70 bg-surface/85 shadow-[0_10px_30px_-26px_rgba(15,23,42,.45)] backdrop-blur sm:rounded-[22px]; background-color: rgb(var(--color-surface) / var(--card-bg-opacity, .85)); }
.day-card-head { @apply flex items-center gap-2 border-b border-border/60 bg-muted/40 px-3 py-2 sm:px-4; }
.day-card-label { @apply text-[13px] font-extrabold tracking-tight text-foreground sm:text-sm; }
.day-card-weekday { @apply text-[11px] font-bold text-muted-foreground; }
.day-card-count { @apply ml-auto text-[11px] font-bold text-muted-foreground; }
/* 逾期那张卡片的标题行染一点红，与行里的「已逾期」标记呼应 */
.day-card[data-day-group='overdue'] .day-card-head { @apply bg-rose-500/10; }
.day-card[data-day-group='overdue'] .day-card-label { @apply text-rose-600 dark:text-rose-400; }
/* 历史逾期是一张只读提醒卡：用琥珀色区别于本月的「已逾期」，行不响应悬停 */
.day-card[data-history-overdue] .day-card-head { @apply bg-amber-500/10; }
.day-card[data-history-overdue] .day-card-label { @apply text-amber-700 dark:text-amber-300; }
.history-overdue-row { @apply hover:bg-transparent; }
.day-card-body { @apply divide-y divide-border/55; }
.reminder-row { @apply relative flex min-h-0 items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-muted/40 sm:gap-3 sm:px-4 sm:py-3; content-visibility: auto; contain-intrinsic-size: 64px; }
.reminder-row::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 2px; background: transparent; }
.reminder-overdue::before { background: #f43f5e; }
/* 从「首页」看板点进来定位到的那一条：底色闪一下，一眼能找到 */
.reminder-highlight { @apply bg-brand-500/[.09]; animation: reminder-highlight-flash 1.6s ease-in-out 2; }
@keyframes reminder-highlight-flash {
  0%, 100% { background-color: rgba(var(--color-brand-500) / .09); }
  50% { background-color: rgba(var(--color-brand-500) / .2); }
}
.reminder-completed { @apply opacity-60; }
.course-note-row { border-left: 3px solid rgb(14 165 233 / .65); background: linear-gradient(90deg, rgb(14 165 233 / .08), transparent 38%); }
.course-note-row h3 { @apply text-sky-700 dark:text-sky-300; }
.reminder-completed h3 { @apply line-through; }
.complete-button { @apply flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-brand-500/35 text-white transition hover:scale-110 hover:border-brand-500 hover:bg-brand-500; }
/* 记事行的那个位置放清单图标（用户 2026-10-17）：没有圈、没有底色、不跟着悬停放大，
   颜色由行内样式按清单色给（浅色/深色主题都不用另外配色）。 */
.complete-button-note { @apply border-0 bg-transparent; }
.complete-button-note:hover { @apply scale-100 border-0 bg-transparent; }
.reminder-completed .complete-button { @apply border-emerald-500 bg-emerald-500; }
.priority-mark { @apply text-[11px] font-black tracking-[-.12em]; }
.priority-1 { @apply text-blue-500; }.priority-2 { @apply text-amber-500; }.priority-3 { @apply text-rose-500; }
.empty-state { @apply mt-4 flex min-h-[230px] flex-col items-center justify-center rounded-[28px] border border-dashed border-border bg-surface/35 px-6 text-center sm:min-h-[280px]; }
.empty-art { @apply relative h-28 w-28; }

/* 手机端渲染开销：滚动时最贵的是「每行一个模糊阴影 + 每行 backdrop-blur + hover 位移」。
   模糊与位移在触屏上没有意义（还会被 hover 卡住留下残影），阴影改由细边框表达，
   transition 从 all 收窄成颜色/边框，避免滚动中触发布局与大范围重绘。 */
@media (max-width: 767px), (hover: none) and (pointer: coarse) and (max-width: 1023px) {
  .reminder-row {
    box-shadow: none;
    transition: background-color .15s ease, border-color .15s ease;
  }
  .reminder-row:hover { transform: none; }
  .quick-card { box-shadow: none; }
  .empty-state { min-height: 200px; }
}
/* 记事内容 Markdown（用户 2026-11-14）：加粗 / 列表 / 代码 / 引用等按格式显示。
   渲染结果来自 v-html，scoped 样式要穿透进去。 */
.note-markdown { @apply leading-5; }
.note-markdown :deep(p) { margin: 0 0 0.3rem; }
.note-markdown :deep(p:last-child) { margin-bottom: 0; }
.note-markdown :deep(strong), .note-markdown :deep(b) { font-weight: 800; }
.note-markdown :deep(em), .note-markdown :deep(i) { font-style: italic; }
.note-markdown :deep(ul), .note-markdown :deep(ol) { margin: 0.25rem 0; padding-left: 1.1rem; }
.note-markdown :deep(ul) { list-style: disc; }
.note-markdown :deep(ol) { list-style: decimal; }
.note-markdown :deep(li) { margin: 0.1rem 0; }
.note-markdown :deep(code) { border-radius: 0.3rem; background: rgba(15, 23, 42, 0.1); padding: 0.05rem 0.25rem; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; }
.note-markdown :deep(pre) { margin: 0.3rem 0; overflow-x: auto; border-radius: 0.45rem; background: rgba(15, 23, 42, 0.1); padding: 0.4rem 0.5rem; }
.note-markdown :deep(pre code) { background: transparent; padding: 0; white-space: pre; }
.note-markdown :deep(blockquote) { margin: 0.25rem 0; border-left: 3px solid rgb(var(--color-brand-500) / 0.45); padding-left: 0.5rem; }
.note-markdown :deep(h1), .note-markdown :deep(h2), .note-markdown :deep(h3), .note-markdown :deep(h4) { margin: 0.3rem 0 0.15rem; font-size: 1em; font-weight: 800; }
.note-markdown :deep(hr) { margin: 0.35rem 0; border: 0; border-top: 1px solid rgb(var(--color-border)); }
.note-markdown :deep(table) { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; font-size: 11px; }
.note-markdown :deep(th), .note-markdown :deep(td) { border: 1px solid rgb(var(--color-border)); padding: 0.15rem 0.35rem; text-align: left; white-space: nowrap; }
.empty-ring { @apply absolute inset-2 rounded-full border border-brand-500/20 bg-brand-500/5; }
.empty-check { @apply absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-500 text-white shadow-[0_16px_35px_-12px_rgba(59,130,246,.65)]; }
.empty-dot { @apply absolute h-2.5 w-2.5 rounded-full; }.dot-one { @apply left-0 top-5 bg-amber-400; }.dot-two { @apply right-1 top-1 bg-violet-400; }.dot-three { @apply bottom-0 right-6 bg-emerald-400; }
/* 2026-11-12：「更多」里的「过期提醒频率」撤掉后，这里原来那两条
   `.field-label :deep(.repeat-notify)` 对齐规则就没有对象了，一起删掉。 */
.expand-enter-active, .expand-leave-active { transition: all .2s ease; }.expand-enter-from, .expand-leave-to { opacity: 0; transform: translateY(-6px); }
</style>

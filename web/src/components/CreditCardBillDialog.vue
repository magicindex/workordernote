<template>
  <Modal :model-value="modelValue" size="lg" title="账单 · 刷卡额度记账" @update:model-value="close">
    <div v-if="loading" class="space-y-3 py-2">
      <div class="h-24 rounded-xl bg-muted animate-pulse"></div>
      <div class="h-24 rounded-xl bg-muted animate-pulse"></div>
    </div>
    <p v-else-if="error" class="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive" data-card-bill-error>{{ error }}</p>
    <div v-else class="space-y-4" data-card-bill>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-[11px] text-muted-foreground">
          共 {{ visibleBills.length }} 张卡 · 当前应还合计 ¥{{ formatCents(sumCurrent) }} · 下次应还合计 ¥{{ formatCents(sumNext) }} · 范围内刷卡合计 ¥{{ formatCents(sumFiltered) }}
        </p>
        <div class="flex flex-wrap items-center gap-1.5" data-bill-range>
          <span class="text-[11px] text-muted-foreground">日期</span>
          <input
            v-model="rangeStart"
            type="date"
            class="input-field !h-8 !w-[8.5rem] !py-1 text-[11px]"
            :max="rangeEnd || undefined"
            data-bill-range-start
          />
          <span class="text-[11px] text-muted-foreground">~</span>
          <input
            v-model="rangeEnd"
            type="date"
            class="input-field !h-8 !w-[8.5rem] !py-1 text-[11px]"
            :min="rangeStart || undefined"
            data-bill-range-end
          />
          <button type="button" class="btn-secondary !h-8 !px-2.5 !text-[11px]" data-bill-range-this-month @click="setThisMonth">本月</button>
          <button type="button" class="btn-secondary !h-8 !px-2.5 !text-[11px]" data-bill-range-all @click="clearRange">全部</button>
          <button
            type="button"
            class="!h-8 !px-2.5 !text-[11px]"
            :class="hideZero ? 'btn-primary' : 'btn-secondary'"
            :title="hideZero ? '已隐藏：本期/下次应还和已用都为 0，且当前日期范围内没有刷卡记录的卡片' : '显示所有卡片'"
            data-bill-hide-zero
            @click="hideZero = !hideZero"
          >{{ hideZero ? '已隐藏0记录' : '隐藏0记录' }}</button>
          <button
            type="button"
            class="btn-secondary !h-8 !px-3 !text-[11px]"
            :disabled="!visibleBills.length"
            data-card-bill-print
            @click="printBill(null)"
          >打印账单</button>
        </div>
      </div>
      <p v-if="!bills.length" class="py-6 text-center text-sm text-muted-foreground">还没有卡片</p>
      <p v-else-if="!visibleBills.length" class="py-6 text-center text-sm text-muted-foreground" data-bill-empty>
        当前筛选下没有记录（可关闭「隐藏0记录」或切换「全部」日期查看）
      </p>
      <section
        v-for="bill in visibleBills"
        :key="bill.card_id"
        class="rounded-2xl border border-border p-3 sm:p-4"
        :data-card-bill-item="bill.card_id"
      >
        <!-- 第一行：卡片信息 + 各种汇总（额度记账 / 当前与下次账单还款） -->
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex min-w-0 items-center gap-2">
            <img v-if="bankLogoOf(bill.bank)" :src="bankLogoOf(bill.bank) || ''" alt="" class="h-6 w-auto max-w-[4.5rem] object-contain" />
            <span v-else class="inline-flex h-6 min-w-6 max-w-[6rem] items-center justify-center truncate rounded-md bg-muted px-1.5 text-[11px] font-extrabold">
              {{ bankFaceLabelOf(bill.bank) || bill.bank || '卡' }}
            </span>
            <div class="min-w-0">
              <p class="truncate text-sm font-extrabold">
                {{ bill.name || bill.bank || '信用卡' }}
                <span v-if="bill.tail" class="font-mono text-[11px] font-medium text-muted-foreground">尾号 {{ bill.tail }}</span>
              </p>
              <p class="text-[11px] text-muted-foreground">账单日 每月 {{ bill.statement_day }} 号 · 还款日 每月 {{ bill.due_day }} 号</p>
              <button
                type="button"
                class="mt-0.5 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                data-card-bill-print-card
                @click="printBill(bill.card_id)"
              >打印此卡</button>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] sm:grid-cols-4">
            <div>
              <p class="text-muted-foreground">信用额度</p>
              <p v-if="bill.limit_cents > 0" class="font-bold tabular-nums">¥{{ formatCents(bill.limit_cents) }}</p>
              <p v-else class="font-bold">未填</p>
            </div>
            <div>
              <p class="text-muted-foreground">本期刷卡账单额</p>
              <p class="font-bold tabular-nums">¥{{ formatCents(bill.current_charges_cents) }}</p>
            </div>
            <div>
              <p class="text-muted-foreground">下期刷卡账单额</p>
              <p class="font-bold tabular-nums">¥{{ formatCents(bill.next_charges_cents) }}</p>
            </div>
            <div>
              <p class="text-muted-foreground">已用 / 可用</p>
              <p v-if="bill.limit_cents > 0" class="font-bold tabular-nums">¥{{ formatCents(bill.used_cents) }} / ¥{{ formatCents(bill.available_cents) }}</p>
              <p v-else class="font-bold tabular-nums">—</p>
            </div>
          </div>
        </div>

        <div class="mt-3 grid gap-2 sm:grid-cols-2">
          <div class="rounded-xl bg-muted/40 px-3 py-2 text-[11px] leading-5">
            <p class="font-bold text-foreground">
              当前账单还款
              <span class="font-normal text-muted-foreground">
                <span class="whitespace-nowrap">{{ bill.current_period }}</span> ·
                <span class="whitespace-nowrap">账单日 {{ bill.current_statement_date }}</span> ·
                <span class="whitespace-nowrap">还款日 {{ bill.current_due_date }}</span>
              </span>
            </p>
            <p class="tabular-nums">
              <template v-if="bill.current_statement_cents > 0">银行账单 ¥{{ formatCents(bill.current_statement_cents) }}（含本期刷卡 ¥{{ formatCents(bill.current_charges_cents) }} 明细）</template>
              <template v-else>账单未填 · 本期刷卡账单额 ¥{{ formatCents(bill.current_charges_cents) }}</template>
              = <b class="text-[13px]">¥{{ formatCents(bill.current_repay_cents) }}</b>
            </p>
          </div>
          <div class="rounded-xl bg-muted/40 px-3 py-2 text-[11px] leading-5">
            <p class="font-bold text-foreground">
              下次账单还款
              <span class="font-normal text-muted-foreground">
                <span class="whitespace-nowrap">{{ bill.next_period }}</span> ·
                <span class="whitespace-nowrap">账单日 {{ bill.next_statement_date }}</span> ·
                <span class="whitespace-nowrap">还款日 {{ bill.next_due_date }}</span>
              </span>
            </p>
            <p class="tabular-nums">
              <template v-if="bill.next_statement_cents > 0">银行账单 ¥{{ formatCents(bill.next_statement_cents) }}（含下期刷卡 ¥{{ formatCents(bill.next_charges_cents) }} 明细）</template>
              <template v-else>账单未填 · 下期刷卡账单额 ¥{{ formatCents(bill.next_charges_cents) }}</template>
              = <b class="text-[13px]">¥{{ formatCents(bill.next_repay_cents) }}</b>
            </p>
          </div>
        </div>

        <!-- 第二行：缩进的消费明细（财务台账口径：日期 / 摘要 / 账单期 / 消费金额 / 本期还款 + 合计） -->
        <div class="mt-3 ml-3 sm:ml-4">
          <p class="mb-1 text-[11px] font-bold text-muted-foreground">刷卡明细（{{ billRows(bill).length }} 笔）</p>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-[12px] tabular-nums" data-card-bill-table>
              <thead>
                <tr class="border-b border-border text-[11px] text-muted-foreground">
                  <th class="py-1.5 pr-2 text-left font-semibold">日期</th>
                  <th class="py-1.5 pr-2 text-left font-semibold">摘要</th>
                  <th class="py-1.5 pr-2 text-left font-semibold">账单期</th>
                  <th class="py-1.5 pr-2 text-right font-semibold">消费金额</th>
                  <th class="py-1.5 pr-2 text-right font-semibold">本期还款</th>
                  <th class="w-8 py-1.5"></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in billRows(bill)" :key="c.id" class="border-b border-border/50">
                  <td class="whitespace-nowrap py-1.5 pr-2">{{ c.date }}</td>
                  <td class="py-1.5 pr-2">{{ c.note || '—' }}</td>
                  <td class="whitespace-nowrap py-1.5 pr-2">
                    <span class="inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-bold" :class="periodClass(c)">{{ periodLabel(c) }}</span>
                  </td>
                  <td class="whitespace-nowrap py-1.5 pr-2 text-right">¥{{ formatCents(c.amount_cents) }}</td>
                  <td class="whitespace-nowrap py-1.5 pr-2 text-right text-muted-foreground">¥{{ formatCents(c.running_cents) }}</td>
                  <td class="py-1.5 text-right">
                    <button type="button" class="text-[11px] text-muted-foreground underline-offset-2 hover:text-rose-500 hover:underline" @click="askRemove(bill.card_id, c)">删除</button>
                  </td>
                </tr>
                <tr v-if="!billRows(bill).length">
                  <td colspan="6" class="py-3 text-center text-[11px] text-muted-foreground">{{ rangeLabel === '全部日期' ? '还没有刷卡记录' : '所选日期范围内没有刷卡记录' }}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr class="border-t-2 border-border font-bold">
                  <td colspan="3" class="py-1.5 pr-2">合计</td>
                  <td class="whitespace-nowrap py-1.5 pr-2 text-right">¥{{ formatCents(billTotal(bill)) }}</td>
                  <td class="whitespace-nowrap py-1.5 pr-2 text-right">¥{{ formatCents(bill.current_repay_cents) }}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>
    </div>

    <ConfirmDialog
      v-model="removeConfirmOpen"
      danger
      title="删除这笔刷卡？"
      :message="removeTarget ? `「${removeTarget.note || removeTarget.date}」¥${formatCents(removeTarget.amount_cents)} 删除后不计入账单。` : ''"
      confirm-text="删除"
      :loading="removing"
      @confirm="confirmRemove"
    />
  </Modal>

  <!-- 打印用：屏幕上隐藏（全局 #print-root），@media print 时只显示它；
       与「已完成记录 / 日历 / 还款计划」共用同一套 #print-root + .print-doc 机制。 -->
  <Teleport to="body">
    <div v-if="modelValue && bills.length" id="print-root">
      <div class="print-doc size-medium print-bill">
        <div class="bill-print-head">
          <div>
            <h1>信用卡账单</h1>
            <p class="meta">工作序记 · 刷卡额度记账 · {{ printScope }} · 账单范围 {{ rangeLabel }}</p>
          </div>
          <div class="bill-print-head-right">
            <p>打印时间：{{ printTime || '—' }}</p>
            <p>当前应还合计 ¥{{ formatCents(printSumCurrent) }} · 下次应还合计 ¥{{ formatCents(printSumNext) }} · 范围内刷卡合计 ¥{{ formatCents(printSumCharges) }}</p>
          </div>
        </div>
        <section v-for="bill in printBills" :key="`print-${bill.card_id}`" class="bill-print-card">
          <div class="bill-print-card-head">
            <div>
              <div class="bill-print-name">
                {{ bill.name || bill.bank || '信用卡' }}
                <span v-if="bill.tail" class="bill-print-tail">尾号 {{ bill.tail }}</span>
              </div>
              <div class="bill-print-bank">{{ bill.bank || '' }} · 账单日 每月 {{ bill.statement_day }} 号 · 还款日 每月 {{ bill.due_day }} 号</div>
            </div>
            <div class="bill-print-stats">
              <div><span>信用额度</span><b v-if="bill.limit_cents > 0">¥{{ formatCents(bill.limit_cents) }}</b><b v-else>未填</b></div>
              <div><span>本期刷卡账单额</span><b>¥{{ formatCents(bill.current_charges_cents) }}</b></div>
              <div><span>下期刷卡账单额</span><b>¥{{ formatCents(bill.next_charges_cents) }}</b></div>
              <div><span>已用 / 可用</span><b v-if="bill.limit_cents > 0">¥{{ formatCents(bill.used_cents) }} / ¥{{ formatCents(bill.available_cents) }}</b><b v-else>—</b></div>
            </div>
          </div>
          <div class="bill-print-repay">
            <div>
              <div class="bill-print-repay-title">当前账单还款</div>
              <div class="bill-print-repay-dates">{{ bill.current_period }} · 账单日 {{ bill.current_statement_date }} · 还款日 {{ bill.current_due_date }}</div>
              <div class="bill-print-repay-calc">
                <template v-if="bill.current_statement_cents > 0">银行账单 ¥{{ formatCents(bill.current_statement_cents) }}（含本期刷卡 ¥{{ formatCents(bill.current_charges_cents) }} 明细）</template>
                <template v-else>账单未填 · 本期刷卡账单额 ¥{{ formatCents(bill.current_charges_cents) }}</template>
                = <b>¥{{ formatCents(bill.current_repay_cents) }}</b>
              </div>
            </div>
            <div>
              <div class="bill-print-repay-title">下次账单还款</div>
              <div class="bill-print-repay-dates">{{ bill.next_period }} · 账单日 {{ bill.next_statement_date }} · 还款日 {{ bill.next_due_date }}</div>
              <div class="bill-print-repay-calc">
                <template v-if="bill.next_statement_cents > 0">银行账单 ¥{{ formatCents(bill.next_statement_cents) }}（含下期刷卡 ¥{{ formatCents(bill.next_charges_cents) }} 明细）</template>
                <template v-else>账单未填 · 下期刷卡账单额 ¥{{ formatCents(bill.next_charges_cents) }}</template>
                = <b>¥{{ formatCents(bill.next_repay_cents) }}</b>
              </div>
            </div>
          </div>
          <div class="bill-print-detail-title">刷卡明细（{{ billRows(bill).length }} 笔）</div>
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>摘要</th>
                <th>账单期</th>
                <th class="col-num">消费金额</th>
                <th class="col-num">本期还款</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in billRows(bill)" :key="`print-c-${c.id}`">
                <td class="col-time">{{ c.date }}</td>
                <td>{{ c.note || '—' }}</td>
                <td class="col-tight">{{ periodLabel(c) }}</td>
                <td class="col-num">¥{{ formatCents(c.amount_cents) }}</td>
                <td class="col-num">¥{{ formatCents(c.running_cents) }}</td>
              </tr>
              <tr v-if="!billRows(bill).length">
                <td colspan="5" class="bill-print-empty">{{ rangeLabel === '全部日期' ? '还没有刷卡记录' : '所选日期范围内没有刷卡记录' }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td colspan="3" class="bill-print-total-label">合计</td>
                <td class="col-num">¥{{ formatCents(billTotal(bill)) }}</td>
                <td class="col-num">¥{{ formatCents(bill.current_repay_cents) }}</td>
              </tr>
            </tfoot>
          </table>
        </section>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// 信用卡「账单」弹窗（用户 2026-12-17）：每张卡一行卡片信息 + 额度/还款汇总，
// 下面缩进刷卡明细；表格按财务台账口径：日期/摘要/账单期/消费金额/本期还款 + 合计。
// 打印（用户 2026-12-18）：可打印全部卡片或单张卡；复用全局 #print-root + .print-doc
// 机制（style.css 的 @media print 只显示 #print-root），打印版单独排版，白底黑字 A4。
import { computed, nextTick, ref, watch } from 'vue'
import Modal from './Modal.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import { deleteCardCharge, getCardsBill, type CardBill, type CardChargeView } from '../api/reminder'
import { bankFaceLabelOf, bankLogoOf } from '../utils/banks'
import { formatCents } from '../utils/card'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  changed: []
}>()

const bills = ref<CardBill[]>([])
const pad2 = (n: number) => String(n).padStart(2, '0')
const rangeStart = ref('')
const rangeEnd = ref('')
const monthStart = ref('')
const monthEnd = ref('')
// 隐藏0记录（默认开）：该卡本期/下次应还、已用都为 0 且当前日期范围没有刷卡记录时隐藏。
const hideZero = ref(true)
const visibleBills = computed(() => bills.value.filter((b) => !hideZero.value || billHasRecords(b)))
const sumFiltered = computed(() => visibleBills.value.reduce((sum, b) => sum + billTotal(b), 0))
const rangeLabel = computed(() => {
  const s = rangeStart.value
  const e = rangeEnd.value
  if (!s && !e) return '全部日期'
  if (!s) return `至 ${e}`
  if (!e) return `${s} 起`
  if (s === monthStart.value && e === monthEnd.value) return `本月（${s} ~ ${e}）`
  return `${s} ~ ${e}`
})
function setThisMonth() {
  const d = new Date()
  const y = d.getFullYear()
  const m = d.getMonth()
  const start = `${y}-${pad2(m + 1)}-01`
  const end = `${y}-${pad2(m + 1)}-${pad2(new Date(y, m + 1, 0).getDate())}`
  monthStart.value = start
  monthEnd.value = end
  rangeStart.value = start
  rangeEnd.value = end
}
function clearRange() {
  rangeStart.value = ''
  rangeEnd.value = ''
}
function inRange(date: string): boolean {
  const s = rangeStart.value
  const e = rangeEnd.value
  return (!s || date >= s) && (!e || date <= e)
}
/** 当前日期范围内的刷卡行；「本期还款」列只累加本期刷卡，合计行另取卡片当前账单还款。 */
function billRows(bill: CardBill) {
  let run = 0
  return bill.charges
    .filter((c) => inRange(c.date))
    .map((c) => {
      if (c.bucket === 'current') run += c.amount_cents
      return { ...c, running_cents: run }
    })
}
function billTotal(bill: CardBill): number {
  return billRows(bill).reduce((sum, c) => sum + c.amount_cents, 0)
}
function billHasRecords(bill: CardBill): boolean {
  return bill.used_cents > 0 || billRows(bill).length > 0
}
const loading = ref(false)
const error = ref('')
const removeConfirmOpen = ref(false)
const removeTarget = ref<CardChargeView | null>(null)
const removeCardID = ref(0)
const removing = ref(false)
const printCardID = ref<number | null>(null)
const printTime = ref('')
const sumCurrent = computed(() => visibleBills.value.reduce((s, b) => s + b.current_repay_cents, 0))
const sumNext = computed(() => visibleBills.value.reduce((s, b) => s + b.next_repay_cents, 0))
const printBills = computed(() =>
  printCardID.value === null ? visibleBills.value : visibleBills.value.filter((b) => b.card_id === printCardID.value))
const printSumCurrent = computed(() => printBills.value.reduce((s, b) => s + b.current_repay_cents, 0))
const printSumNext = computed(() => printBills.value.reduce((s, b) => s + b.next_repay_cents, 0))
const printSumCharges = computed(() => printBills.value.reduce((s, b) => s + billTotal(b), 0))
const printScope = computed(() => {
  if (printCardID.value === null) return `全部 ${visibleBills.value.length} 张卡`
  const b = bills.value.find((x) => x.card_id === printCardID.value)
  return b ? `单卡 · ${b.bank || ''}${b.name || ''}${b.tail ? ' 尾号 ' + b.tail : ''}` : '单卡'
})

watch(() => props.modelValue, (open) => {
  if (open) {
    printCardID.value = null
    setThisMonth()
    void load()
  }
})

async function load() {
  loading.value = true
  error.value = ''
  printTime.value = new Date().toLocaleString('zh-CN', { hour12: false })
  try {
    const res = await getCardsBill()
    if (res.data?.code === 0) {
      bills.value = (res.data.data || []) as CardBill[]
    } else {
      error.value = res.data?.message || '读取账单失败'
    }
  } catch (err: any) {
    error.value = err.response?.data?.message || '读取账单失败'
  } finally {
    loading.value = false
  }
}

function close() {
  emit('update:modelValue', false)
}

async function printBill(cardID: number | null) {
  printCardID.value = cardID
  printTime.value = new Date().toLocaleString('zh-CN', { hour12: false })
  const style = document.createElement('style')
  style.id = 'print-page-rule'
  style.textContent = '@page { size: A4 portrait; margin: 12mm; }'
  document.head.appendChild(style)
  await nextTick()
  await new Promise((r) => requestAnimationFrame(() => r(null)))
  window.print()
  style.remove()
}

function periodLabel(c: CardChargeView): string {
  if (c.bucket === 'current') return '本期'
  if (c.bucket === 'next') return '下次'
  return '往期'
}
function periodClass(c: CardChargeView): string {
  if (c.bucket === 'current') return 'bg-brand-500/12 text-brand-600 dark:text-brand-300'
  if (c.bucket === 'next') return 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
  return 'bg-muted text-muted-foreground'
}

function askRemove(cardID: number, c: CardChargeView) {
  removeCardID.value = cardID
  removeTarget.value = c
  removeConfirmOpen.value = true
}
async function confirmRemove() {
  const target = removeTarget.value
  if (!target || removing.value) return
  removing.value = true
  try {
    await deleteCardCharge(removeCardID.value, target.id)
    removeConfirmOpen.value = false
    emit('changed')
    await load()
  } catch (err: any) {
    error.value = err.response?.data?.message || '删除刷卡记录失败'
  } finally {
    removing.value = false
  }
}
</script>

<style>
/* 信用卡账单打印版（#print-root 里的 .print-bill，与全局 .print-doc 搭配） */
.print-bill { font-size: 12px; }
.print-bill .bill-print-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid #9ca3af;
}
.print-bill .bill-print-head h1 { margin: 0; font-size: 18px; }
.print-bill .bill-print-head .meta { margin: 2px 0 0; }
.print-bill .bill-print-head-right { text-align: right; font-size: 11px; color: #4b5563; line-height: 1.5; }
.print-bill .bill-print-card {
  margin: 0 0 12px;
  padding: 8px 10px;
  border: 1px solid #9ca3af;
  break-inside: avoid;
  page-break-inside: avoid;
}
.print-bill .bill-print-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.print-bill .bill-print-name { font-size: 14px; font-weight: 800; }
.print-bill .bill-print-tail { margin-left: 4px; font-size: 11px; font-weight: 500; color: #4b5563; }
.print-bill .bill-print-bank { margin-top: 2px; font-size: 11px; color: #4b5563; }
.print-bill .bill-print-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px 12px;
  font-size: 11px;
  text-align: right;
}
.print-bill .bill-print-stats span { display: block; color: #6b7280; }
.print-bill .bill-print-stats b { font-weight: 700; font-variant-numeric: tabular-nums; }
.print-bill .bill-print-repay { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
.print-bill .bill-print-repay > div { padding: 6px 8px; border: 1px solid #d1d5db; background: #f9fafb; }
.print-bill .bill-print-repay-title { font-weight: 800; }
.print-bill .bill-print-repay-dates { margin: 2px 0; font-size: 11px; color: #4b5563; }
.print-bill .bill-print-repay-calc { font-variant-numeric: tabular-nums; }
.print-bill .bill-print-detail-title { margin: 8px 0 3px; font-size: 11px; font-weight: 700; }
.print-bill table { margin-top: 2px; }
.print-bill tfoot td { font-weight: 800; border-top: 2px solid #6b7280 !important; }
.print-bill .bill-print-empty { padding: 6px 0; text-align: center; color: #6b7280; }
.print-bill .bill-print-total-label { text-align: left; }
</style>

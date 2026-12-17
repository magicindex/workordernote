<template>
  <Modal :model-value="modelValue" size="lg" title="账单 · 刷卡额度记账" @update:model-value="close">
    <div v-if="loading" class="space-y-3 py-2">
      <div class="h-24 rounded-xl bg-muted animate-pulse"></div>
      <div class="h-24 rounded-xl bg-muted animate-pulse"></div>
    </div>
    <p v-else-if="error" class="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive" data-card-bill-error>{{ error }}</p>
    <div v-else class="space-y-4" data-card-bill>
      <p v-if="!bills.length" class="py-6 text-center text-sm text-muted-foreground">还没有卡片</p>
      <section
        v-for="bill in bills"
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
            </div>
          </div>
          <div class="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] sm:grid-cols-4">
            <div>
              <p class="text-muted-foreground">信用额度</p>
              <p class="font-bold tabular-nums">¥{{ formatCents(bill.limit_cents) }}</p>
            </div>
            <div>
              <p class="text-muted-foreground">本期刷卡</p>
              <p class="font-bold tabular-nums">¥{{ formatCents(bill.current_charges_cents) }}</p>
            </div>
            <div>
              <p class="text-muted-foreground">下次刷卡</p>
              <p class="font-bold tabular-nums">¥{{ formatCents(bill.next_charges_cents) }}</p>
            </div>
            <div>
              <p class="text-muted-foreground">已用 / 可用</p>
              <p class="font-bold tabular-nums">¥{{ formatCents(bill.used_cents) }} / ¥{{ formatCents(bill.available_cents) }}</p>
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
              账单 ¥{{ formatCents(bill.current_statement_cents) }} + 本期刷卡 ¥{{ formatCents(bill.current_charges_cents) }} =
              <b class="text-[13px]">¥{{ formatCents(bill.current_repay_cents) }}</b>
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
              下次账单 ¥{{ formatCents(bill.next_statement_cents) }} + 下期刷卡 ¥{{ formatCents(bill.next_charges_cents) }} =
              <b class="text-[13px]">¥{{ formatCents(bill.next_repay_cents) }}</b>
            </p>
          </div>
        </div>

        <!-- 第二行：缩进的消费明细（财务台账口径：日期 / 摘要 / 账单期 / 消费金额 / 累计消费 + 合计） -->
        <div class="mt-3 ml-3 sm:ml-4">
          <p class="mb-1 text-[11px] font-bold text-muted-foreground">刷卡明细（{{ bill.charges.length }} 笔）</p>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-[12px] tabular-nums" data-card-bill-table>
              <thead>
                <tr class="border-b border-border text-[11px] text-muted-foreground">
                  <th class="py-1.5 pr-2 text-left font-semibold">日期</th>
                  <th class="py-1.5 pr-2 text-left font-semibold">摘要</th>
                  <th class="py-1.5 pr-2 text-left font-semibold">账单期</th>
                  <th class="py-1.5 pr-2 text-right font-semibold">消费金额</th>
                  <th class="py-1.5 pr-2 text-right font-semibold">累计消费</th>
                  <th class="w-8 py-1.5"></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in bill.charges" :key="c.id" class="border-b border-border/50">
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
                <tr v-if="!bill.charges.length">
                  <td colspan="6" class="py-3 text-center text-[11px] text-muted-foreground">还没有刷卡记录</td>
                </tr>
              </tbody>
              <tfoot>
                <tr class="border-t-2 border-border font-bold">
                  <td colspan="3" class="py-1.5 pr-2">合计</td>
                  <td class="whitespace-nowrap py-1.5 pr-2 text-right">¥{{ formatCents(bill.total_charges_cents) }}</td>
                  <td class="whitespace-nowrap py-1.5 pr-2 text-right">¥{{ formatCents(bill.total_charges_cents) }}</td>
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
</template>

<script setup lang="ts">
// 信用卡「账单」弹窗（用户 2026-12-17）：每张卡一行卡片信息 + 额度/还款汇总，
// 下面缩进刷卡明细；表格按财务台账口径：日期/摘要/账单期/消费金额/累计消费 + 合计。
import { ref, watch } from 'vue'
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
const loading = ref(false)
const error = ref('')
const removeConfirmOpen = ref(false)
const removeTarget = ref<CardChargeView | null>(null)
const removeCardID = ref(0)
const removing = ref(false)

watch(() => props.modelValue, (open) => {
  if (open) void load()
})

async function load() {
  loading.value = true
  error.value = ''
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

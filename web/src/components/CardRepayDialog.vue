<template>
  <Modal :model-value="modelValue" size="md" :title="dialogTitle" @update:model-value="close">
    <div v-if="card" class="space-y-3">
      <!-- 用户 2026-12-18：还款与分期还款合并到一个「还款」按钮；弹窗内两个页签 -->
      <div class="flex gap-1 rounded-xl bg-muted p-1" data-repay-tabs>
        <button
          type="button"
          class="flex-1 rounded-lg px-3 py-1.5 text-xs font-bold transition"
          :class="tab === 'repay' ? 'bg-surface text-foreground shadow-sm' : 'text-muted-foreground'"
          data-repay-tab
          @click="tab = 'repay'"
        >还款</button>
        <button
          type="button"
          class="flex-1 rounded-lg px-3 py-1.5 text-xs font-bold transition"
          :class="tab === 'installment' ? 'bg-surface text-foreground shadow-sm' : 'text-muted-foreground'"
          data-repay-tab-installment
          @click="tab = 'installment'"
        >分期还款</button>
      </div>

      <!-- 还款页签：实际还款金额，可为 0 -->
      <template v-if="tab === 'repay'">
        <div class="rounded-xl bg-muted/50 px-3 py-2 text-[11px] leading-5" data-repay-summary>
          <p class="font-bold text-foreground">
            本期应还 <span class="tabular-nums">¥{{ formatCents(dueCents) }}</span>
          </p>
          <p class="tabular-nums text-muted-foreground">
            {{ card.current?.period || '—' }} ·
            <template v-if="(card.current?.amount_cents || 0) > 0">银行账单 ¥{{ formatCents(card.current?.amount_cents || 0) }}（含本期刷卡 ¥{{ formatCents(card.current_charges_cents || 0) }} 明细）</template>
            <template v-else>账单未填 · 本期刷卡 ¥{{ formatCents(card.current_charges_cents || 0) }}</template>
            <span v-if="dueDate"> · 还款日 {{ dueDate }}</span>
          </p>
        </div>
        <label class="block">
          <span class="text-xs font-bold text-foreground">还款金额（元）</span>
          <input
            v-model="amountYuan"
            class="input-field mt-1.5 !py-2"
            inputmode="decimal"
            placeholder="例如 1000.00 或 0"
            data-repay-amount
            @keydown.enter.prevent="submitRepay"
          />
          <span class="mt-1 block text-[11px] leading-4 text-muted-foreground">
            按实际还款填写；可为 0（本期不还款），也可小于应还金额。确认后本期记为已还，并写入完成记录。
          </span>
        </label>
        <div class="flex gap-3 pt-1">
          <button type="button" class="btn-secondary flex-1" @click="close">取消</button>
          <button type="button" class="btn-primary flex-1" :disabled="busy" data-repay-save @click="submitRepay">
            {{ busy ? '保存中…' : '确认还款' }}
          </button>
        </div>
      </template>

      <!-- 分期还款页签：原「分期还款」弹窗内容 -->
      <template v-else>
        <p class="rounded-xl bg-muted/60 px-3 py-2 text-[11px] font-semibold text-muted-foreground" data-installment-rule>
          {{ installmentRule.name }}
          <span :class="installmentRule.verified ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
            {{ installmentRule.verified ? '官网费率' : '通用参考（未收录）' }}
          </span>
          <span v-if="installmentRule.note" class="font-normal"> · {{ installmentRule.note }}</span>
        </p>

        <label class="block">
          <span class="text-xs font-bold text-foreground">分期本金（元）</span>
          <input v-model="installmentPrincipalYuan" class="input-field mt-1.5 !py-2" inputmode="decimal" data-installment-principal />
        </label>

        <div class="grid grid-cols-2 gap-3">
          <label class="block">
            <span class="text-xs font-bold text-foreground">分期期数</span>
            <select v-model.number="installmentPeriods" class="input-field mt-1.5 !py-2" data-installment-periods>
              <option v-for="p in installmentPeriodOptions" :key="p" :value="p">{{ p }} 期</option>
            </select>
          </label>
          <label class="block">
            <span class="text-xs font-bold text-foreground">已还期数</span>
            <input
              v-model.number="installmentPaid"
              type="number" min="0" :max="installmentPeriods"
              class="input-field mt-1.5 !py-2"
              data-installment-paid
            />
          </label>
        </div>

        <!-- 每期费率（用户 2026-11-13）：默认用银行官方口径，留空就走官方；填了按填的算。 -->
        <label class="block">
          <span class="flex items-center justify-between gap-2 text-xs font-bold text-foreground">
            每期费率（%）
            <span class="text-[11px] font-medium text-muted-foreground" data-installment-official>
              官方 {{ officialRateText }}<template v-if="installmentRateInput"> · 已手工修改</template>
            </span>
          </span>
          <input
            v-model="installmentRateInput"
            class="input-field mt-1.5 !py-2"
            inputmode="decimal"
            :placeholder="officialRateText"
            data-installment-rate
          />
          <span class="mt-1 block text-[11px] font-medium text-muted-foreground">
            留空＝用官方渠道费率；填了就按手工费率算（例如 0.62 表示每期 0.62%）。
          </span>
        </label>

        <div class="rounded-xl border border-border/70 bg-surface px-3 py-2.5 text-[12px] font-semibold" data-installment-result>
          <p class="flex items-baseline gap-2">
            <span class="text-muted-foreground">剩余</span>
            <b class="font-display text-2xl text-brand-600 dark:text-brand-300" data-installment-remaining>{{ installmentEstimate.remaining }}</b>
            <span class="text-muted-foreground">期 · 剩余本金 ¥{{ formatCents(installmentEstimate.remainingPrincipal.min) }}</span>
          </p>
          <div class="mt-2 space-y-1 text-[11px] font-medium text-muted-foreground">
            <p>每期手续费 <b class="text-foreground">¥{{ formatCents(installmentEstimate.perPeriodFee.min) }}<template v-if="installmentEstimate.perPeriodFee.max !== installmentEstimate.perPeriodFee.min">–{{ formatCents(installmentEstimate.perPeriodFee.max) }}</template></b>
              <span>（每期费率 {{ fmtRate(installmentEstimate.perPeriodRate) }}）</span></p>
            <p>全部手续费 <b class="text-foreground">¥{{ formatCents(installmentEstimate.totalFee.min) }}<template v-if="installmentEstimate.totalFee.max !== installmentEstimate.totalFee.min">–{{ formatCents(installmentEstimate.totalFee.max) }}</template></b>
              <span v-if="installmentEstimate.upfront">（一次性收取）</span>
              <span v-else>（分期收取）</span></p>
            <p>剩余未出 <b class="text-foreground">¥{{ formatCents(installmentEstimate.remainingFee.min) }}<template v-if="installmentEstimate.remainingFee.max !== installmentEstimate.remainingFee.min">–{{ formatCents(installmentEstimate.remainingFee.max) }}</template></b></p>
          </div>
          <p class="mt-2 text-[11px] font-medium text-muted-foreground">提前结清：{{ installmentEstimate.earlyNote }}</p>
          <p v-if="installmentEstimate.warning" class="mt-1 text-[11px] font-bold text-amber-600 dark:text-amber-400" data-installment-warning>{{ installmentEstimate.warning }}</p>
        </div>

        <p class="text-[11px] font-medium text-muted-foreground">
          费率来自银行公开口径，实际以当期账单为准。
          <a v-if="installmentRule.source" :href="installmentRule.source" target="_blank" rel="noopener" class="underline">查看来源</a>
        </p>
        <div class="flex flex-wrap justify-end gap-2">
          <button
            v-if="card.installment_periods > 0"
            class="btn-secondary !text-rose-500"
            :disabled="busy"
            data-installment-clear
            @click="clearInstallment"
          >取消分期</button>
          <button class="btn-secondary" @click="close">关闭</button>
          <button
            class="btn-primary"
            :disabled="busy || !(parseYuanToCents(installmentPrincipalYuan) > 0)"
            data-installment-save
            @click="saveInstallment"
          >保存到卡片</button>
        </div>
      </template>

      <p v-if="error" class="text-xs text-rose-500" data-repay-error>{{ error }}</p>
    </div>
  </Modal>
</template>

<script setup lang="ts">
// 信用卡「还款」弹窗（用户 2026-12-18）：
//   · 按钮从「标记已还」改为「还款」，还款金额按实际填写，可为 0（本期不还款）或小于应还；
//     服务端把 paid_amount 记成录入值，不改账单的应还金额；
//   · 「还款」与「分期还款」合并到这一个按钮：弹窗内分「还款 / 分期还款」两个页签，
//     原分期还款表单/估算整体搬进来。
import { computed, ref, watch } from 'vue'
import Modal from './Modal.vue'
import { payCardStatement, updateCard, type CreditCard } from '../api/reminder'
import { formatCents, parseYuanToCents } from '../utils/card'
import {
  estimateInstallment, findInstallmentRule, type InstallmentEstimate, type RateRange,
} from '../data/card-installment-rules'

const props = defineProps<{ modelValue: boolean; card: CreditCard | null }>()
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [result: { kind: 'repay' | 'installment' | 'clear'; message: string }]
}>()

const tab = ref<'repay' | 'installment'>('repay')
const amountYuan = ref('')
const installmentPeriods = ref(12)
const installmentPaid = ref(0)
const installmentPrincipalYuan = ref('')
const installmentRateInput = ref('')
const busy = ref(false)
const error = ref('')

// 本期应还：手填银行账单优先（可能已含本期刷卡），没填才用本期刷卡合计。
const dueCents = computed(() => {
  const manual = props.card?.current?.amount_cents || 0
  return manual > 0 ? manual : (props.card?.current_charges_cents || 0)
})
const dueDate = computed(() => String(props.card?.current?.due_date || '').slice(0, 10))
const dialogTitle = computed(() => {
  const c = props.card
  if (!c) return '还款'
  return `还款 · ${c.bank || c.name || '信用卡'}${c.name && c.name !== c.bank ? ' ' + c.name : ''}`
})

const installmentRule = computed(() => findInstallmentRule(props.card?.bank || ''))
const installmentPeriodOptions = computed(() => {
  const list = [...installmentRule.value.periods]
  if (!list.includes(installmentPeriods.value)) list.push(installmentPeriods.value)
  return list.sort((a, b) => a - b)
})
const officialRateText = computed(() => {
  const raw = installmentRule.value.perPeriod[installmentPeriods.value]
  if (raw === undefined) return '未收录'
  const fmt = (v: number) => `${(v * 100).toFixed(2)}%`
  return Array.isArray(raw) ? `${fmt(raw[0])}–${fmt(raw[1])}` : fmt(raw as number)
})
const installmentOverrideRate = computed<number | null>(() => {
  const text = installmentRateInput.value.trim()
  if (!text) return null
  const value = Number(text)
  return Number.isFinite(value) && value > 0 ? value / 100 : null
})
const installmentEstimate = computed<InstallmentEstimate>(() => {
  const cents = parseYuanToCents(installmentPrincipalYuan.value)
  return estimateInstallment(
    installmentRule.value, cents, installmentPeriods.value, installmentPaid.value, installmentOverrideRate.value,
  )
})
function fmtRate(range: RateRange | null) {
  if (!range) return '—'
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`
  return range.min === range.max ? pct(range.min) : `${pct(range.min)}–${pct(range.max)}`
}

function initInstallment(card: CreditCard) {
  const rule = findInstallmentRule(card.bank)
  const hasPlan = Number(card.installment_periods || 0) > 0
  installmentPeriods.value = hasPlan
    ? Number(card.installment_periods)
    : (rule.periods.includes(12) ? 12 : rule.periods[0])
  installmentPaid.value = hasPlan ? Number(card.installment_paid || 0) : 0
  installmentPrincipalYuan.value = Number(card.installment_principal_cents || 0) > 0
    ? (Number(card.installment_principal_cents) / 100).toFixed(2)
    : (card.current?.amount_cents ? (card.current.amount_cents / 100).toFixed(2) : '')
  installmentRateInput.value = Number(card.installment_rate || 0) > 0 ? String(card.installment_rate) : ''
}

watch(() => props.modelValue, (open) => {
  if (!open) return
  tab.value = 'repay'
  amountYuan.value = (dueCents.value / 100).toFixed(2)
  busy.value = false
  error.value = ''
  if (props.card) initInstallment(props.card)
})

function close() {
  emit('update:modelValue', false)
}

async function submitRepay() {
  if (!props.card || busy.value) return
  const period = props.card.current?.period
  if (!period) return
  error.value = ''
  const cents = parseYuanToCents(amountYuan.value)
  if (!Number.isFinite(cents) || cents < 0) {
    error.value = '请输入不小于 0 的还款金额'
    return
  }
  busy.value = true
  try {
    const res = await payCardStatement(props.card.id, period, cents)
    if (res.data?.code === 0) {
      emit('saved', { kind: 'repay', message: `已记录还款 ¥${formatCents(cents)}（完成记录里也留了一笔）` })
      close()
    } else {
      error.value = res.data?.message || '记录还款失败'
    }
  } catch (err: any) {
    error.value = err.response?.data?.message || '记录还款失败'
  } finally {
    busy.value = false
  }
}

async function saveInstallment() {
  const card = props.card
  if (!card || busy.value) return
  error.value = ''
  busy.value = true
  try {
    await updateCard(card.id, {
      installment_periods: installmentPeriods.value,
      installment_paid: installmentPaid.value,
      installment_principal_cents: parseYuanToCents(installmentPrincipalYuan.value),
      installment_rate: installmentOverrideRate.value ? Number((installmentOverrideRate.value * 100).toFixed(4)) : 0,
    })
    emit('saved', { kind: 'installment', message: '分期计划已保存，卡面会显示当前第几期' })
    close()
  } catch (err: any) {
    error.value = err.response?.data?.message || '保存分期失败'
  } finally {
    busy.value = false
  }
}

async function clearInstallment() {
  const card = props.card
  if (!card || busy.value) return
  error.value = ''
  busy.value = true
  try {
    await updateCard(card.id, { installment_periods: 0 })
    emit('saved', { kind: 'clear', message: '已取消分期' })
    close()
  } catch (err: any) {
    error.value = err.response?.data?.message || '取消失败'
  } finally {
    busy.value = false
  }
}
</script>

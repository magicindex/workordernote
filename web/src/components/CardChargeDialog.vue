<template>
  <Modal :model-value="modelValue" size="md" :title="dialogTitle" @update:model-value="close">
    <div v-if="card" class="space-y-3">
      <p class="rounded-xl bg-muted/50 px-3 py-2 text-[11px] leading-5 text-muted-foreground" data-charge-rule>
        今天 {{ todayLabel }}：本笔将<b class="text-foreground">{{ previewText }}</b>。
        规则：账单日当天及之前计入<b class="text-foreground">本期还款</b>；账单日次日及以后计入<b class="text-foreground">下次账单金额</b>。
      </p>
      <label class="block">
        <span class="text-xs font-bold text-foreground">刷卡金额（元）</span>
        <input
          v-model="amountYuan"
          class="input-field mt-1.5 !py-2"
          inputmode="decimal"
          placeholder="例如 128.50"
          data-charge-amount
          @keydown.enter.prevent="submit"
        />
      </label>
      <label class="block">
        <span class="text-xs font-bold text-foreground">刷卡备注</span>
        <input
          v-model="note"
          class="input-field mt-1.5 !py-2"
          maxlength="200"
          placeholder="例如 超市采购"
          data-charge-note
          @keydown.enter.prevent="submit"
        />
      </label>
      <p v-if="error" class="text-xs text-rose-500" data-charge-error>{{ error }}</p>
      <div class="flex gap-3 pt-1">
        <button type="button" class="btn-secondary flex-1" @click="close">取消</button>
        <button type="button" class="btn-primary flex-1" :disabled="busy" data-charge-save @click="submit">
          {{ busy ? '保存中…' : '保存' }}
        </button>
      </div>
    </div>
  </Modal>
</template>

<script setup lang="ts">
// 信用卡「刷卡」弹窗（用户 2026-12-17）：只填金额与备注；归属账单期由服务端按
// 「今天相对当前账单期的账单日」计算（账单日当天及之前→本期，次日及以后→下次）。
import { computed, ref, watch } from 'vue'
import Modal from './Modal.vue'
import { createCardCharge, type CardChargeCreated, type CreditCard } from '../api/reminder'
import { parseYuanToCents } from '../utils/card'

const props = defineProps<{ modelValue: boolean; card: CreditCard | null }>()
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [result: CardChargeCreated]
}>()

const amountYuan = ref('')
const note = ref('')
const busy = ref(false)
const error = ref('')

const pad = (n: number) => String(n).padStart(2, '0')
const todayLabel = computed(() => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
})
const dialogTitle = computed(() => {
  const c = props.card
  if (!c) return '刷卡'
  return `刷卡 · ${c.bank || c.name || '信用卡'}${c.name && c.name !== c.bank ? ' ' + c.name : ''}`
})
/** 与服务端同一口径的预览：今天 ≤ 当前账单期账单日 → 本期；否则下一期。 */
const assignment = computed(() => {
  const cur = props.card?.current
  if (!cur?.statement_date) return null
  // Go 的 time.Time 序列化带时分秒（2026-12-16T00:00:00+08:00），只取日期部分比较/解析。
  const statementDate = String(cur.statement_date).slice(0, 10)
  if (todayLabel.value <= statementDate) return { bucket: 'current' as const, period: cur.period }
  const d = new Date(statementDate + 'T00:00:00')
  if (Number.isNaN(d.getTime())) return null
  const y = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear()
  const m = d.getMonth() === 11 ? 1 : d.getMonth() + 2
  return { bucket: 'next' as const, period: `${y}-${pad(m)}` }
})
const previewText = computed(() =>
  assignment.value?.bucket === 'next'
    ? `计入下次账单（${assignment.value.period}）`
    : `计入本期还款（${assignment.value?.period || ''}）`,
)

watch(() => props.modelValue, (open) => {
  if (!open) return
  amountYuan.value = ''
  note.value = ''
  busy.value = false
  error.value = ''
})

function close() {
  emit('update:modelValue', false)
}

async function submit() {
  if (!props.card || busy.value) return
  error.value = ''
  const cents = parseYuanToCents(amountYuan.value)
  if (!Number.isFinite(cents) || cents <= 0) {
    error.value = '请输入大于 0 的刷卡金额'
    return
  }
  busy.value = true
  try {
    const res = await createCardCharge(props.card.id, { amount_cents: cents, note: note.value.trim() })
    if (res.data?.code === 0 && res.data.data) {
      emit('saved', res.data.data as CardChargeCreated)
      close()
    } else {
      error.value = res.data?.message || '记录刷卡失败'
    }
  } catch (err: any) {
    error.value = err.response?.data?.message || '记录刷卡失败'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    title="选择图标"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <p class="text-xs leading-5 text-muted-foreground">
      选一个图标作为「{{ targetName }}」的图标；侧栏、手机清单与对应页面会一起变。
    </p>
    <div class="mt-3 max-h-[56vh] overflow-y-auto pr-1">
      <div class="grid grid-cols-5 gap-2 sm:grid-cols-8" role="radiogroup" :aria-label="`${targetName}图标`">
        <button
          v-for="icon in LIST_ICONS"
          :key="icon.key"
          type="button"
          role="radio"
          :aria-checked="picked === icon.key ? 'true' : 'false'"
          :aria-label="icon.label"
          :title="icon.label"
          class="flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1.5 py-2 transition"
          :class="picked === icon.key
            ? 'border-amber-400/70 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            : 'border-border/70 text-muted-foreground hover:border-amber-400/50 hover:text-foreground'"
          :data-icon-option="icon.key"
          @click="picked = icon.key"
        >
          <ListIcon :name="icon.key" :size="20" />
          <span class="max-w-full truncate text-[10px] font-semibold leading-3">{{ icon.label }}</span>
        </button>
      </div>
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
      <button type="button" class="btn-secondary !h-9 !px-3 text-xs" data-icon-reset @click="resetDefault">
        恢复默认图标
      </button>
      <span class="ml-auto flex items-center gap-2">
        <button type="button" class="btn-secondary !h-9 !px-4 text-xs" @click="emit('update:modelValue', false)">取消</button>
        <button
          type="button"
          class="btn-primary !h-9 !px-4 text-xs"
          :disabled="!picked"
          data-icon-confirm
          @click="confirm"
        >使用这个图标</button>
      </span>
    </div>
  </Modal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import Modal from './Modal.vue'
import ListIcon from './ListIcon.vue'
import { LIST_ICONS } from '../utils/list-icons'

const props = withDefaults(defineProps<{
  modelValue: boolean
  current?: string
  defaultIcon?: string
  /** 弹窗里显示的目标栏目名（工作提醒 / 课程表 / …） */
  targetName?: string
}>(), {
  current: 'workplan',
  defaultIcon: 'workplan',
  targetName: '栏目',
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  select: [icon: string]
}>()

const picked = ref(props.current || props.defaultIcon)

watch(() => props.modelValue, (open) => {
  if (open) picked.value = props.current || props.defaultIcon
})
watch(() => props.current, (value) => {
  if (props.modelValue) picked.value = value || props.defaultIcon
})

function confirm() {
  if (!picked.value) return
  emit('select', picked.value)
  emit('update:modelValue', false)
}

function resetDefault() {
  emit('select', props.defaultIcon)
  emit('update:modelValue', false)
}
</script>

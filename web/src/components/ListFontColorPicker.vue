<template>
  <div>
    <span class="text-xs font-bold text-foreground">字体颜色</span>
    <p class="mt-1 text-[11px] leading-4 text-muted-foreground">
      清单里的任务标题文字颜色；默认跟随主题，每个清单可单独设置。
    </p>
    <div class="mt-2 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="字体颜色">
      <button
        type="button"
        role="radio"
        :aria-checked="selected === ''"
        aria-label="跟随主题"
        title="跟随主题"
        class="flex h-9 w-9 items-center justify-center rounded-full border-2 transition"
        :class="selected === '' ? 'border-foreground/60 scale-105' : 'border-transparent hover:scale-105'"
        data-list-font-color="theme"
        @click="emit('update:modelValue', '')"
      >
        <span class="flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-[10px] font-black text-background">A</span>
      </button>
      <button
        v-for="color in LIST_COLOR_NAMES"
        :key="color"
        type="button"
        role="radio"
        :aria-checked="selected === color"
        :aria-label="listColorLabel(color)"
        :title="listColorLabel(color)"
        class="flex h-9 w-9 items-center justify-center rounded-full border-2 transition"
        :class="selected === color ? 'border-foreground/60 scale-105' : 'border-transparent hover:scale-105'"
        :data-list-font-color="color"
        @click="emit('update:modelValue', color)"
      >
        <span class="h-6 w-6 rounded-full" :style="{ background: listColorHex(color) }"></span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { LIST_COLOR_NAMES, listColorHex, listColorLabel, type ListColorName } from '../utils/list-colors'

const props = defineProps<{
  /** 空串＝跟随主题；其余为 list-colors 里的色名 */
  modelValue: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const selected = computed<ListColorName | ''>(() =>
  LIST_COLOR_NAMES.includes(props.modelValue as ListColorName) ? props.modelValue as ListColorName : '',
)
</script>

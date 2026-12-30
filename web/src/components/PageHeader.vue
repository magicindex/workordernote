<template>
  <div class="flex flex-wrap items-start justify-between gap-3">
    <div class="flex min-w-0 items-start gap-3 sm:flex-1">
      <span
        v-if="icon"
        class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
        :class="iconTone"
        data-page-icon
      >
        <ListIcon :name="icon" :size="20" />
      </span>
      <div class="min-w-0">
        <h1 class="page-on-bg text-xl font-display font-bold text-foreground">{{ title }}</h1>
        <p v-if="description" class="page-on-bg-muted text-sm text-muted-foreground mt-1">{{ description }}</p>
      </div>
    </div>
    <div v-if="$slots.actions" class="flex items-center gap-2 shrink-0">
      <slot name="actions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import ListIcon from './ListIcon.vue'

withDefaults(
  defineProps<{
    title: string
    description?: string
    /** 可选的页头图标（图标库 key）；不传时保持原来的纯文字页头 */
    icon?: string
    /** 页头图标的底色与字色（默认品牌色）；工作提醒等固定栏目可传入自己的配色 */
    iconTone?: string
  }>(),
  { description: '', icon: '', iconTone: 'bg-brand-500/10 text-brand-600 dark:text-brand-300' },
)
</script>

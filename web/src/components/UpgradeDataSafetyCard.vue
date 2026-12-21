<template>
  <section class="surface rounded-2xl p-4 sm:p-6" data-upgrade-data-card>
    <div class="flex items-start gap-3.5">
      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-300">
        <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M12 3.5 5 6.2v5c0 4.4 2.8 7.7 7 9.3 4.2-1.6 7-4.9 7-9.3v-5L12 3.5Z" stroke-width="1.7" stroke-linejoin="round"/>
          <path d="m9 11.7 2 2 4-4.1" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="text-sm font-bold text-foreground">升级软件是否会丢失数据</h3>
          <span class="badge bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" data-upgrade-data-answer>正常升级不会丢</span>
        </div>
        <p class="mt-1 text-sm leading-relaxed text-muted-foreground" data-upgrade-data-summary>
          只要升级时保留数据目录，账号、任务、记事、信用卡、课程表、养车录、仪式感卡片、上传图片与个人偏好都会保留；
          数据库结构有变化时会在启动时自动迁移。
        </p>

        <div class="mt-3 rounded-xl border border-border/70 bg-muted/30 p-3.5">
          <p class="text-[11px] font-bold text-foreground">升级前建议</p>
          <ul class="mt-1.5 space-y-1.5 text-xs leading-5 text-muted-foreground">
            <li class="flex gap-2">
              <span class="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500/70"></span>
              <span>
                先做一次备份：
                <RouterLink
                  v-if="authStore.isAdmin"
                  to="/admin/configs"
                  class="font-semibold text-brand-600 hover:underline dark:text-brand-300"
                  data-upgrade-data-backup
                >系统配置 → 数据备份</RouterLink>
                <span v-else data-upgrade-data-backup-note>请管理员在「系统配置 → 数据备份」里操作</span>
                ，升级出问题可按备份恢复。
              </span>
            </li>
            <li class="flex gap-2">
              <span class="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500/70"></span>
              <span>升级或重建时保留数据目录 / 数据卷；卸载时如果选择「删除数据 / 清除数据卷」，数据才会丢失。</span>
            </li>
            <li class="flex gap-2">
              <span class="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500/70"></span>
              <span>不支持降级到旧版本：数据库结构比程序新时，程序会拒绝启动，避免损坏数据。</span>
            </li>
            <li class="flex gap-2">
              <span class="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500/70"></span>
              <span>从旧版「直接端口」安装切换到飞牛应用中心版时，数据目录规则不同，按升级迁移说明移动旧数据。</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useAuthStore } from '../stores/auth'

const authStore = useAuthStore()
</script>

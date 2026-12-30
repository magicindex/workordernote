import request from './request'

/** 工作提醒的一条主任务/子任务（kind=work 的提醒，见 server/reminder/work.go）。 */
export interface WorkTask {
  id: number
  parent_id: number
  title: string
  notes: string
  due_at: string | null
  repeat_rule: string
  repeat_notify_minutes: number
  /** 自己保存的进度（0–100）；主任务有子任务时由子任务平均得出 */
  progress: number
  /** 展示用进度：有子任务时按子任务平均 */
  effective_progress: number
  completed_at: string | null
  effective_completed: boolean
  position: number
  version: number
  children: WorkTask[]
}

export interface WorkStats {
  main_tasks: number
  subtasks: number
  open: number
  completed: number
  overdue: number
}

export interface WorkTasksPayload {
  tasks: WorkTask[]
  stats: WorkStats
}

export interface WorkTaskInput {
  title: string
  notes?: string
  parent_id?: number
  due_at?: string | null
  repeat_rule?: string
  repeat_notify_minutes?: number
  progress?: number
  version?: number
}

export const getWorkTasks = () => request.get('/api/reminder/work/tasks')
export const createWorkTask = (payload: WorkTaskInput) => request.post('/api/reminder/work/tasks', payload)
export const updateWorkTask = (id: number, payload: WorkTaskInput) => request.patch(`/api/reminder/work/tasks/${id}`, payload)
export const setWorkTaskProgress = (id: number, progress: number) => request.post(`/api/reminder/work/tasks/${id}/progress`, { progress })
export const deleteWorkTask = (id: number) => request.delete(`/api/reminder/work/tasks/${id}`)

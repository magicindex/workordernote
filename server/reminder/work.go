package reminder

import (
	"errors"
	"strings"
	"time"

	"smallgo/server/response"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// 「工作提醒」是侧栏「系统清单」里的一个固定页面（用户 2026-12-30 要求）：
//
//	一个主任务，下面可以挂多个子任务；每个子任务单独设提醒时间、完成进度
//	（0–100）与重复提醒周期/间隔。只有单主任务（没有子任务）时，主任务自己
//	设置提醒时间与周期。
//
// 实现上它仍然复用 reminders 表：kind=work 的行同样是提醒，所以「到点提醒、
// 重复、完成记录、双机同步、备份恢复」都沿用既有链路；区别只在组织方式：
//   - ParentID = 0 是主任务，> 0 指向所属主任务（只允许两层）；
//   - Progress 是完成进度，100 即完成；
//   - 主任务有子任务时，进度由子任务平均得出，它自己的提醒时间/周期会被清掉
//     （提醒交给各个子任务单独负责）；
//   - 主任务没有子任务时，它就是一条普通提醒，提醒时间/周期/进度都归它自己。
//
// 这些行统一落在 template=work 的隐藏清单里（不出现在 /lists 与普通清单视图），
// 普通列表/日历/统计/已完成页还会按 kind=work 把它们摘掉。
const (
	workBucketListName  = "工作提醒"
	workBucketIcon      = "work"
	workBucketListColor = "amber"
)

// ensureWorkBucket 取「工作提醒」这一栏，没有就建一个。与记事本/仪式感栏目同一套写法：
// 先取现有 → 没有就建 → 并发/重复调用兜底（建之前再找一次，包括软删过的先找回）。
func ensureWorkBucket(db *gorm.DB, userID uint) (List, error) {
	var all []List
	if err := db.Where("user_id = ? AND template = ? AND deleted_at IS NULL", userID, listTemplateWork).
		Order("id ASC").Find(&all).Error; err != nil {
		return List{}, err
	}
	if len(all) > 0 {
		bucket := all[0]
		updates := map[string]interface{}{}
		if bucket.Name != workBucketListName {
			updates["name"] = workBucketListName
			bucket.Name = workBucketListName
		}
		if bucket.Icon != workBucketIcon {
			updates["icon"] = workBucketIcon
			bucket.Icon = workBucketIcon
		}
		if len(updates) > 0 {
			if err := db.Model(&List{}).Where("id = ?", bucket.ID).Updates(updates).Error; err != nil {
				return List{}, err
			}
		}
		return bucket, nil
	}
	// 曾经被删掉的「工作提醒」栏目先找回来，避免反复新建出第二条同名清单。
	var old List
	if err := db.Where("user_id = ? AND template = ?", userID, listTemplateWork).
		Order("id ASC").First(&old).Error; err == nil {
		if err := db.Model(&List{}).Where("id = ?", old.ID).
			Updates(map[string]interface{}{
				"deleted_at": nil, "name": workBucketListName,
				"icon": workBucketIcon, "template": listTemplateWork,
			}).Error; err != nil {
			return List{}, err
		}
		old.DeletedAt = nil
		old.Name = workBucketListName
		old.Icon = workBucketIcon
		return old, nil
	}
	var maxPos int
	if err := db.Model(&List{}).Where("user_id = ?", userID).
		Select("COALESCE(MAX(position), 0)").Scan(&maxPos).Error; err != nil {
		return List{}, err
	}
	created := List{
		UserID: userID, Name: workBucketListName, Color: workBucketListColor,
		Icon: workBucketIcon, Position: maxPos + 1, Template: listTemplateWork,
	}
	if err := db.Create(&created).Error; err != nil {
		// 并发下可能已经有另一个请求建好了：再找一次，有就用它。
		var existing List
		if findErr := db.Where("user_id = ? AND template = ? AND deleted_at IS NULL", userID, listTemplateWork).
			Order("id ASC").First(&existing).Error; findErr == nil {
			return existing, nil
		}
		return List{}, err
	}
	return created, nil
}

const maxWorkProgress = 100

func clampWorkProgress(p int) int {
	if p < 0 {
		return 0
	}
	if p > maxWorkProgress {
		return maxWorkProgress
	}
	return p
}

// workTaskProgressValue 是一条工作提醒自己的进度：已完成直接算 100，
// 主任务的派生进度由 recomputeWorkParent 写回 Progress，这里也按 100 兜底。
func workTaskProgressValue(r Reminder) int {
	if r.CompletedAt != nil {
		return maxWorkProgress
	}
	return clampWorkProgress(r.Progress)
}

// WorkStatsDTO 是工作提醒页头部的计数。
type WorkStatsDTO struct {
	MainTasks int `json:"main_tasks"`
	Subtasks  int `json:"subtasks"`
	Open      int `json:"open"`
	Completed int `json:"completed"`
	Overdue   int `json:"overdue"`
}

// WorkTaskDTO 是工作提醒的一条主任务/子任务。EffectiveProgress 是有子任务时
// 按子任务平均得出的进度；EffectiveCompleted 同理。
type WorkTaskDTO struct {
	ID       uint       `json:"id"`
	ParentID uint       `json:"parent_id"`
	Title    string     `json:"title"`
	Notes    string     `json:"notes"`
	DueAt    *time.Time `json:"due_at"`
	// StartAt/EndAt 是主任务的时间段（只有主任务有；子任务仍用 DueAt 单个时间）。
	// 主任务有子任务时，子任务的提醒时间被限制在这个时间段内。存储时按本地日
	// 00:00 / 23:59:59 归一化，前端仍按日期显示和选择。
	StartAt             *time.Time `json:"start_at"`
	EndAt               *time.Time `json:"end_at"`
	RepeatRule          string     `json:"repeat_rule"`
	RepeatNotifyMinutes int        `json:"repeat_notify_minutes"`
	Progress            int        `json:"progress"`
	EffectiveProgress   int        `json:"effective_progress"`
	CompletedAt         *time.Time `json:"completed_at"`
	EffectiveCompleted  bool       `json:"effective_completed"`
	// WaitingNextCycle：这一轮已经结束，正等下一次循环到达（仅循环任务/全部结束的卡片）。
	// NextCycleAt 是它恢复活动的提醒时间；到达后 waiting 变 false、颜色恢复。
	WaitingNextCycle bool          `json:"waiting_next_cycle"`
	NextCycleAt      *time.Time    `json:"next_cycle_at"`
	Position         int           `json:"position"`
	Version          uint          `json:"version"`
	Children         []WorkTaskDTO `json:"children"`
}

type workTaskInput struct {
	Title               string     `json:"title"`
	Notes               string     `json:"notes"`
	ParentID            uint       `json:"parent_id"`
	DueAt               *time.Time `json:"due_at"`
	StartAt             *time.Time `json:"start_at"`
	EndAt               *time.Time `json:"end_at"`
	RepeatRule          string     `json:"repeat_rule"`
	RepeatNotifyMinutes int        `json:"repeat_notify_minutes"`
	Progress            *int       `json:"progress"`
	Version             uint       `json:"version"`
}

// workOrderInput 是「拖动排序」提交的同级任务顺序。parent_id=0 表示主任务之间，
// >0 表示某个主任务下的子任务；ids 必须是当前这一级全部任务的 id（不允许只交一部分，
// 否则少交的那些会被挤到末尾，顺序会莫名其妙变）。
type workOrderInput struct {
	ParentID uint   `json:"parent_id"`
	IDs      []uint `json:"ids"`
}

func normalizeWorkText(title, notes string) (string, string, error) {
	title = strings.TrimSpace(title)
	notes = strings.TrimSpace(notes)
	if title == "" {
		return "", "", errors.New("请输入任务标题")
	}
	if len([]rune(title)) > 200 {
		return "", "", errors.New("任务标题不能超过 200 个字符")
	}
	if len([]rune(notes)) > 5000 {
		return "", "", errors.New("备注不能超过 5000 个字符")
	}
	return title, notes, nil
}

// normalizeWorkSchedule 校验并规范化提醒时间/重复周期/重复提醒间隔。
// 没设提醒时间时，重复周期与间隔一律清空（没有提醒时间的「周期」没有意义）。
func normalizeWorkSchedule(in *workTaskInput) error {
	if in.RepeatRule == "" {
		in.RepeatRule = "none"
	}
	if !repeatRules[in.RepeatRule] {
		return errors.New("重复周期无效")
	}
	if in.RepeatRule != "none" && in.DueAt == nil {
		return errors.New("请先选择提醒时间，再设置重复周期")
	}
	if in.RepeatNotifyMinutes < 0 || in.RepeatNotifyMinutes > 60*24*31 {
		return errors.New("重复提醒间隔无效，最长 31 天")
	}
	if in.DueAt == nil {
		in.RepeatRule = "none"
		in.RepeatNotifyMinutes = 0
	}
	return nil
}

// normalizeWorkRange 校验/归一化主任务时间段。按天使用：开始取本地 00:00，
// 结束取本地 23:59:59；子任务可以在时间段内的任意时间。
func normalizeWorkRange(startAt, endAt *time.Time) (*time.Time, *time.Time, error) {
	if startAt == nil && endAt == nil {
		return nil, nil, nil
	}
	if startAt == nil || endAt == nil {
		return nil, nil, errors.New("请同时设置主任务时间段的开始和结束日期")
	}
	loc := shanghai()
	startLocal := startAt.In(loc)
	endLocal := endAt.In(loc)
	start := time.Date(startLocal.Year(), startLocal.Month(), startLocal.Day(), 0, 0, 0, 0, loc)
	end := time.Date(endLocal.Year(), endLocal.Month(), endLocal.Day(), 23, 59, 59, 0, loc)
	if !end.After(start) {
		return nil, nil, errors.New("主任务时间段的结束日期不能早于开始日期")
	}
	return &start, &end, nil
}

// validateWorkChildDue 校验子任务提醒时间是否落在主任务时间段内。
// 时间段未设置，或子任务没有提醒时间时，不限制。
func validateWorkChildDue(parent Reminder, due *time.Time) error {
	if due == nil || parent.StartAt == nil || parent.EndAt == nil {
		return nil
	}
	if due.Before(*parent.StartAt) || due.After(*parent.EndAt) {
		return errors.New("子任务提醒时间必须在主任务时间段内")
	}
	return nil
}

// loadWorkParent 校验父任务：必须是同一用户、未删除、kind=work 的主任务（不能再挂一层）。
func loadWorkParent(db *gorm.DB, userID, parentID uint) (Reminder, error) {
	var parent Reminder
	if err := db.Where("id = ? AND user_id = ? AND deleted_at IS NULL", parentID, userID).First(&parent).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return parent, errors.New("主任务不存在")
		}
		return parent, err
	}
	if parent.Kind != KindWork || parent.ParentID != 0 {
		return parent, errors.New("只能挂在主任务下")
	}
	return parent, nil
}

// workDefaultChannels 新建工作提醒时使用的渠道：沿用用户的「默认提醒渠道」偏好，
// 没配/配错时只走站内消息（与新建普通提醒的默认一致）。
func workDefaultChannels(db *gorm.DB, userID uint) []string {
	raw := userConfigValue(db, userID, "reminder_default_channels")
	out := make([]string, 0, 2)
	seen := map[string]bool{}
	for _, part := range strings.Split(raw, ",") {
		ch := strings.ToLower(strings.TrimSpace(part))
		if !supportedChannels[ch] || seen[ch] {
			continue
		}
		seen[ch] = true
		out = append(out, ch)
	}
	if len(out) == 0 {
		return []string{ChannelInApp}
	}
	return out
}

func workChannelsOf(db *gorm.DB, userID, reminderID uint) ([]string, error) {
	var rows []ReminderChannel
	if err := db.Where("reminder_id = ? AND user_id = ? AND enabled = ?", reminderID, userID, true).
		Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]string, 0, len(rows))
	for _, row := range rows {
		out = append(out, row.Channel)
	}
	return out, nil
}

// clearWorkMainSchedule 把主任务自己的提醒时间清掉：一旦挂了子任务，提醒改由
// 各子任务分别负责，主任务不再单独发一次通知。
//
// preserveRepeat 用于「主任务已经有子任务、本次只是再加一个子任务」的场景：
// 这时主任务的 repeat_rule 是整组重复周期，要保留；首次给单主任务挂子任务时，
// 它原来的周期属于主任务自己，要清掉，由子任务接替。
func clearWorkMainSchedule(tx *gorm.DB, parent *Reminder, preserveRepeat bool) error {
	repeat := "none"
	if preserveRepeat && parent.RepeatRule != "" {
		repeat = parent.RepeatRule
	}
	if parent.DueAt == nil && parent.RepeatRule == repeat && parent.RepeatNotifyMinutes == 0 && parent.SnoozedUntil == nil {
		return nil
	}
	now := time.Now()
	updates := map[string]interface{}{
		"due_at": nil, "repeat_rule": repeat, "repeat_notify_minutes": 0,
		"snoozed_until": nil, "version": gorm.Expr("version + 1"), "updated_at": now,
	}
	if err := tx.Model(&Reminder{}).Where("id = ?", parent.ID).Updates(updates).Error; err != nil {
		return err
	}
	if err := tx.Model(&DeliveryJob{}).
		Where("reminder_id = ? AND user_id = ? AND status IN ?", parent.ID, parent.UserID, []string{"pending", "retry"}).
		Update("status", "cancelled").Error; err != nil {
		return err
	}
	parent.DueAt = nil
	parent.RepeatRule = repeat
	parent.RepeatNotifyMinutes = 0
	parent.SnoozedUntil = nil
	parent.Version++
	return nil
}

// workAdvanceOccurrence 按重复周期把时间往后推 count 次。
func workAdvanceOccurrence(t time.Time, rule string, count int) time.Time {
	for i := 0; i < count; i++ {
		t = nextOccurrence(t, rule)
	}
	return t
}

// workGroupAnchor 取整组循环的锚点：有主任务时间段就用时间段开始日期，
// 否则用最早的那个子任务提醒时间。
func workGroupAnchor(parent Reminder, children []Reminder) (time.Time, bool) {
	if parent.StartAt != nil && parent.EndAt != nil {
		return *parent.StartAt, true
	}
	var earliest *time.Time
	for i := range children {
		if children[i].DueAt == nil {
			return time.Time{}, false
		}
		if earliest == nil || children[i].DueAt.Before(*earliest) {
			earliest = children[i].DueAt
		}
	}
	if earliest == nil {
		return time.Time{}, false
	}
	return *earliest, true
}

// workGroupAdvanceCount 计算从锚点往后再走几个周期才会落到 now 之后。
func workGroupAdvanceCount(anchor time.Time, rule string, now time.Time) (int, error) {
	cur := anchor
	for count := 1; count <= 10000; count++ {
		cur = nextOccurrence(cur, rule)
		if cur.After(now) {
			return count, nil
		}
	}
	return 0, errors.New("重复周期计算失败")
}

// rollWorkGroupCycle 在整组子任务全部完成时把整组滚动到下一轮：
//   - 每个子任务写一条本轮完成记录，提醒时间按主任务周期顺延；
//   - 子任务清空完成状态与进度（下一轮从 0 开始）；
//   - 主任务时间段（如果设置了）按同一周期顺延，主任务自己不留提醒时间。
//
// 滚动后子任务不再单独滚动自己的周期；loadWorkWaiting 会按「整组是否
// 等待下一轮」统一把它们显示成完成态，到下轮开始再一起恢复。
func rollWorkGroupCycle(tx *gorm.DB, userID uint, parent *Reminder, children []Reminder, now time.Time) error {
	rule := parent.RepeatRule
	if rule == "" || rule == "none" {
		return nil
	}
	for i := range children {
		if children[i].DueAt == nil {
			return errors.New("整组重复需要每个子任务都有提醒时间")
		}
	}
	anchor, ok := workGroupAnchor(*parent, children)
	if !ok {
		return errors.New("整组重复需要每个子任务都有提醒时间")
	}
	count, err := workGroupAdvanceCount(anchor, rule, now)
	if err != nil {
		return err
	}
	hasRange := parent.StartAt != nil && parent.EndAt != nil
	var newStart, newEnd *time.Time
	if hasRange {
		ns := workAdvanceOccurrence(*parent.StartAt, rule, count)
		ne := workAdvanceOccurrence(*parent.EndAt, rule, count)
		newStart, newEnd = &ns, &ne
	}
	for i := range children {
		child := children[i]
		oldDue := *child.DueAt
		completedAt := now
		if child.CompletedAt != nil {
			completedAt = *child.CompletedAt
		}
		// 某些历史数据可能已经在自己的周期里写过同一次完成记录，避免重复写。
		var history []Completion
		if err := tx.Where("reminder_id = ?", child.ID).Find(&history).Error; err != nil {
			return err
		}
		duplicate := false
		for _, row := range history {
			if row.ScheduledFor != nil && row.ScheduledFor.Equal(oldDue) {
				duplicate = true
				break
			}
		}
		if !duplicate {
			record := Completion{
				ReminderID: child.ID, UserID: userID, ScheduledFor: &oldDue,
				CompletedAt: completedAt, TitleSnapshot: child.Title, Note: child.CompletedNote,
			}
			if err := tx.Create(&record).Error; err != nil {
				return err
			}
		}
		newDue := workAdvanceOccurrence(oldDue, rule, count)
		updates := map[string]interface{}{
			"due_at": newDue, "completed_at": nil, "completed_note": "", "snoozed_until": nil,
			"progress": 0, "version": gorm.Expr("version + 1"), "updated_at": now,
		}
		if err := tx.Model(&Reminder{}).Where("id = ?", child.ID).Updates(updates).Error; err != nil {
			return err
		}
		child.DueAt = &newDue
		child.CompletedAt = nil
		child.CompletedNote = ""
		child.SnoozedUntil = nil
		child.Progress = 0
		child.Version++
		child.UpdatedAt = now
		if err := retireDueNotifications(tx, userID, child.ID, now); err != nil {
			return err
		}
		channels, err := workChannelsOf(tx, userID, child.ID)
		if err != nil {
			return err
		}
		if err := rebuildJobs(tx, child, channels); err != nil {
			return err
		}
	}
	parentUpdates := map[string]interface{}{
		"progress": 0, "completed_at": nil, "completed_note": "", "due_at": nil,
		"repeat_notify_minutes": 0, "snoozed_until": nil,
		"version": gorm.Expr("version + 1"), "updated_at": now,
	}
	if newStart != nil {
		parentUpdates["start_at"] = newStart
		parentUpdates["end_at"] = newEnd
	}
	if err := tx.Model(&Reminder{}).Where("id = ?", parent.ID).Updates(parentUpdates).Error; err != nil {
		return err
	}
	parent.Progress = 0
	parent.CompletedAt = nil
	parent.CompletedNote = ""
	parent.DueAt = nil
	parent.RepeatNotifyMinutes = 0
	parent.SnoozedUntil = nil
	parent.Version++
	parent.UpdatedAt = now
	if newStart != nil {
		parent.StartAt = newStart
		parent.EndAt = newEnd
	}
	if err := tx.Model(&DeliveryJob{}).
		Where("reminder_id = ? AND user_id = ? AND status IN ?", parent.ID, userID, []string{"pending", "retry"}).
		Update("status", "cancelled").Error; err != nil {
		return err
	}
	return retireDueNotifications(tx, userID, parent.ID, now)
}

// recomputeWorkParent 由子任务推导主任务的进度：平均子任务进度；全部子任务
// 完成时主任务也记为完成，否则清掉完成状态。主任务没有子任务时不动它（它就是
// 单主任务，进度与提醒时间归它自己）。
//
// 主任务带整组重复周期时，全部子任务完成一轮后不是结束，而是整组滚到下一轮。
func recomputeWorkParent(tx *gorm.DB, userID, parentID uint) error {
	var parent Reminder
	err := tx.Where("id = ? AND user_id = ? AND kind = ? AND deleted_at IS NULL", parentID, userID, KindWork).
		First(&parent).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	var children []Reminder
	if err := tx.Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, parent.ID).
		Find(&children).Error; err != nil {
		return err
	}
	if len(children) == 0 {
		// 最后一个子任务被删掉后，主任务回到单主任务模式；整组重复周期失去依据，
		// 不能继续挂在一个没有提醒时间的主任务上。
		if parent.DueAt == nil && parent.RepeatRule != "" && parent.RepeatRule != "none" {
			now := time.Now()
			if err := tx.Model(&Reminder{}).Where("id = ?", parent.ID).
				Updates(map[string]interface{}{
					"repeat_rule": "none", "repeat_notify_minutes": 0,
					"version": gorm.Expr("version + 1"), "updated_at": now,
				}).Error; err != nil {
				return err
			}
		}
		return nil
	}
	total := 0
	allDone := true
	for _, child := range children {
		p := workTaskProgressValue(child)
		total += p
		if p < maxWorkProgress {
			allDone = false
		}
	}
	derived := total / len(children)
	now := time.Now()
	groupRepeat := parent.RepeatRule != "" && parent.RepeatRule != "none"
	if allDone && groupRepeat {
		return rollWorkGroupCycle(tx, userID, &parent, children, now)
	}
	updates := map[string]interface{}{}
	if parent.Progress != derived {
		updates["progress"] = derived
	}
	if allDone && parent.CompletedAt == nil {
		updates["completed_at"] = now
	} else if !allDone && parent.CompletedAt != nil {
		updates["completed_at"] = nil
	}
	// 有子任务的主任务不再自己提醒；整组重复周期要保留，提醒时间/间隔仍要清掉。
	if parent.DueAt != nil || parent.RepeatNotifyMinutes != 0 || parent.SnoozedUntil != nil ||
		(!groupRepeat && parent.RepeatRule != "" && parent.RepeatRule != "none") {
		updates["due_at"] = nil
		if !groupRepeat {
			updates["repeat_rule"] = "none"
		}
		updates["repeat_notify_minutes"] = 0
		updates["snoozed_until"] = nil
		if err := tx.Model(&DeliveryJob{}).
			Where("reminder_id = ? AND user_id = ? AND status IN ?", parent.ID, userID, []string{"pending", "retry"}).
			Update("status", "cancelled").Error; err != nil {
			return err
		}
	}
	if len(updates) == 0 {
		return nil
	}
	updates["version"] = gorm.Expr("version + 1")
	updates["updated_at"] = now
	if err := tx.Model(&Reminder{}).Where("id = ?", parent.ID).Updates(updates).Error; err != nil {
		return err
	}
	return nil
}

func createWorkTask(db *gorm.DB, userID uint, in workTaskInput) (WorkTaskDTO, error) {
	title, notes, err := normalizeWorkText(in.Title, in.Notes)
	if err != nil {
		return WorkTaskDTO{}, err
	}
	in.Title, in.Notes = title, notes
	if err := normalizeWorkSchedule(&in); err != nil {
		return WorkTaskDTO{}, err
	}
	if in.ParentID == 0 {
		start, end, err := normalizeWorkRange(in.StartAt, in.EndAt)
		if err != nil {
			return WorkTaskDTO{}, err
		}
		in.StartAt, in.EndAt = start, end
	} else {
		// 时间段只属于主任务；子任务自己的时间只走 DueAt。
		in.StartAt, in.EndAt = nil, nil
	}
	progress := 0
	if in.Progress != nil {
		progress = clampWorkProgress(*in.Progress)
	}
	var newID uint
	err = db.Transaction(func(tx *gorm.DB) error {
		bucket, err := ensureWorkBucket(tx, userID)
		if err != nil {
			return err
		}
		var parent Reminder
		parentHadChildren := false
		if in.ParentID > 0 {
			parent, err = loadWorkParent(tx, userID, in.ParentID)
			if err != nil {
				return err
			}
			var existingChildren int64
			if err := tx.Model(&Reminder{}).
				Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, in.ParentID).
				Count(&existingChildren).Error; err != nil {
				return err
			}
			parentHadChildren = existingChildren > 0
			if parentHadChildren && parent.RepeatRule != "" && parent.RepeatRule != "none" && in.DueAt == nil {
				return errors.New("主任务已开启整组重复，子任务必须设置提醒时间")
			}
			if err := validateWorkChildDue(parent, in.DueAt); err != nil {
				return err
			}
		}
		var maxPos int
		if err := tx.Model(&Reminder{}).
			Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, in.ParentID).
			Select("COALESCE(MAX(position), 0)").Scan(&maxPos).Error; err != nil {
			return err
		}
		channels := workDefaultChannels(tx, userID)
		row := Reminder{
			UserID: userID, ListID: bucket.ID, Kind: KindWork,
			ParentID: in.ParentID, Progress: progress, Title: in.Title, Notes: in.Notes,
			DueAt: in.DueAt, StartAt: in.StartAt, EndAt: in.EndAt, RepeatRule: in.RepeatRule, Calendar: "solar",
			RepeatNotifyMinutes: in.RepeatNotifyMinutes, Version: 1, Position: maxPos + 1,
		}
		if progress >= maxWorkProgress {
			now := time.Now()
			row.Progress = maxWorkProgress
			row.CompletedAt = &now
		}
		if err := tx.Create(&row).Error; err != nil {
			return err
		}
		if err := replaceChannels(tx, row, SaveReminderInput{Channels: channels}); err != nil {
			return err
		}
		if err := rebuildJobs(tx, row, channels); err != nil {
			return err
		}
		newID = row.ID
		if in.ParentID > 0 {
			if err := clearWorkMainSchedule(tx, &parent, parentHadChildren); err != nil {
				return err
			}
			if err := recomputeWorkParent(tx, userID, parent.ID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return WorkTaskDTO{}, err
	}
	return getWorkTaskDTO(db, userID, newID)
}

func updateWorkTask(db *gorm.DB, userID, id uint, in workTaskInput) (WorkTaskDTO, error) {
	title, notes, err := normalizeWorkText(in.Title, in.Notes)
	if err != nil {
		return WorkTaskDTO{}, err
	}
	in.Title, in.Notes = title, notes
	err = db.Transaction(func(tx *gorm.DB) error {
		var existing Reminder
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("id = ? AND user_id = ? AND kind = ? AND deleted_at IS NULL", id, userID, KindWork).
			First(&existing).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("工作提醒不存在")
			}
			return err
		}
		if in.Version > 0 && existing.Version != in.Version {
			return errVersionConflict
		}
		hasChildren := false
		if existing.ParentID == 0 {
			var count int64
			if err := tx.Model(&Reminder{}).
				Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, existing.ID).
				Count(&count).Error; err != nil {
				return err
			}
			hasChildren = count > 0
		}
		existing.Title = in.Title
		existing.Notes = in.Notes
		if existing.ParentID == 0 {
			start, end, err := normalizeWorkRange(in.StartAt, in.EndAt)
			if err != nil {
				return err
			}
			existing.StartAt = start
			existing.EndAt = end
		} else {
			// 子任务没有自己的时间段；时间段只用来约束子任务的 DueAt。
			existing.StartAt = nil
			existing.EndAt = nil
			parent, err := loadWorkParent(tx, userID, existing.ParentID)
			if err != nil {
				return err
			}
			if parent.RepeatRule != "" && parent.RepeatRule != "none" && in.DueAt == nil {
				return errors.New("主任务已开启整组重复，子任务必须设置提醒时间")
			}
			if err := normalizeWorkSchedule(&in); err != nil {
				return err
			}
			if err := validateWorkChildDue(parent, in.DueAt); err != nil {
				return err
			}
			existing.DueAt = in.DueAt
			existing.RepeatRule = in.RepeatRule
			existing.RepeatNotifyMinutes = in.RepeatNotifyMinutes
			existing.Calendar = "solar"
			existing.SnoozedUntil = nil
		}
		if existing.ParentID == 0 && hasChildren {
			rule := in.RepeatRule
			if rule == "" {
				rule = "none"
			}
			if !repeatRules[rule] {
				return errors.New("重复周期无效")
			}
			if rule != "none" {
				var children []Reminder
				if err := tx.Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, existing.ID).
					Find(&children).Error; err != nil {
					return err
				}
				for _, child := range children {
					if child.DueAt == nil {
						return errors.New("整组重复需要每个子任务都有提醒时间")
					}
				}
			}
			existing.DueAt = nil
			existing.RepeatRule = rule
			existing.RepeatNotifyMinutes = 0
			existing.Calendar = "solar"
			existing.SnoozedUntil = nil
		} else if existing.ParentID == 0 && !hasChildren {
			if err := normalizeWorkSchedule(&in); err != nil {
				return err
			}
			existing.DueAt = in.DueAt
			existing.RepeatRule = in.RepeatRule
			existing.RepeatNotifyMinutes = in.RepeatNotifyMinutes
			existing.Calendar = "solar"
			existing.SnoozedUntil = nil
		}
		existing.Version++
		if err := tx.Save(&existing).Error; err != nil {
			return err
		}
		channels, err := workChannelsOf(tx, userID, existing.ID)
		if err != nil {
			return err
		}
		if err := rebuildJobs(tx, existing, channels); err != nil {
			return err
		}
		if existing.ParentID > 0 {
			return recomputeWorkParent(tx, userID, existing.ParentID)
		}
		if hasChildren {
			return recomputeWorkParent(tx, userID, existing.ID)
		}
		return nil
	})
	if err != nil {
		return WorkTaskDTO{}, err
	}
	return getWorkTaskDTO(db, userID, id)
}

// setWorkTaskProgress 设置完成进度：
//   - 100 = 完成（走既有完成链路：一次性任务记完成时间；重复任务记一次完成并滚到下一次）；
//   - <100 = 未完成（原来是已完成的先撤销完成，再写进度）；
//   - 有子任务的主任务进度由子任务平均得出，不接受手改。
func setWorkTaskProgress(db *gorm.DB, userID, id uint, progress int) (WorkTaskDTO, error) {
	progress = clampWorkProgress(progress)
	var existing Reminder
	if err := db.Where("id = ? AND user_id = ? AND kind = ? AND deleted_at IS NULL", id, userID, KindWork).
		First(&existing).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return WorkTaskDTO{}, errors.New("工作提醒不存在")
		}
		return WorkTaskDTO{}, err
	}
	if existing.ParentID == 0 {
		var count int64
		if err := db.Model(&Reminder{}).
			Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, existing.ID).
			Count(&count).Error; err != nil {
			return WorkTaskDTO{}, err
		}
		if count > 0 {
			return WorkTaskDTO{}, errors.New("主任务有子任务时，进度由子任务自动计算")
		}
	}
	groupRepeating := false
	if existing.ParentID > 0 {
		parent, err := loadWorkParent(db, userID, existing.ParentID)
		if err != nil {
			return WorkTaskDTO{}, err
		}
		groupRepeating = parent.RepeatRule != "" && parent.RepeatRule != "none"
	}
	if progress >= maxWorkProgress {
		if existing.CompletedAt == nil {
			var item ReminderDTO
			var err error
			if groupRepeating {
				// 整组重复时子任务只记「本次完成」，由主任务统一滚到下一轮；
				// 子任务自己的重复周期不生效，避免一轮还没完就各自滚走。
				item, err = completeReminderWithNoteAt(db, userID, id, "", time.Now(), true)
			} else {
				item, err = completeReminderWithNote(db, userID, id, "")
			}
			if err != nil {
				return WorkTaskDTO{}, err
			}
			existing = item.Reminder
		}
		// 重复任务完成一次后会滚到下一次，新的一次从 0 开始；一次性任务记为 100。
		next := maxWorkProgress
		if !groupRepeating && existing.RepeatRule != "" && existing.RepeatRule != "none" && existing.DueAt != nil {
			next = 0
		}
		if existing.Progress != next {
			existing.Progress = next
			existing.Version++
			if err := db.Model(&Reminder{}).Where("id = ?", existing.ID).
				Updates(map[string]interface{}{"progress": next, "version": existing.Version}).Error; err != nil {
				return WorkTaskDTO{}, err
			}
		}
	} else {
		if existing.CompletedAt != nil {
			item, err := restoreReminder(db, userID, id)
			if err != nil {
				return WorkTaskDTO{}, err
			}
			existing = item.Reminder
		}
		if existing.Progress != progress {
			existing.Progress = progress
			existing.Version++
			if err := db.Model(&Reminder{}).Where("id = ?", existing.ID).
				Updates(map[string]interface{}{"progress": progress, "version": existing.Version}).Error; err != nil {
				return WorkTaskDTO{}, err
			}
		}
	}
	if existing.ParentID > 0 {
		if err := recomputeWorkParent(db, userID, existing.ParentID); err != nil {
			return WorkTaskDTO{}, err
		}
	}
	return getWorkTaskDTO(db, userID, id)
}

func deleteWorkTask(db *gorm.DB, userID, id uint) error {
	var existing Reminder
	if err := db.Where("id = ? AND user_id = ? AND kind = ? AND deleted_at IS NULL", id, userID, KindWork).
		First(&existing).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("工作提醒不存在")
		}
		return err
	}
	if existing.ParentID == 0 {
		var children []Reminder
		if err := db.Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, existing.ID).
			Find(&children).Error; err != nil {
			return err
		}
		for _, child := range children {
			if err := deleteReminder(db, userID, child.ID); err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
		}
	}
	if err := deleteReminder(db, userID, existing.ID); err != nil {
		return err
	}
	if existing.ParentID > 0 {
		return recomputeWorkParent(db, userID, existing.ParentID)
	}
	return nil
}

// loadWorkWaiting 判断哪些循环任务「这一轮已完成、正等下一次循环」。
//
// 循环任务完成时，既有完成链路会写一条 completions 历史并把 due_at 滚到下一次；
// 此时 tasks 行本身是「未完成」的（CompletedAt 为空），直接看它只会觉得又变成 0%。
// 这里用「最近一次完成的 ScheduledFor 早于当前 due_at，且 due_at 还在未来」来识别它
// 正在等待下一轮：本轮算完成、卡片变灰；到 due_at 后 waiting 自然变 false、颜色恢复。
func loadWorkWaiting(db *gorm.DB, rows []Reminder, now time.Time) (map[uint]bool, error) {
	waiting := map[uint]bool{}
	if len(rows) == 0 {
		return waiting, nil
	}
	parentRepeat := map[uint]bool{}
	for _, row := range rows {
		if row.ParentID == 0 && row.RepeatRule != "" && row.RepeatRule != "none" {
			parentRepeat[row.ID] = true
		}
	}
	groupChildren := map[uint][]Reminder{}
	candidates := map[uint]bool{}
	for _, row := range rows {
		if row.DueAt != nil && row.RepeatRule != "" && row.RepeatRule != "none" {
			candidates[row.ID] = true
		}
		if row.ParentID > 0 && parentRepeat[row.ParentID] {
			groupChildren[row.ParentID] = append(groupChildren[row.ParentID], row)
			candidates[row.ID] = true
		}
	}
	if len(candidates) == 0 {
		return waiting, nil
	}
	ids := make([]uint, 0, len(candidates))
	for id := range candidates {
		ids = append(ids, id)
	}
	var completions []Completion
	if err := db.Where("reminder_id IN ?", ids).Order("completed_at DESC, id DESC").Find(&completions).Error; err != nil {
		return nil, err
	}
	latest := make(map[uint]Completion, len(completions))
	for _, completion := range completions {
		if _, ok := latest[completion.ReminderID]; ok {
			continue
		}
		latest[completion.ReminderID] = completion
	}
	for _, row := range rows {
		if row.RepeatRule == "" || row.RepeatRule == "none" || row.DueAt == nil {
			continue
		}
		completion, ok := latest[row.ID]
		if !ok || completion.ScheduledFor == nil {
			continue
		}
		if completion.ScheduledFor.Before(*row.DueAt) && row.DueAt.After(now) {
			waiting[row.ID] = true
		}
	}
	// 主任务开了整组重复时，一轮全部完成后的等待是「整组」的：以最早的那个
	// 子任务提醒时间为下一轮开始，所有子任务一起显示完成态；到点后一起恢复。
	// 这样不会出现主任务已经进入下一轮、部分子任务还停在等待态的情况。
	for _, children := range groupChildren {
		groupWaiting := len(children) > 0
		var earliest *time.Time
		for _, child := range children {
			if child.DueAt == nil || child.CompletedAt != nil {
				groupWaiting = false
				break
			}
			completion, ok := latest[child.ID]
			if !ok || completion.ScheduledFor == nil || !completion.ScheduledFor.Before(*child.DueAt) {
				groupWaiting = false
				break
			}
			if earliest == nil || child.DueAt.Before(*earliest) {
				earliest = child.DueAt
			}
		}
		if groupWaiting && earliest != nil && earliest.After(now) {
			groupWaiting = true
		} else {
			groupWaiting = false
		}
		for _, child := range children {
			waiting[child.ID] = groupWaiting
		}
	}
	return waiting, nil
}

func workTaskDTOFromRow(r Reminder, children []Reminder, waiting map[uint]bool) WorkTaskDTO {
	isWaiting := waiting[r.ID]
	dto := WorkTaskDTO{
		ID: r.ID, ParentID: r.ParentID, Title: r.Title, Notes: r.Notes,
		DueAt: r.DueAt, StartAt: r.StartAt, EndAt: r.EndAt,
		RepeatRule: r.RepeatRule, RepeatNotifyMinutes: r.RepeatNotifyMinutes,
		Progress: r.Progress, EffectiveProgress: workTaskProgressValue(r),
		CompletedAt: r.CompletedAt, EffectiveCompleted: r.CompletedAt != nil || isWaiting,
		WaitingNextCycle: isWaiting, Position: r.Position, Version: r.Version,
		Children: make([]WorkTaskDTO, 0, len(children)),
	}
	if isWaiting {
		dto.EffectiveProgress = maxWorkProgress
		dto.NextCycleAt = r.DueAt
	}
	if len(children) > 0 {
		total := 0
		allDone := true
		var nextCycle *time.Time
		for _, child := range children {
			childDTO := workTaskDTOFromRow(child, nil, waiting)
			dto.Children = append(dto.Children, childDTO)
			total += childDTO.EffectiveProgress
			if !childDTO.EffectiveCompleted {
				allDone = false
			}
			if childDTO.NextCycleAt != nil && (nextCycle == nil || childDTO.NextCycleAt.Before(*nextCycle)) {
				nextCycle = childDTO.NextCycleAt
			}
		}
		dto.EffectiveProgress = total / len(children)
		dto.EffectiveCompleted = allDone
		dto.NextCycleAt = nextCycle
		dto.WaitingNextCycle = allDone && nextCycle != nil
	}
	return dto
}

func listWorkTasks(db *gorm.DB, userID uint) ([]WorkTaskDTO, WorkStatsDTO, error) {
	var rows []Reminder
	if err := db.Where("user_id = ? AND kind = ? AND deleted_at IS NULL", userID, KindWork).
		Order("position ASC, id ASC").Find(&rows).Error; err != nil {
		return nil, WorkStatsDTO{}, err
	}
	waiting, err := loadWorkWaiting(db, rows, time.Now())
	if err != nil {
		return nil, WorkStatsDTO{}, err
	}
	childrenByParent := make(map[uint][]Reminder)
	mainRows := make([]Reminder, 0, len(rows))
	for _, row := range rows {
		if row.ParentID == 0 {
			mainRows = append(mainRows, row)
		} else {
			childrenByParent[row.ParentID] = append(childrenByParent[row.ParentID], row)
		}
	}
	now := time.Now()
	stats := WorkStatsDTO{MainTasks: len(mainRows)}
	tasks := make([]WorkTaskDTO, 0, len(mainRows))
	for _, mainRow := range mainRows {
		children := childrenByParent[mainRow.ID]
		dto := workTaskDTOFromRow(mainRow, children, waiting)
		tasks = append(tasks, dto)
		stats.Subtasks += len(dto.Children)
		countWorkStats(&stats, dto, now)
	}
	return tasks, stats, nil
}

func countWorkStats(stats *WorkStatsDTO, task WorkTaskDTO, now time.Time) {
	if task.EffectiveCompleted {
		stats.Completed++
	} else {
		stats.Open++
		if task.DueAt != nil && task.DueAt.Before(now) {
			stats.Overdue++
		}
	}
	for _, child := range task.Children {
		if child.EffectiveCompleted {
			stats.Completed++
		} else {
			stats.Open++
			if child.DueAt != nil && child.DueAt.Before(now) {
				stats.Overdue++
			}
		}
	}
}

func getWorkTaskDTO(db *gorm.DB, userID, id uint) (WorkTaskDTO, error) {
	var row Reminder
	if err := db.Where("id = ? AND user_id = ? AND kind = ? AND deleted_at IS NULL", id, userID, KindWork).
		First(&row).Error; err != nil {
		return WorkTaskDTO{}, err
	}
	var children []Reminder
	if row.ParentID == 0 {
		if err := db.Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, row.ID).
			Order("position ASC, id ASC").Find(&children).Error; err != nil {
			return WorkTaskDTO{}, err
		}
	}
	rows := make([]Reminder, 0, len(children)+1)
	if row.ParentID == 0 {
		rows = append(rows, row)
		rows = append(rows, children...)
	} else {
		// 子任务单独取 DTO 时也要带上父任务和同组兄弟：整组重复的等待状态
		// 需要按整组计算，只拿这一条子任务判断不出来。
		var parentRow Reminder
		if err := db.Where("id = ? AND user_id = ? AND kind = ? AND deleted_at IS NULL", row.ParentID, userID, KindWork).
			First(&parentRow).Error; err != nil {
			return WorkTaskDTO{}, err
		}
		var siblings []Reminder
		if err := db.Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, row.ParentID).
			Order("position ASC, id ASC").Find(&siblings).Error; err != nil {
			return WorkTaskDTO{}, err
		}
		rows = append(rows, parentRow)
		rows = append(rows, siblings...)
	}
	waiting, err := loadWorkWaiting(db, rows, time.Now())
	if err != nil {
		return WorkTaskDTO{}, err
	}
	return workTaskDTOFromRow(row, children, waiting), nil
}

// reorderWorkTasks 按前端提交的 id 顺序重写同级任务的 position。只允许同一用户、
// 同一父任务下的 kind=work 行；顺序有变时逐行推进 version/updated_at，双机同步才会
// 把新顺序带过去。顺序没变时直接返回，不产生无意义的同步改写。
func reorderWorkTasks(db *gorm.DB, userID, parentID uint, ids []uint) error {
	if len(ids) == 0 {
		return errors.New("缺少任务顺序")
	}
	if parentID > 0 {
		if _, err := loadWorkParent(db, userID, parentID); err != nil {
			return err
		}
	}
	var siblings []Reminder
	if err := db.Where("user_id = ? AND kind = ? AND parent_id = ? AND deleted_at IS NULL", userID, KindWork, parentID).
		Order("position ASC, id ASC").Find(&siblings).Error; err != nil {
		return err
	}
	if len(siblings) == 0 {
		return errors.New("没有可排序的任务")
	}
	if len(ids) != len(siblings) {
		return errors.New("任务顺序已变化，请刷新后重试")
	}
	valid := make(map[uint]bool, len(siblings))
	for _, sibling := range siblings {
		valid[sibling.ID] = true
	}
	seen := make(map[uint]bool, len(ids))
	for _, id := range ids {
		if !valid[id] || seen[id] {
			return errors.New("任务顺序已变化，请刷新后重试")
		}
		seen[id] = true
	}
	same := true
	for i, sibling := range siblings {
		if sibling.ID != ids[i] {
			same = false
			break
		}
	}
	if same {
		return nil
	}
	now := time.Now()
	return db.Transaction(func(tx *gorm.DB) error {
		for i, id := range ids {
			if err := tx.Model(&Reminder{}).
				Where("id = ? AND user_id = ? AND kind = ? AND parent_id = ?", id, userID, KindWork, parentID).
				Updates(map[string]interface{}{
					"position":   i + 1,
					"version":    gorm.Expr("version + 1"),
					"updated_at": now,
				}).Error; err != nil {
				return err
			}
		}
		return nil
	})
}

func handleReorderWorkTasks(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		var in workOrderInput
		if err := c.ShouldBindJSON(&in); err != nil {
			response.ErrorBadRequest(c, "排序参数无效")
			return
		}
		if err := reorderWorkTasks(db, currentUserID(c), in.ParentID, in.IDs); err != nil {
			writeServiceError(c, err)
			return
		}
		publishDataChanged(currentUserID(c), "reminder", "reordered", in.ParentID, originClientID(c))
		response.Success(c, gin.H{"ordered": len(in.IDs)})
	}
}

func handleListWorkTasks(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		tasks, stats, err := listWorkTasks(db, currentUserID(c))
		if err != nil {
			response.ErrorInternal(c, "读取工作提醒失败")
			return
		}
		response.Success(c, gin.H{"tasks": tasks, "stats": stats})
	}
}

func handleCreateWorkTask(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		var in workTaskInput
		if err := c.ShouldBindJSON(&in); err != nil {
			response.ErrorBadRequest(c, "工作提醒参数无效")
			return
		}
		item, err := createWorkTask(db, currentUserID(c), in)
		if err != nil {
			writeServiceError(c, err)
			return
		}
		publishDataChanged(currentUserID(c), "reminder", "created", item.ID, originClientID(c))
		response.Success(c, item)
	}
}

func handleUpdateWorkTask(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := parseID(c)
		if !ok {
			return
		}
		var in workTaskInput
		if err := c.ShouldBindJSON(&in); err != nil {
			response.ErrorBadRequest(c, "工作提醒参数无效")
			return
		}
		item, err := updateWorkTask(db, currentUserID(c), id, in)
		if err != nil {
			writeServiceError(c, err)
			return
		}
		publishDataChanged(currentUserID(c), "reminder", "updated", item.ID, originClientID(c))
		response.Success(c, item)
	}
}

func handleSetWorkProgress(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := parseID(c)
		if !ok {
			return
		}
		var body struct {
			Progress int `json:"progress"`
		}
		if err := c.ShouldBindJSON(&body); err != nil {
			response.ErrorBadRequest(c, "进度参数无效")
			return
		}
		item, err := setWorkTaskProgress(db, currentUserID(c), id, body.Progress)
		if err != nil {
			writeServiceError(c, err)
			return
		}
		publishDataChanged(currentUserID(c), "reminder", "updated", item.ID, originClientID(c))
		response.Success(c, item)
	}
}

func handleDeleteWorkTask(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := parseID(c)
		if !ok {
			return
		}
		if err := deleteWorkTask(db, currentUserID(c), id); err != nil {
			writeServiceError(c, err)
			return
		}
		publishDataChanged(currentUserID(c), "reminder", "deleted", id, originClientID(c))
		response.Success(c, gin.H{"deleted": true})
	}
}

// excludeWorkReminders 把工作提醒从普通任务查询里摘掉。工作提醒有自己固定的页面
// （系统清单 → 工作提醒），不应混进待办/计划/全部/日历/已完成等普通视图。
func excludeWorkReminders(q *gorm.DB) *gorm.DB {
	return q.Where("kind <> ?", KindWork)
}

// excludeWorkCompletions 把工作提醒产生的完成记录从「已完成」里摘掉
// （工作进度在工作提醒页面查看）。
func excludeWorkCompletions(q *gorm.DB) *gorm.DB {
	return q.Where("reminder_id NOT IN (?)",
		q.Session(&gorm.Session{NewDB: true}).Model(&Reminder{}).Select("id").Where("kind = ?", KindWork))
}

package reminder

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"smallgo/server/sysconfig"

	"github.com/gin-gonic/gin"
)

func TestWorkTaskHierarchyAndProgress(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 51
	due := time.Now().Add(2 * time.Hour).Truncate(time.Second)

	main, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "年度检修计划", DueAt: &due, RepeatRule: "weekly", RepeatNotifyMinutes: 30,
	})
	if err != nil {
		t.Fatalf("create main task: %v", err)
	}
	if main.ID == 0 || main.ParentID != 0 || main.DueAt == nil || main.RepeatRule != "weekly" {
		t.Fatalf("unexpected main task: %+v", main)
	}
	var mainJobs int64
	if err := appDB.Model(&DeliveryJob{}).Where("reminder_id = ? AND status = ?", main.ID, "pending").Count(&mainJobs).Error; err != nil {
		t.Fatal(err)
	}
	if mainJobs == 0 {
		t.Fatal("单主任务应给自己排提醒")
	}

	child, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "联系市公司审批", ParentID: main.ID, DueAt: &due, RepeatRule: "none",
	})
	if err != nil {
		t.Fatalf("create subtask: %v", err)
	}
	if child.ParentID != main.ID {
		t.Fatalf("subtask parent = %d, want %d", child.ParentID, main.ID)
	}
	var mainRow Reminder
	if err := appDB.First(&mainRow, main.ID).Error; err != nil {
		t.Fatal(err)
	}
	if mainRow.DueAt != nil || mainRow.RepeatRule != "none" || mainRow.RepeatNotifyMinutes != 0 {
		t.Fatalf("主任务挂了子任务后应清掉自己的提醒时间与周期: %+v", mainRow)
	}
	if err := appDB.Model(&DeliveryJob{}).Where("reminder_id = ? AND status = ?", main.ID, "pending").Count(&mainJobs).Error; err != nil {
		t.Fatal(err)
	}
	if mainJobs != 0 {
		t.Fatalf("主任务挂了子任务后不应再排队提醒，实际 %d 条", mainJobs)
	}
	var childJobs int64
	if err := appDB.Model(&DeliveryJob{}).Where("reminder_id = ? AND status = ?", child.ID, "pending").Count(&childJobs).Error; err != nil {
		t.Fatal(err)
	}
	if childJobs == 0 {
		t.Fatal("子任务的提醒时间应自己排提醒")
	}

	if _, err := setWorkTaskProgress(appDB, userID, child.ID, 60); err != nil {
		t.Fatalf("set progress: %v", err)
	}
	tasks, stats, err := listWorkTasks(appDB, userID)
	if err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 1 || len(tasks[0].Children) != 1 {
		t.Fatalf("unexpected tree: %+v", tasks)
	}
	if tasks[0].EffectiveProgress != 60 || tasks[0].Children[0].EffectiveProgress != 60 {
		t.Fatalf("进度应由子任务推导为 60: %+v", tasks[0])
	}
	if tasks[0].EffectiveCompleted || stats.Completed != 0 || stats.Subtasks != 1 {
		t.Fatalf("未完成状态不对: task=%+v stats=%+v", tasks[0], stats)
	}

	if _, err := setWorkTaskProgress(appDB, userID, child.ID, 100); err != nil {
		t.Fatalf("complete subtask: %v", err)
	}
	childDTO, err := getWorkTaskDTO(appDB, userID, child.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !childDTO.EffectiveCompleted || childDTO.EffectiveProgress != 100 {
		t.Fatalf("子任务应完成: %+v", childDTO)
	}
	mainDTO, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !mainDTO.EffectiveCompleted || mainDTO.EffectiveProgress != 100 || mainDTO.CompletedAt == nil {
		t.Fatalf("全部子任务完成后主任务应自动完成: %+v", mainDTO)
	}

	// 再挂一个未完成的子任务：主任务应回到未完成，进度按子任务平均。
	second, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "填报年度数据", ParentID: main.ID, DueAt: &due, RepeatRule: "none",
	})
	if err != nil {
		t.Fatalf("create second subtask: %v", err)
	}
	if _, err := setWorkTaskProgress(appDB, userID, second.ID, 40); err != nil {
		t.Fatal(err)
	}
	mainDTO, err = getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if mainDTO.EffectiveCompleted || mainDTO.CompletedAt != nil {
		t.Fatalf("新挂子任务后主任务不应保持完成: %+v", mainDTO)
	}
	if mainDTO.EffectiveProgress != 70 { // (100 + 40) / 2
		t.Fatalf("主任务派生进度 = %d, want 70", mainDTO.EffectiveProgress)
	}

	if err := deleteWorkTask(appDB, userID, main.ID); err != nil {
		t.Fatalf("delete main: %v", err)
	}
	var alive int64
	if err := appDB.Model(&Reminder{}).Where("user_id = ? AND kind = ? AND deleted_at IS NULL", userID, KindWork).Count(&alive).Error; err != nil {
		t.Fatal(err)
	}
	if alive != 0 {
		t.Fatalf("删除主任务应连同子任务一起删除，剩余 %d 条", alive)
	}
}

func TestWorkTasksHiddenFromNormalViews(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 52
	due := time.Now().Add(2 * time.Hour).Truncate(time.Second)
	if _, err := createReminder(appDB, userID, SaveReminderInput{Title: "普通任务", DueAt: &due, RepeatRule: "none"}); err != nil {
		t.Fatal(err)
	}
	if _, err := createWorkTask(appDB, userID, workTaskInput{Title: "工作主任务", DueAt: &due, RepeatRule: "none"}); err != nil {
		t.Fatal(err)
	}

	items, err := listReminders(appDB, userID, "all", "", nil, true, "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 1 || items[0].Title != "普通任务" {
		t.Fatalf("普通列表不应出现工作提醒: %+v", items)
	}

	// /lists 不返回「工作提醒」这个隐藏栏目。
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(rec)
	ctx.Request = httptest.NewRequest(http.MethodGet, "/api/reminder/lists", nil)
	ctx.Set("userID", uint(userID))
	handleListLists(appDB)(ctx)
	if rec.Code != http.StatusOK {
		t.Fatalf("lists status = %d: %s", rec.Code, rec.Body.String())
	}
	var payload struct {
		Data []struct {
			Template string `json:"template"`
			Name     string `json:"name"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	for _, list := range payload.Data {
		if list.Template == listTemplateWork || list.Name == workBucketListName {
			t.Fatalf("普通清单列表不应返回工作提醒栏目: %+v", payload.Data)
		}
	}

	// /summary 的知识：工作提醒不计入待办/未完成/完成数。
	rec = httptest.NewRecorder()
	ctx, _ = gin.CreateTestContext(rec)
	ctx.Request = httptest.NewRequest(http.MethodGet, "/api/reminder/summary", nil)
	ctx.Set("userID", uint(userID))
	handleSummary(appDB)(ctx)
	if rec.Code != http.StatusOK {
		t.Fatalf("summary status = %d: %s", rec.Code, rec.Body.String())
	}
	var summary struct {
		Data map[string]int64 `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &summary); err != nil {
		t.Fatal(err)
	}
	if summary.Data["all"] != 1 {
		t.Fatalf("summary all = %d, want 1 (只算普通任务)", summary.Data["all"])
	}

	// 工作提醒完成后也不进「已完成」页与完成记录。
	mainID := uint(0)
	var workRows []Reminder
	if err := appDB.Where("user_id = ? AND kind = ?", userID, KindWork).Find(&workRows).Error; err != nil {
		t.Fatal(err)
	}
	if len(workRows) != 1 {
		t.Fatalf("应有一条工作主任务，实际 %d 条", len(workRows))
	}
	mainID = workRows[0].ID
	if _, err := setWorkTaskProgress(appDB, userID, mainID, 100); err != nil {
		t.Fatalf("complete work task: %v", err)
	}
	completed, err := listCompletedHistory(appDB, userID, CompletedRange{}, "", nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(completed) != 0 {
		t.Fatalf("工作提醒的完成不应出现在普通已完成页: %+v", completed)
	}
}

func TestSyncCarriesWorkHierarchyAndProgress(t *testing.T) {
	withShanghaiLocal(t)
	dbA, dbB := newSyncDB(t), newSyncDB(t)
	userA := seedUser(t, dbA, "王耀辉", "admin")
	userB := seedUser(t, dbB, "王耀辉", "admin")

	due := time.Now().Add(3 * time.Hour).Truncate(time.Second)
	main, err := createWorkTask(dbA, userA.ID, workTaskInput{
		Title: "年度检修计划", DueAt: &due, RepeatRule: "none",
	})
	if err != nil {
		t.Fatal(err)
	}
	child, err := createWorkTask(dbA, userA.ID, workTaskInput{
		Title: "联系市公司审批", ParentID: main.ID, DueAt: &due, RepeatRule: "weekly",
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := setWorkTaskProgress(dbA, userA.ID, child.ID, 35); err != nil {
		t.Fatal(err)
	}

	snap, err := buildSyncSnapshot(dbA)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := applySyncSnapshot(dbB, snap); err != nil {
		t.Fatalf("合并失败: %v", err)
	}
	tasks, _, err := listWorkTasks(dbB, userB.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 1 || len(tasks[0].Children) != 1 {
		t.Fatalf("同步后工作提醒树不对: %+v", tasks)
	}
	if tasks[0].Title != "年度检修计划" || tasks[0].Children[0].Title != "联系市公司审批" {
		t.Fatalf("同步后标题不对: %+v", tasks[0])
	}
	if tasks[0].Children[0].ParentID != tasks[0].ID {
		t.Fatalf("子任务没挂到对端的主任务上: main=%d child.parent=%d", tasks[0].ID, tasks[0].Children[0].ParentID)
	}
	if tasks[0].Children[0].Progress != 35 || tasks[0].EffectiveProgress != 35 {
		t.Fatalf("同步后进度不对: %+v", tasks[0])
	}

	// 再同步一次必须幂等。
	second, err := applySyncSnapshot(dbB, snap)
	if err != nil {
		t.Fatal(err)
	}
	if second.total() != 0 {
		t.Fatalf("重复合并产生了改动：%+v", second)
	}
}

func TestWorkReminderIconConfig(t *testing.T) {
	def, ok := sysconfig.GetConfigDef("work_reminder_icon")
	if !ok {
		t.Fatal("work_reminder_icon 没有注册")
	}
	if def.Default != "workplan" {
		t.Fatalf("默认图标 = %q, want workplan", def.Default)
	}
	hasDefault := false
	for _, opt := range def.Options {
		if opt == "workplan" {
			hasDefault = true
		}
	}
	if !hasDefault {
		t.Fatalf("工作提醒图标的可选值里没有 workplan: %v", def.Options)
	}
	if err := sysconfig.Validate(def, "workplan"); err != nil {
		t.Fatalf("合法图标应通过校验: %v", err)
	}
	if err := sysconfig.Validate(def, "not-an-icon"); err == nil {
		t.Fatal("不存在的图标应被拒绝")
	}
}

func TestReorderWorkSubtasks(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 53
	main, err := createWorkTask(appDB, userID, workTaskInput{Title: "排序主任务", RepeatRule: "none"})
	if err != nil {
		t.Fatal(err)
	}
	var children []WorkTaskDTO
	for _, title := range []string{"子任务A", "子任务B", "子任务C"} {
		child, err := createWorkTask(appDB, userID, workTaskInput{Title: title, ParentID: main.ID, RepeatRule: "none"})
		if err != nil {
			t.Fatal(err)
		}
		children = append(children, child)
	}
	if err := reorderWorkTasks(appDB, userID, main.ID, []uint{children[2].ID, children[0].ID, children[1].ID}); err != nil {
		t.Fatalf("reorder subtasks: %v", err)
	}
	tasks, _, err := listWorkTasks(appDB, userID)
	if err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 1 || len(tasks[0].Children) != 3 {
		t.Fatalf("unexpected tree: %+v", tasks)
	}
	got := []string{tasks[0].Children[0].Title, tasks[0].Children[1].Title, tasks[0].Children[2].Title}
	want := []string{"子任务C", "子任务A", "子任务B"}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("order = %v, want %v", got, want)
		}
	}
	// 子任务必须交全：少交或重复都不接受，避免悄悄把漏掉的挤到末尾。
	if err := reorderWorkTasks(appDB, userID, main.ID, []uint{children[0].ID, children[1].ID}); err == nil {
		t.Fatal("少交子任务应被拒绝")
	}
	if err := reorderWorkTasks(appDB, userID, main.ID, []uint{children[0].ID, children[0].ID, children[1].ID}); err == nil {
		t.Fatal("重复子任务应被拒绝")
	}
	if err := reorderWorkTasks(appDB, userID, main.ID, []uint{main.ID, children[0].ID, children[1].ID}); err == nil {
		t.Fatal("混入非子任务应被拒绝")
	}
}

func TestWorkRepeatingEndsUntilNextCycle(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 54
	due := time.Now().Add(2 * time.Hour).Truncate(time.Second)
	main, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "每日巡检", DueAt: &due, RepeatRule: "daily",
	})
	if err != nil {
		t.Fatal(err)
	}
	item, err := setWorkTaskProgress(appDB, userID, main.ID, 100)
	if err != nil {
		t.Fatal(err)
	}
	if !item.EffectiveCompleted || !item.WaitingNextCycle || item.EffectiveProgress != 100 {
		t.Fatalf("重复任务完成后应显示为结束、等待下一次循环: %+v", item)
	}
	if item.DueAt == nil || !item.DueAt.After(time.Now()) || item.NextCycleAt == nil {
		t.Fatalf("下一轮时间应在未来并写入 next_cycle_at: %+v", item)
	}
	// 下一次循环的提醒时间到达后（这里把 due_at 拨到过去模拟时间到点）应恢复活动。
	past := time.Now().Add(-time.Minute)
	if err := appDB.Model(&Reminder{}).Where("id = ?", main.ID).Update("due_at", past).Error; err != nil {
		t.Fatal(err)
	}
	dto, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if dto.EffectiveCompleted || dto.WaitingNextCycle || dto.EffectiveProgress != 0 {
		t.Fatalf("到达下一轮时间后应恢复未完成/活动状态: %+v", dto)
	}
}

func TestWorkRepeatingChildKeepsParentEndedUntilNextCycle(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 55
	due := time.Now().Add(2 * time.Hour).Truncate(time.Second)
	main, err := createWorkTask(appDB, userID, workTaskInput{Title: "计划", RepeatRule: "none"})
	if err != nil {
		t.Fatal(err)
	}
	repeatChild, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "每年填报", ParentID: main.ID, DueAt: &due, RepeatRule: "yearly",
	})
	if err != nil {
		t.Fatal(err)
	}
	onceChild, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "一次性准备", ParentID: main.ID, DueAt: &due, RepeatRule: "none",
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := setWorkTaskProgress(appDB, userID, repeatChild.ID, 100); err != nil {
		t.Fatal(err)
	}
	if _, err := setWorkTaskProgress(appDB, userID, onceChild.ID, 100); err != nil {
		t.Fatal(err)
	}
	tasks, stats, err := listWorkTasks(appDB, userID)
	if err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 1 {
		t.Fatalf("unexpected tasks: %+v", tasks)
	}
	parent := tasks[0]
	if !parent.EffectiveCompleted || !parent.WaitingNextCycle || parent.EffectiveProgress != 100 {
		t.Fatalf("循环子任务 + 一次性子任务都完成后主任务应结束并等待下一次循环: %+v", parent)
	}
	if parent.NextCycleAt == nil || !parent.NextCycleAt.After(time.Now()) {
		t.Fatalf("主任务应带上下一次循环时间: %+v", parent)
	}
	child, err := getWorkTaskDTO(appDB, userID, repeatChild.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !child.WaitingNextCycle || !child.EffectiveCompleted || child.EffectiveProgress != 100 {
		t.Fatalf("重复子任务应显示为本轮完成、等待下一轮: %+v", child)
	}
	if stats.Completed != 3 {
		t.Fatalf("主任务和两个子任务都应算完成，stats=%+v", stats)
	}
}

func TestWorkMainRangeConstrainsChildDue(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 56
	loc := shanghai()
	start := time.Date(2026, 12, 1, 9, 30, 0, 0, loc)
	end := time.Date(2026, 12, 30, 18, 0, 0, 0, loc)
	main, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "年度计划", StartAt: &start, EndAt: &end,
	})
	if err != nil {
		t.Fatal(err)
	}
	dto, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	wantStart := time.Date(2026, 12, 1, 0, 0, 0, 0, loc)
	wantEnd := time.Date(2026, 12, 30, 23, 59, 59, 0, loc)
	if dto.StartAt == nil || dto.EndAt == nil || !dto.StartAt.Equal(wantStart) || !dto.EndAt.Equal(wantEnd) {
		t.Fatalf("主任务时间段应按本地日归一化: start=%v end=%v", dto.StartAt, dto.EndAt)
	}

	before := time.Date(2026, 11, 30, 12, 0, 0, 0, loc)
	if _, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "太早", ParentID: main.ID, DueAt: &before,
	}); err == nil {
		t.Fatal("子任务提醒时间早于主任务时间段时应拒绝")
	}
	after := time.Date(2026, 12, 31, 0, 1, 0, 0, loc)
	if _, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "太晚", ParentID: main.ID, DueAt: &after,
	}); err == nil {
		t.Fatal("子任务提醒时间晚于主任务时间段时应拒绝")
	}
	inside := time.Date(2026, 12, 15, 9, 0, 0, 0, loc)
	child, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "在范围内", ParentID: main.ID, DueAt: &inside,
	})
	if err != nil {
		t.Fatalf("时间段内的子任务应可创建: %v", err)
	}
	if _, err := updateWorkTask(appDB, userID, child.ID, workTaskInput{
		Title: child.Title, DueAt: &after, RepeatRule: "none",
	}); err == nil {
		t.Fatal("已有子任务改到主任务时间段外应拒绝")
	}
	// 子任务没有提醒时间时不受时间段约束。
	if _, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "暂不设时间", ParentID: main.ID,
	}); err != nil {
		t.Fatalf("不设提醒时间的子任务应可创建: %v", err)
	}

	// 只填开始/结束其中一个应拒绝；结束早于开始应拒绝。
	onlyStart := start
	if _, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "只有开始", StartAt: &onlyStart,
	}); err == nil {
		t.Fatal("只填时间段开始日期应拒绝")
	}
	badStart := time.Date(2026, 12, 30, 0, 0, 0, 0, loc)
	badEnd := time.Date(2026, 12, 1, 0, 0, 0, 0, loc)
	if _, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "结束早于开始", StartAt: &badStart, EndAt: &badEnd,
	}); err == nil {
		t.Fatal("结束日期早于开始日期应拒绝")
	}
}

func TestListIconsMatchGeneralLibraryAndSystemListConfigs(t *testing.T) {
	want := []string{
		"list", "card", "notebook", "ceremony", "cake", "check", "star", "flag", "work", "workplan",
		"meet", "study", "book", "idea", "home", "money", "cart", "health", "sport", "travel",
		"car", "phone", "mail", "repair", "camera", "music", "gift", "pet", "clock", "calendar",
		"timetable", "fire", "lantern", "firework", "moon", "zongzi", "heart", "tree", "rings",
		"flower", "grad", "baby", "party", "bell",
	}
	got := listIconKeys()
	if len(got) != len(want) {
		t.Fatalf("图标白名单数量 = %d, want %d: %v", len(got), len(want), got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("图标白名单第 %d 个 = %q, want %q", i, got[i], want[i])
		}
	}
	for _, key := range []string{"workplan", "timetable", "bell"} {
		if !validListIcon(key) {
			t.Fatalf("图标库 key %q 应被后端接受", key)
		}
	}
	for _, key := range []string{"system_list_icons", "system_list_names"} {
		def, ok := sysconfig.GetConfigDef(key)
		if !ok {
			t.Fatalf("%s 没有注册", key)
		}
		if def.Scope != sysconfig.ScopeUser || def.Type != sysconfig.TypeString || !def.Public || def.Default != "{}" {
			t.Fatalf("%s 配置定义不符: %+v", key, def)
		}
		if err := sysconfig.Validate(def, `{"work":"star"}`); err != nil {
			t.Fatalf("%s 应接受 JSON 字符串: %v", key, err)
		}
	}
}

func TestWorkGroupRepeatRollsRangeAndChildren(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 57
	loc := shanghai()
	now := time.Now()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	rangeStart := today.AddDate(0, 0, -1)
	rangeEnd := today.AddDate(0, 0, 1)
	main, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "每周巡检", StartAt: &rangeStart, EndAt: &rangeEnd,
	})
	if err != nil {
		t.Fatalf("create main: %v", err)
	}
	before, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if before.StartAt == nil || before.EndAt == nil {
		t.Fatalf("主任务时间段未保存: %+v", before)
	}
	due1 := now.Add(time.Hour).Truncate(time.Second)
	due2 := now.Add(2 * time.Hour).Truncate(time.Second)
	child1, err := createWorkTask(appDB, userID, workTaskInput{Title: "子任务一", ParentID: main.ID, DueAt: &due1})
	if err != nil {
		t.Fatal(err)
	}
	child2, err := createWorkTask(appDB, userID, workTaskInput{Title: "子任务二", ParentID: main.ID, DueAt: &due2})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := updateWorkTask(appDB, userID, main.ID, workTaskInput{
		Title: "每周巡检", StartAt: &rangeStart, EndAt: &rangeEnd, RepeatRule: "weekly",
	}); err != nil {
		t.Fatalf("set group repeat: %v", err)
	}

	if _, err := setWorkTaskProgress(appDB, userID, child1.ID, 100); err != nil {
		t.Fatalf("complete child1: %v", err)
	}
	mid, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if mid.EffectiveCompleted || mid.WaitingNextCycle {
		t.Fatalf("一轮还没全部完成时主任务不应结束: %+v", mid)
	}
	first, err := getWorkTaskDTO(appDB, userID, child1.ID)
	if err != nil {
		t.Fatal(err)
	}
	if first.CompletedAt == nil || first.DueAt == nil || !first.DueAt.Equal(due1) {
		t.Fatalf("整组重复对子任务应只记完成、不单独滚周期: %+v", first)
	}

	if _, err := setWorkTaskProgress(appDB, userID, child2.ID, 100); err != nil {
		t.Fatalf("complete child2: %v", err)
	}
	parent, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	wantStart := workAdvanceOccurrence(*before.StartAt, "weekly", 1)
	wantEnd := workAdvanceOccurrence(*before.EndAt, "weekly", 1)
	if parent.StartAt == nil || !parent.StartAt.Equal(wantStart) || parent.EndAt == nil || !parent.EndAt.Equal(wantEnd) {
		t.Fatalf("主任务时间段应顺延一周: got %v - %v, want %v - %v", parent.StartAt, parent.EndAt, wantStart, wantEnd)
	}
	wantNext := due1.AddDate(0, 0, 7)
	if !parent.EffectiveCompleted || !parent.WaitingNextCycle || parent.EffectiveProgress != 100 {
		t.Fatalf("整组完成后主任务应等待下一轮: %+v", parent)
	}
	if parent.NextCycleAt == nil || !parent.NextCycleAt.Equal(wantNext) {
		t.Fatalf("主任务下一次循环时间 = %v, want %v", parent.NextCycleAt, wantNext)
	}
	_, stats, err := listWorkTasks(appDB, userID)
	if err != nil {
		t.Fatal(err)
	}
	if stats.Completed != 3 {
		t.Fatalf("主任务和两个子任务都应算完成，stats=%+v", stats)
	}
	for _, item := range []struct {
		id  uint
		old time.Time
	}{{child1.ID, due1}, {child2.ID, due2}} {
		dto, err := getWorkTaskDTO(appDB, userID, item.id)
		if err != nil {
			t.Fatal(err)
		}
		want := item.old.AddDate(0, 0, 7)
		if dto.DueAt == nil || !dto.DueAt.Equal(want) || !dto.WaitingNextCycle || dto.CompletedAt != nil || dto.Progress != 0 {
			t.Fatalf("子任务应顺延并等待下一轮: %+v wantDue=%v", dto, want)
		}
		var completions []Completion
		if err := appDB.Where("reminder_id = ? AND user_id = ?", item.id, userID).Find(&completions).Error; err != nil {
			t.Fatal(err)
		}
		if len(completions) != 1 || completions[0].ScheduledFor == nil || !completions[0].ScheduledFor.Equal(item.old) {
			t.Fatalf("应写一条本轮完成记录: %+v", completions)
		}
	}

	// 到达下一轮开始：最早的那个子任务时间到点后，整组一起恢复活动。
	past := time.Now().Add(-time.Minute)
	if err := appDB.Model(&Reminder{}).Where("id IN ?", []uint{child1.ID, child2.ID}).Update("due_at", past).Error; err != nil {
		t.Fatal(err)
	}
	active, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if active.EffectiveCompleted || active.WaitingNextCycle {
		t.Fatalf("到下一轮开始后主任务应恢复活动: %+v", active)
	}
}

func TestWorkGroupRepeatEnablesAndRollsCompletedGroup(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 58
	loc := shanghai()
	now := time.Now()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	rangeStart := today.AddDate(0, 0, -1)
	rangeEnd := today.AddDate(0, 0, 1)
	main, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "完成后补设重复", StartAt: &rangeStart, EndAt: &rangeEnd,
	})
	if err != nil {
		t.Fatal(err)
	}
	due1 := now.Add(time.Hour).Truncate(time.Second)
	due2 := now.Add(2 * time.Hour).Truncate(time.Second)
	child1, err := createWorkTask(appDB, userID, workTaskInput{Title: "子任务一", ParentID: main.ID, DueAt: &due1})
	if err != nil {
		t.Fatal(err)
	}
	child2, err := createWorkTask(appDB, userID, workTaskInput{Title: "子任务二", ParentID: main.ID, DueAt: &due2})
	if err != nil {
		t.Fatal(err)
	}
	for _, child := range []WorkTaskDTO{child1, child2} {
		if _, err := setWorkTaskProgress(appDB, userID, child.ID, 100); err != nil {
			t.Fatalf("complete child: %v", err)
		}
	}
	completed, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !completed.EffectiveCompleted || completed.WaitingNextCycle {
		t.Fatalf("未设整组重复时应普通结束: %+v", completed)
	}
	if completed.StartAt == nil || completed.EndAt == nil {
		t.Fatalf("主任务时间段丢失: %+v", completed)
	}
	oldStart, oldEnd := *completed.StartAt, *completed.EndAt
	if _, err := updateWorkTask(appDB, userID, main.ID, workTaskInput{
		Title: "完成后补设重复", StartAt: &rangeStart, EndAt: &rangeEnd, RepeatRule: "weekly",
	}); err != nil {
		t.Fatalf("enable group repeat on completed group: %v", err)
	}
	rolled, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	wantStart := workAdvanceOccurrence(oldStart, "weekly", 1)
	wantEnd := workAdvanceOccurrence(oldEnd, "weekly", 1)
	wantNext := due1.AddDate(0, 0, 7)
	if rolled.StartAt == nil || !rolled.StartAt.Equal(wantStart) || rolled.EndAt == nil || !rolled.EndAt.Equal(wantEnd) {
		t.Fatalf("补设重复后整组应立刻顺延: got %v - %v, want %v - %v", rolled.StartAt, rolled.EndAt, wantStart, wantEnd)
	}
	if !rolled.WaitingNextCycle || rolled.NextCycleAt == nil || !rolled.NextCycleAt.Equal(wantNext) {
		t.Fatalf("已完成整组补设重复后应等待下一轮: %+v", rolled)
	}
	for _, id := range []uint{child1.ID, child2.ID} {
		var count int64
		if err := appDB.Model(&Completion{}).Where("reminder_id = ? AND user_id = ?", id, userID).Count(&count).Error; err != nil {
			t.Fatal(err)
		}
		if count != 1 {
			t.Fatalf("子任务 %d 应补一条本轮完成记录，实际 %d", id, count)
		}
	}
}

func TestWorkGroupRepeatIgnoresChildOwnRepeatAndValidates(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 59
	now := time.Now()
	due1 := now.Add(time.Hour).Truncate(time.Second)
	due2 := now.Add(2 * time.Hour).Truncate(time.Second)
	main, err := createWorkTask(appDB, userID, workTaskInput{Title: "无时间段整组重复"})
	if err != nil {
		t.Fatal(err)
	}
	child1, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "日报子任务", ParentID: main.ID, DueAt: &due1, RepeatRule: "daily",
	})
	if err != nil {
		t.Fatal(err)
	}
	child2, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "普通子任务", ParentID: main.ID, DueAt: &due2,
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := updateWorkTask(appDB, userID, main.ID, workTaskInput{
		Title: "无时间段整组重复", RepeatRule: "weekly",
	}); err != nil {
		t.Fatalf("enable group repeat without range: %v", err)
	}
	if _, err := setWorkTaskProgress(appDB, userID, child1.ID, 100); err != nil {
		t.Fatalf("complete child1: %v", err)
	}
	afterOne, err := getWorkTaskDTO(appDB, userID, child1.ID)
	if err != nil {
		t.Fatal(err)
	}
	if afterOne.CompletedAt == nil || afterOne.DueAt == nil || !afterOne.DueAt.Equal(due1) || afterOne.RepeatRule != "daily" {
		t.Fatalf("整组重复期间子任务自己的重复周期不应生效: %+v", afterOne)
	}
	mid, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if mid.EffectiveCompleted || mid.WaitingNextCycle {
		t.Fatalf("子任务未全部完成时整组不应结束: %+v", mid)
	}
	if _, err := createWorkTask(appDB, userID, workTaskInput{Title: "没设时间的新子任务", ParentID: main.ID}); err == nil {
		t.Fatal("整组重复时新增没有提醒时间的子任务应拒绝")
	}
	if _, err := updateWorkTask(appDB, userID, child2.ID, workTaskInput{
		Title: child2.Title, DueAt: nil, RepeatRule: "none",
	}); err == nil {
		t.Fatal("整组重复时把子任务提醒时间清空应拒绝")
	}
	if _, err := setWorkTaskProgress(appDB, userID, child2.ID, 100); err != nil {
		t.Fatalf("complete child2: %v", err)
	}
	parent, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !parent.WaitingNextCycle || parent.StartAt != nil || parent.EndAt != nil {
		t.Fatalf("无时间段时应按最早子任务周期滚动并等待: %+v", parent)
	}
	for _, item := range []struct {
		id  uint
		old time.Time
	}{{child1.ID, due1}, {child2.ID, due2}} {
		dto, err := getWorkTaskDTO(appDB, userID, item.id)
		if err != nil {
			t.Fatal(err)
		}
		want := item.old.AddDate(0, 0, 7)
		if dto.DueAt == nil || !dto.DueAt.Equal(want) || !dto.WaitingNextCycle {
			t.Fatalf("子任务应按整组周期顺延: %+v wantDue=%v", dto, want)
		}
	}
}

func TestWorkGroupRepeatRequiresChildTimes(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 60
	loc := shanghai()
	now := time.Now()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	rangeStart := today.AddDate(0, 0, -1)
	rangeEnd := today.AddDate(0, 0, 1)
	main, err := createWorkTask(appDB, userID, workTaskInput{
		Title: "缺时间的整组", StartAt: &rangeStart, EndAt: &rangeEnd,
	})
	if err != nil {
		t.Fatal(err)
	}
	due1 := now.Add(time.Hour).Truncate(time.Second)
	due2 := now.Add(90 * time.Minute).Truncate(time.Second)
	child1, err := createWorkTask(appDB, userID, workTaskInput{Title: "有时间的子任务", ParentID: main.ID, DueAt: &due1})
	if err != nil {
		t.Fatal(err)
	}
	child2, err := createWorkTask(appDB, userID, workTaskInput{Title: "还没时间的子任务", ParentID: main.ID})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := updateWorkTask(appDB, userID, main.ID, workTaskInput{
		Title: "缺时间的整组", StartAt: &rangeStart, EndAt: &rangeEnd, RepeatRule: "weekly",
	}); err == nil {
		t.Fatal("有子任务没设提醒时间时开启整组重复应拒绝")
	}
	check, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if check.RepeatRule != "none" {
		t.Fatalf("被拒绝后主任务不应留下重复周期: %+v", check)
	}
	if _, err := updateWorkTask(appDB, userID, child2.ID, workTaskInput{
		Title: child2.Title, DueAt: &due2, RepeatRule: "none",
	}); err != nil {
		t.Fatalf("给子任务补时间: %v", err)
	}
	if _, err := updateWorkTask(appDB, userID, main.ID, workTaskInput{
		Title: "缺时间的整组", StartAt: &rangeStart, EndAt: &rangeEnd, RepeatRule: "weekly",
	}); err != nil {
		t.Fatalf("全部子任务都有时间后应能开启整组重复: %v", err)
	}
	enabled, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if enabled.RepeatRule != "weekly" {
		t.Fatalf("主任务整组重复周期未保存: %+v", enabled)
	}
	if err := deleteWorkTask(appDB, userID, child1.ID); err != nil {
		t.Fatal(err)
	}
	if err := deleteWorkTask(appDB, userID, child2.ID); err != nil {
		t.Fatal(err)
	}
	nowSingle, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if nowSingle.RepeatRule != "none" {
		t.Fatalf("删掉最后一个子任务后应清掉整组重复周期: %+v", nowSingle)
	}
}

func TestWorkGroupRepeatWithoutRangeOnCompletedPastGroup(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()

	const userID = 61
	pastDue := time.Now().AddDate(0, -1, 0).Truncate(time.Second)
	main, err := createWorkTask(appDB, userID, workTaskInput{Title: "年度计划"})
	if err != nil {
		t.Fatal(err)
	}
	child1, err := createWorkTask(appDB, userID, workTaskInput{Title: "子任务一", ParentID: main.ID, DueAt: &pastDue})
	if err != nil {
		t.Fatal(err)
	}
	child2, err := createWorkTask(appDB, userID, workTaskInput{Title: "子任务二", ParentID: main.ID, DueAt: &pastDue})
	if err != nil {
		t.Fatal(err)
	}
	for _, child := range []WorkTaskDTO{child1, child2} {
		if _, err := setWorkTaskProgress(appDB, userID, child.ID, 100); err != nil {
			t.Fatalf("complete child: %v", err)
		}
	}
	completed, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !completed.EffectiveCompleted || completed.StartAt != nil || completed.EndAt != nil {
		t.Fatalf("无时间段的历史整组应先普通结束: %+v", completed)
	}
	if _, err := updateWorkTask(appDB, userID, main.ID, workTaskInput{
		Title: "年度计划", RepeatRule: "yearly",
	}); err != nil {
		t.Fatalf("enable yearly group repeat: %v", err)
	}
	parent, err := getWorkTaskDTO(appDB, userID, main.ID)
	if err != nil {
		t.Fatal(err)
	}
	wantDue := nextOccurrence(pastDue, "yearly")
	if !parent.WaitingNextCycle || parent.CompletedAt != nil || parent.StartAt != nil || parent.EndAt != nil {
		t.Fatalf("无时间段的历史整组补设每年重复后应等待下一年: %+v", parent)
	}
	if parent.NextCycleAt == nil || !parent.NextCycleAt.Equal(wantDue) {
		t.Fatalf("下一次循环时间 = %v, want %v", parent.NextCycleAt, wantDue)
	}
	for _, id := range []uint{child1.ID, child2.ID} {
		dto, err := getWorkTaskDTO(appDB, userID, id)
		if err != nil {
			t.Fatal(err)
		}
		if dto.DueAt == nil || !dto.DueAt.Equal(wantDue) || !dto.WaitingNextCycle {
			t.Fatalf("子任务应顺延到下一年的同一时间: %+v wantDue=%v", dto, wantDue)
		}
		var count int64
		if err := appDB.Model(&Completion{}).Where("reminder_id = ? AND user_id = ?", id, userID).Count(&count).Error; err != nil {
			t.Fatal(err)
		}
		if count != 1 {
			t.Fatalf("子任务 %d 应补一条完成记录，实际 %d", id, count)
		}
	}
}

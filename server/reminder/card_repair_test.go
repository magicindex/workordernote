package reminder

import (
	"strings"
	"testing"
	"time"
)

// 新生成的信用卡还款提醒备注必须写当前口径，不能再出现已经取消的
// 「还款日前 N 天会提前提醒一次」（用户 2026-12-31 截图里两处矛盾）。
func TestCardPlanNoteUsesCurrentReminderWindow(t *testing.T) {
	note := cardPlanNote(Card{
		No: "4176", StatementDay: 10, DueDay: 28, AdvanceDays: 3, Notes: "卡备注",
	}, &CardSummary{GraceDays: 18})

	if strings.Contains(note, "提前提醒一次") || strings.Contains(note, "还款日前") {
		t.Fatalf("备注里不应再有提前提醒文案：%q", note)
	}
	if !strings.Contains(note, cardReminderWindowNote) {
		t.Errorf("备注应包含当前提醒窗口文案 %q，实际 %q", cardReminderWindowNote, note)
	}
	if !strings.Contains(note, "卡备注") {
		t.Errorf("卡片自己的备注不应丢：%q", note)
	}
}

func testRepairCard(t *testing.T, userID uint, statementDay, dueDay int) (Card, List) {
	t.Helper()
	list, err := ensureDefaultList(appDB, userID)
	if err != nil {
		t.Fatal(err)
	}
	card := Card{
		UserID: userID, ListID: list.ID, Name: "白金梦卡", Bank: "浦发银行",
		No: "4176", StatementDay: statementDay, DueDay: dueDay, AutoRepeat: true,
	}
	if err := appDB.Create(&card).Error; err != nil {
		t.Fatal(err)
	}
	return card, list
}

func testRepairReminder(t *testing.T, userID uint, card Card, list List, due time.Time, notes string) Reminder {
	t.Helper()
	item := Reminder{
		UserID: userID, ListID: list.ID, CardID: card.ID, CardRole: cardRoleDue,
		Title: cardDisplayName(card) + " 还款日", Notes: notes, Kind: KindTask,
		DueAt: &due, AllDay: true, RepeatRule: "monthly", Calendar: "solar", Version: 13,
	}
	if err := appDB.Create(&item).Error; err != nil {
		t.Fatal(err)
	}
	return item
}

func testRepairCompletion(t *testing.T, item Reminder, scheduled, completed time.Time) Completion {
	t.Helper()
	row := Completion{
		UserID: item.UserID, ReminderID: item.ID, ScheduledFor: &scheduled,
		CompletedAt: completed, TitleSnapshot: item.Title,
	}
	if err := appDB.Create(&row).Error; err != nil {
		t.Fatal(err)
	}
	return row
}

// 已还账单对应的还款日提醒还停在已还周期（截图里的浦发卡/建行卡），
// 修复要把提醒推进到下一期，同时改掉旧文案。
func TestRepairCardReminderAdvancesStaleDueAndUpdatesNote(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()
	withShanghaiLocal(t)
	loc := cardTestLoc(t)
	card, list := testRepairCard(t, 92, 10, 28)
	oldDue := time.Date(2026, time.December, 28, 23, 59, 0, 0, loc)
	oldNote := "卡号尾号 4176\n账单日 每月 10 号 · 还款日 每月 28 号\n" +
		"账单日到还款日 18 天（免息期）\n还款日前 3 天会提前提醒一次"
	item := testRepairReminder(t, 92, card, list, oldDue, oldNote)

	paidAt := time.Date(2026, time.December, 14, 20, 43, 21, 0, loc)
	testRepairCompletion(t, item, oldDue, paidAt)
	statement := CardStatement{
		UserID: 92, CardID: card.ID, Period: "2026-12",
		StatementDate: time.Date(2026, time.December, 10, 0, 0, 0, 0, loc),
		DueDate:       time.Date(2026, time.December, 28, 0, 0, 0, 0, loc),
		PaidAt:        &paidAt,
	}
	if err := appDB.Create(&statement).Error; err != nil {
		t.Fatal(err)
	}

	stats, err := repairCardReminders(appDB)
	if err != nil {
		t.Fatal(err)
	}
	if stats.Reminders != 1 || stats.RemovedCompletions != 0 {
		t.Fatalf("修复应更新 1 条提醒且不删完成记录，实际 %+v", stats)
	}
	var got Reminder
	if err := appDB.First(&got, item.ID).Error; err != nil {
		t.Fatal(err)
	}
	if got.DueAt == nil || got.DueAt.Format(time.RFC3339) != "2027-01-28T23:59:00+08:00" {
		t.Errorf("提醒应推进到 2027-01-28 23:59，实际 %v", got.DueAt)
	}
	if got.Version != item.Version+1 {
		t.Errorf("版本应加一：%d → %d", item.Version, got.Version)
	}
	if strings.Contains(got.Notes, "提前提醒一次") || strings.Contains(got.Notes, "还款日前") {
		t.Errorf("旧文案应已移除：%q", got.Notes)
	}
	if !strings.Contains(got.Notes, cardReminderWindowNote) {
		t.Errorf("备注应换成当前窗口文案：%q", got.Notes)
	}
	if !strings.Contains(got.Notes, "账单日到还款日 18 天（免息期）") {
		t.Errorf("其它备注行应保留：%q", got.Notes)
	}

	// 幂等：第二次跑不应再改任何数据。
	again, err := repairCardReminders(appDB)
	if err != nil {
		t.Fatal(err)
	}
	if again.Reminders != 0 || again.RemovedCompletions != 0 {
		t.Fatalf("重复修复应为空操作，实际 %+v", again)
	}
}

// 任务列表先勾了本期、再从卡片还款，会多出一条「下一期」的完成记录并把提醒推远。
// 修复只删掉那条紧跟还款时间的下一期记录，把提醒拉回真正没还的那一期。
func TestRepairCardReminderRemovesExtraPaymentCompletion(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()
	withShanghaiLocal(t)
	loc := cardTestLoc(t)
	card, list := testRepairCard(t, 92, 1, 20)
	due := time.Date(2027, time.February, 20, 23, 59, 0, 0, loc)
	item := testRepairReminder(t, 92, card, list, due, cardReminderWindowNote)

	decDue := time.Date(2026, time.December, 20, 23, 59, 0, 0, loc)
	janDue := time.Date(2027, time.January, 20, 23, 59, 0, 0, loc)
	manualAt := time.Date(2026, time.December, 18, 14, 7, 59, 0, loc)
	paidAt := time.Date(2026, time.December, 18, 14, 8, 31, 0, loc)
	testRepairCompletion(t, item, decDue, manualAt) // 任务列表手动完成本期
	testRepairCompletion(t, item, janDue, paidAt)   // 卡片还款时被多推的一期
	statement := CardStatement{
		UserID: 92, CardID: card.ID, Period: "2026-12",
		StatementDate: time.Date(2026, time.December, 1, 0, 0, 0, 0, loc),
		DueDate:       time.Date(2026, time.December, 20, 0, 0, 0, 0, loc),
		PaidAt:        &paidAt,
	}
	if err := appDB.Create(&statement).Error; err != nil {
		t.Fatal(err)
	}

	stats, err := repairCardReminders(appDB)
	if err != nil {
		t.Fatal(err)
	}
	if stats.RemovedCompletions != 1 || stats.Reminders != 1 {
		t.Fatalf("应删 1 条多余完成记录并更新 1 条提醒，实际 %+v", stats)
	}
	var got Reminder
	if err := appDB.First(&got, item.ID).Error; err != nil {
		t.Fatal(err)
	}
	if got.DueAt == nil || got.DueAt.Format(time.RFC3339) != "2027-01-20T23:59:00+08:00" {
		t.Errorf("提醒拉回应为 2027-01-20 23:59，实际 %v", got.DueAt)
	}
	var live, all int64
	if err := appDB.Model(&Completion{}).Where("reminder_id = ?", item.ID).Count(&live).Error; err != nil {
		t.Fatal(err)
	}
	if err := appDB.Unscoped().Model(&Completion{}).Where("reminder_id = ?", item.ID).Count(&all).Error; err != nil {
		t.Fatal(err)
	}
	if live != 1 || all != 2 {
		t.Errorf("应只软删下一期那条：未删 %d / 总计 %d", live, all)
	}
}

// 新还款流程：提醒已经因手动完成来到下一期时，卡片还款只记账单，不应再把下一期
// 完成掉（信用贷同款场景）。
func TestPayStatementSkipsReminderAlreadyInNextPeriod(t *testing.T) {
	cleanup := testDB(t)
	defer cleanup()
	withShanghaiLocal(t)
	loc := cardTestLoc(t)
	card, list := testRepairCard(t, 92, 1, 20)
	due := time.Date(2027, time.January, 20, 23, 59, 0, 0, loc)
	item := testRepairReminder(t, 92, card, list, due, cardReminderWindowNote)
	decDue := time.Date(2026, time.December, 20, 23, 59, 0, 0, loc)
	testRepairCompletion(t, item, decDue, time.Date(2026, time.December, 18, 14, 7, 59, 0, loc))

	now := time.Date(2026, time.December, 18, 14, 8, 31, 0, loc)
	if _, err := payStatement(appDB, 92, card, "2026-12", 0, now); err != nil {
		t.Fatal(err)
	}
	var got Reminder
	if err := appDB.First(&got, item.ID).Error; err != nil {
		t.Fatal(err)
	}
	if got.DueAt == nil || got.DueAt.Format(time.RFC3339) != "2027-01-20T23:59:00+08:00" {
		t.Errorf("提醒不应再被推进，实际 %v", got.DueAt)
	}
	var completions int64
	if err := appDB.Model(&Completion{}).Where("reminder_id = ?", item.ID).Count(&completions).Error; err != nil {
		t.Fatal(err)
	}
	if completions != 1 {
		t.Errorf("只应保留手动完成本期的 1 条记录，实际 %d", completions)
	}
	var stmt CardStatement
	if err := appDB.Where("card_id = ? AND period = ?", card.ID, "2026-12").First(&stmt).Error; err != nil {
		t.Fatal(err)
	}
	if stmt.PaidAt == nil {
		t.Error("账单本身仍应记为已还")
	}
}

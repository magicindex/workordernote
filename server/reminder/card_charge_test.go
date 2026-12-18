package reminder

import (
	"path/filepath"
	"testing"
	"time"

	"smallgo/server/database"
)

// 账单日当天 → 本期；账单日次日 → 下一期（用户 2026-12-17 的规则）。
func TestCardChargePeriodOnStatementDayAndNextDay(t *testing.T) {
	loc, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 17, 10, 0, 0, 0, loc)

	onStatement := Card{StatementDay: 17, DueDay: 5}
	period, statement, _ := chargePeriodFor(onStatement, now)
	if period != "2026-12" || statement.Format("2006-01-02") != "2026-12-17" {
		t.Fatalf("账单日当天应计入本期 2026-12/12-17，实际 %s/%s", period, statement.Format("2006-01-02"))
	}

	nextDay := Card{StatementDay: 16, DueDay: 5}
	period, statement, _ = chargePeriodFor(nextDay, now)
	if period != "2027-01" || statement.Format("2006-01-02") != "2027-01-16" {
		t.Fatalf("账单日次日应计入下一期 2027-01/01-16，实际 %s/%s", period, statement.Format("2006-01-02"))
	}
}

// 账单汇总：本期/下次的刷卡归属、当前与下次还款、已用/可用、累计消费。
func TestBuildCardBillsChargeBuckets(t *testing.T) {
	db, err := database.InitDB(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("init db: %v", err)
	}
	if err := database.AutoMigrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	user := seedUser(t, db, "bill", "admin")
	bucket, err := ensureCardBucket(db, user.ID)
	if err != nil {
		t.Fatalf("bucket: %v", err)
	}
	loc, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 17, 10, 0, 0, 0, loc)

	// 账单日 17（今天=账单日）→ 本期；账单日 16（今天=次日）→ 下一期。
	on := Card{UserID: user.ID, ListID: bucket.ID, Name: "今", Bank: "测试银行", StatementDay: 17, DueDay: 5, Position: 1}
	next := Card{UserID: user.ID, ListID: bucket.ID, Name: "明", Bank: "测试银行", StatementDay: 16, DueDay: 5, Position: 2}
	if err := db.Create(&on).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&next).Error; err != nil {
		t.Fatal(err)
	}
	pOn, _, _ := chargePeriodFor(on, now)
	pNext, _, _ := chargePeriodFor(next, now)
	chargeDay := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	for _, c := range []CardCharge{
		{UserID: user.ID, CardID: on.ID, ChargeDate: chargeDay, Period: pOn, Amount: 1000, Note: "本期消费"},
		{UserID: user.ID, CardID: next.ID, ChargeDate: chargeDay, Period: pNext, Amount: 2500, Note: "下期消费"},
		{UserID: user.ID, CardID: next.ID, ChargeDate: time.Date(2026, 11, 17, 0, 0, 0, 0, loc), Period: "2026-11", Amount: 500, Note: "往期消费"},
	} {
		if err := db.Create(&c).Error; err != nil {
			t.Fatal(err)
		}
	}
	bills, err := buildCardBills(db, user.ID, now)
	if err != nil {
		t.Fatalf("bill: %v", err)
	}
	if len(bills) != 2 {
		t.Fatalf("应有 2 张卡的账单，实际 %d", len(bills))
	}
	b0, b1 := bills[0], bills[1]
	if b0.CardID != on.ID || b0.CurrentChargesCents != 1000 || b0.NextChargesCents != 0 || b0.CurrentRepayCents != 1000 {
		t.Fatalf("账单日当天的卡应计入本期：%+v", b0)
	}
	if b1.CardID != next.ID || b1.CurrentChargesCents != 0 || b1.NextChargesCents != 2500 || b1.NextRepayCents != 2500 {
		t.Fatalf("账单日次日应计入下期：%+v", b1)
	}
	if b1.TotalChargesCents != 3000 || b1.UsedCents != 2500 || b1.AvailableCents != 0 {
		t.Fatalf("下期卡应有累计 3000/已用 2500/可用 0（额度未填）：%+v", b1)
	}
	if len(b1.Charges) != 2 || b1.Charges[0].Running != 500 || b1.Charges[1].Running != 3000 {
		t.Fatalf("明细应按日期累计 500→3000：%+v", b1.Charges)
	}
}

// 还款金额可为 0 / 部分还款：写 paid_amount，但不改账单的应还金额；撤销后应还仍在。
func TestPayStatementZeroAndPartial(t *testing.T) {
	db, err := database.InitDB(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("init db: %v", err)
	}
	if err := database.AutoMigrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	user := seedUser(t, db, "repay", "admin")
	bucket, err := ensureCardBucket(db, user.ID)
	if err != nil {
		t.Fatal(err)
	}
	loc, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 18, 10, 0, 0, 0, loc)
	card := Card{UserID: user.ID, ListID: bucket.ID, Name: "还款卡", StatementDay: 1, DueDay: 20, Position: 1}
	if err := db.Create(&card).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := upsertStatement(db, user.ID, card, "2026-12", 123456, 0, "账单"); err != nil {
		t.Fatal(err)
	}
	// 还 0 元
	row, err := payStatement(db, user.ID, card, "2026-12", 0, now)
	if err != nil {
		t.Fatal(err)
	}
	if row.PaidAt == nil || row.PaidAmount != 0 || row.Amount != 123456 {
		t.Fatalf("还 0 应记 paid_at/paid_amount=0 且保留应还 123456：%+v", row)
	}
	// 部分还款 500 元
	row, err = payStatement(db, user.ID, card, "2026-12", 50000, now)
	if err != nil {
		t.Fatal(err)
	}
	if row.PaidAmount != 50000 || row.Amount != 123456 {
		t.Fatalf("部分还款应记 50000 且保留应还：%+v", row)
	}
	if _, err := payStatement(db, user.ID, card, "2026-12", -1, now); err == nil {
		t.Fatal("负数还款应报错")
	}
}

// 计算口径：手填「本期金额」优先（它是银行账单总额，可能已含刷卡），没填才用本期刷卡合计；
// 待还、已用/可用、还款计划、账单、待还卡片都跟这个口径一致。
func TestCardDueManualPrecedence(t *testing.T) {
	db, err := database.InitDB(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("init db: %v", err)
	}
	if err := database.AutoMigrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	user := seedUser(t, db, "due", "admin")
	bucket, err := ensureCardBucket(db, user.ID)
	if err != nil {
		t.Fatal(err)
	}
	loc, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 18, 10, 0, 0, 0, loc)
	card := Card{UserID: user.ID, ListID: bucket.ID, Name: "口径卡", StatementDay: 5, DueDay: 25, Limit: 5000000}
	if err := db.Create(&card).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := upsertStatement(db, user.ID, card, "2026-12", 123456, 0, "银行账单"); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&CardCharge{UserID: user.ID, CardID: card.ID,
		ChargeDate: time.Date(2026, 12, 15, 0, 0, 0, 0, loc), Period: "2026-12", Amount: 50000, Note: "刷卡"}).Error; err != nil {
		t.Fatal(err)
	}
	if got := cardDueCents(db, user.ID, card.ID, "2026-12", 123456); got != 123456 {
		t.Fatalf("手填账单 123456 优先，应还 123456，实际 %d", got)
	}
	if got := cardDueCents(db, user.ID, card.ID, "2026-12", 0); got != 50000 {
		t.Fatalf("没填账单时用刷卡合计 50000，实际 %d", got)
	}
	dto, err := buildCardDTO(db, card, now)
	if err != nil {
		t.Fatal(err)
	}
	if dto.CurrentCharges != 50000 || dto.UnpaidTotal != 123456 || dto.UnpaidCount != 1 {
		t.Fatalf("DTO 应还/待还应取 123456（不是 123456+50000），实际 charges=%d unpaid=%d/%d", dto.CurrentCharges, dto.UnpaidTotal, dto.UnpaidCount)
	}
	bills, err := buildCardBills(db, user.ID, now)
	if err != nil || len(bills) != 1 {
		t.Fatalf("bill: %v %d", err, len(bills))
	}
	b := bills[0]
	if b.CurrentRepayCents != 123456 || b.CurrentChargesCents != 50000 || b.UsedCents != 123456 || b.AvailableCents != 5000000-123456 {
		t.Fatalf("账单/已用应按应还 123456（不重复算刷卡）：%+v", b)
	}
	periods, err := cardPeriods(db, card, now, 2)
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range periods {
		if p.Current && (p.Period != "2026-12" || p.Amount != 123456) {
			t.Fatalf("还款计划当期应为 2026-12/应还 123456，实际 %+v", p)
		}
	}
	bc, err := billingCards(db, user.ID, now)
	if err != nil {
		t.Fatal(err)
	}
	if bc.Count != 1 || bc.TotalCents != 123456 || bc.Cards[0].AmountCents != 123456 {
		t.Fatalf("账单已出的待还卡应显示应还 123456，实际 %+v", bc)
	}
}

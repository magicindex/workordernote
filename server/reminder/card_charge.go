package reminder

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"smallgo/server/response"
)

// 信用卡「刷卡」记账（用户 2026-12-17）。
//
// 归属账单期（记在 CardCharge.Period）：
//   - 今天在「当前账单期」的账单日当天或之前 → 本期（计入本期还款）；
//   - 账单日的次日及以后 → 下一期（计入下次账单金额）。
//
// 「当前账单期」沿用卡片当前显示的那一期（currentPeriod + 已还后推进的规则），
// 所以和卡面上的「本期应还」是同一期。

// effectiveCurrentPeriod 和卡片当前显示的那一期保持一致：
// 当前这一期已经点过「已还」时，卡片会推进到下一期（buildCardDTO 的逻辑），
// 刷卡归属也必须跟着推进，否则还完本期后当天刷的卡会被记到已还清的旧期里。
func effectiveCurrentPeriod(db *gorm.DB, card Card, at time.Time) (period string, statement, due time.Time) {
	period, statement, due = currentPeriod(card, at)
	var row CardStatement
	if err := db.Where("user_id = ? AND card_id = ? AND period = ? AND deleted_at IS NULL",
		card.UserID, card.ID, period).First(&row).Error; err == nil && row.PaidAt != nil {
		period, statement, due = nextPeriod(card, statement)
	}
	return
}

// chargePeriodFromCurrent 根据「当前这一期」算今天刷卡的归属：
// 今天在账单日当天或之前 → 本期；账单日次日及以后 → 下一期。
func chargePeriodFromCurrent(card Card, curPeriod string, curStatement, curDue time.Time, at time.Time) (period string, statement, due time.Time) {
	today := time.Date(at.Year(), at.Month(), at.Day(), 0, 0, 0, 0, at.Location())
	if !today.After(curStatement) {
		return curPeriod, curStatement, curDue
	}
	return nextPeriod(card, curStatement)
}

// chargePeriodFor 不查库的简化版（当前这一期未还时）；handler 用 effectiveCurrentPeriod。
func chargePeriodFor(card Card, at time.Time) (period string, statement, due time.Time) {
	curPeriod, curStatement, curDue := currentPeriod(card, at)
	return chargePeriodFromCurrent(card, curPeriod, curStatement, curDue, at)
}

// cardChargesForPeriod 某一期已记的刷卡合计。
func cardChargesForPeriod(db *gorm.DB, userID, cardID uint, period string) (int64, error) {
	var total int64
	err := db.Model(&CardCharge{}).
		Where("user_id = ? AND card_id = ? AND period = ? AND deleted_at IS NULL", userID, cardID, period).
		Select("COALESCE(SUM(amount), 0)").Scan(&total).Error
	return total, err
}

// CardChargeView 是账单/明细里的刷卡行。
type CardChargeView struct {
	ID        uint   `json:"id"`
	Date      string `json:"date"` // YYYY-MM-DD
	Amount    int64  `json:"amount_cents"`
	Note      string `json:"note"`
	Period    string `json:"period"`
	Bucket    string `json:"bucket"`        // current / next / other
	Running   int64  `json:"running_cents"` // 按日期正序的累计消费（财务台账的余额列）
	CreatedAt string `json:"created_at,omitempty"`
}

// CardBillDTO 是「账单」弹窗里一张卡的财务汇总 + 刷卡明细。
type CardBillDTO struct {
	CardID       uint   `json:"card_id"`
	Bank         string `json:"bank"`
	Name         string `json:"name"`
	Tail         string `json:"tail"`
	Color        string `json:"color"`
	StatementDay int    `json:"statement_day"`
	DueDay       int    `json:"due_day"`
	LimitCents   int64  `json:"limit_cents"`

	CurrentPeriod         string `json:"current_period"`
	CurrentStatementDate  string `json:"current_statement_date"`
	CurrentDueDate        string `json:"current_due_date"`
	CurrentStatementCents int64  `json:"current_statement_cents"`
	CurrentChargesCents   int64  `json:"current_charges_cents"`
	CurrentRepayCents     int64  `json:"current_repay_cents"`

	NextPeriod         string `json:"next_period"`
	NextStatementDate  string `json:"next_statement_date"`
	NextDueDate        string `json:"next_due_date"`
	NextStatementCents int64  `json:"next_statement_cents"`
	NextChargesCents   int64  `json:"next_charges_cents"`
	NextRepayCents     int64  `json:"next_repay_cents"`

	UsedCents         int64            `json:"used_cents"`      // 本期 + 下次已记刷卡
	AvailableCents    int64            `json:"available_cents"` // 额度 - 已用（不低于 0）
	TotalChargesCents int64            `json:"total_charges_cents"`
	Charges           []CardChargeView `json:"charges"`
}

// buildCardBills 汇总当前用户所有卡的账单（卡片顺序与卡片列表一致）。
func buildCardBills(db *gorm.DB, userID uint, now time.Time) ([]CardBillDTO, error) {
	bucket, err := findCardBucket(db, userID, false)
	if err != nil {
		return nil, err
	}
	if bucket == nil {
		return []CardBillDTO{}, nil
	}
	var cards []Card
	if err := db.Where("user_id = ? AND list_id = ? AND deleted_at IS NULL", userID, bucket.ID).
		Order("position, id").Find(&cards).Error; err != nil {
		return nil, err
	}
	out := make([]CardBillDTO, 0, len(cards))
	for _, card := range cards {
		dto, err := buildCardDTO(db, card, now)
		if err != nil {
			return nil, err
		}
		if dto.Current == nil {
			continue
		}
		cur := dto.Current
		nextP, nextS, nextD := nextPeriod(card, cur.StatementDate)
		var nextRow CardStatement
		nextAmt := int64(0)
		if e := db.Where("user_id = ? AND card_id = ? AND period = ? AND deleted_at IS NULL",
			userID, card.ID, nextP).First(&nextRow).Error; e == nil {
			nextAmt = nextRow.Amount
		}
		var charges []CardCharge
		if err := db.Where("user_id = ? AND card_id = ? AND deleted_at IS NULL", userID, card.ID).
			Order("charge_date ASC, id ASC").Find(&charges).Error; err != nil {
			return nil, err
		}
		views := make([]CardChargeView, 0, len(charges))
		var curCharges, nextCharges, total, running int64
		for _, c := range charges {
			running += c.Amount
			total += c.Amount
			bucketName := "other"
			switch c.Period {
			case cur.Period:
				bucketName = "current"
				curCharges += c.Amount
			case nextP:
				bucketName = "next"
				nextCharges += c.Amount
			}
			views = append(views, CardChargeView{
				ID: c.ID, Date: c.ChargeDate.Format("2006-01-02"), Amount: c.Amount, Note: c.Note,
				Period: c.Period, Bucket: bucketName, Running: running, CreatedAt: c.CreatedAt.Format("2006-01-02 15:04"),
			})
		}
		curDue := cardDueCents(db, userID, card.ID, cur.Period, cur.Amount)
		nextDue := cardDueCents(db, userID, card.ID, nextP, nextAmt)
		pastDue := int64(0)
		var unpaidRows []CardStatement
		if err := db.Where("user_id = ? AND card_id = ? AND deleted_at IS NULL AND paid_at IS NULL", userID, card.ID).
			Find(&unpaidRows).Error; err != nil {
			return nil, err
		}
		for _, u := range unpaidRows {
			if u.Period >= cur.Period {
				continue
			}
			pastDue += cardDueCents(db, userID, card.ID, u.Period, u.Amount)
		}
		used := curDue + nextDue + pastDue
		available := int64(0)
		if card.Limit > 0 {
			available = card.Limit - used
			if available < 0 {
				available = 0
			}
		}
		out = append(out, CardBillDTO{
			CardID: card.ID, Bank: card.Bank, Name: card.Name, Tail: cardTailNo(card.No), Color: card.Color,
			StatementDay: card.StatementDay, DueDay: card.DueDay, LimitCents: card.Limit,
			CurrentPeriod: cur.Period, CurrentStatementDate: cur.StatementDate.Format("2006-01-02"),
			CurrentDueDate: cur.DueDate.Format("2006-01-02"), CurrentStatementCents: cur.Amount,
			CurrentChargesCents: curCharges, CurrentRepayCents: curDue,
			NextPeriod: nextP, NextStatementDate: nextS.Format("2006-01-02"), NextDueDate: nextD.Format("2006-01-02"),
			NextStatementCents: nextAmt, NextChargesCents: nextCharges, NextRepayCents: nextDue,
			UsedCents: used, AvailableCents: available,
			TotalChargesCents: total, Charges: views,
		})
	}
	return out, nil
}

// POST /cards/:id/charges —— 记一笔刷卡。
func handleCreateCardCharge(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := parseID(c)
		if !ok {
			return
		}
		userID := currentUserID(c)
		var card Card
		if err := db.Where("id = ? AND user_id = ? AND deleted_at IS NULL", id, userID).First(&card).Error; err != nil {
			writeServiceError(c, err)
			return
		}
		var in struct {
			AmountCents int64  `json:"amount_cents"`
			Note        string `json:"note"`
		}
		if err := c.ShouldBindJSON(&in); err != nil {
			response.ErrorBadRequest(c, "请求格式不对")
			return
		}
		if in.AmountCents <= 0 {
			response.ErrorBadRequest(c, "刷卡金额要大于 0")
			return
		}
		note := strings.TrimSpace(in.Note)
		if utf8.RuneCountInString(note) > 200 {
			response.ErrorBadRequest(c, "刷卡备注最多 200 个字")
			return
		}
		now := time.Now()
		curP, curS, curD := effectiveCurrentPeriod(db, card, now)
		period, statement, due := chargePeriodFromCurrent(card, curP, curS, curD, now)
		bucket := "current"
		if period != curP {
			bucket = "next"
		}
		uid, err := newSyncUID()
		if err != nil {
			response.ErrorInternal(c, "生成同步标识失败")
			return
		}
		row := CardCharge{
			SyncUID: uid, UserID: userID, CardID: card.ID,
			ChargeDate: time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()),
			Period:     period, Amount: in.AmountCents, Note: note,
		}
		if err := db.Create(&row).Error; err != nil {
			response.ErrorInternal(c, "记录刷卡失败")
			return
		}
		publishDataChanged(userID, "card", "charged", card.ID, originClientID(c))
		response.Success(c, gin.H{
			"id": row.ID, "card_id": card.ID, "amount_cents": row.Amount, "note": row.Note,
			"charge_date": row.ChargeDate.Format("2006-01-02"), "period": period,
			"statement_date": statement.Format("2006-01-02"), "due_date": due.Format("2006-01-02"),
			"bucket": bucket,
		})
	}
}

// DELETE /cards/:id/charges/:chargeID —— 记错了可以删（软删，同步也会带走）。
func handleDeleteCardCharge(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := parseID(c)
		if !ok {
			return
		}
		cid, err := strconv.ParseUint(c.Param("chargeID"), 10, 64)
		if err != nil || cid == 0 {
			response.ErrorBadRequest(c, "无效的刷卡记录 ID")
			return
		}
		chargeID := uint(cid)
		userID := currentUserID(c)
		var row CardCharge
		if err := db.Where("id = ? AND card_id = ? AND user_id = ? AND deleted_at IS NULL", chargeID, id, userID).First(&row).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				response.Error(c, http.StatusNotFound, response.CodeNotFound, "刷卡记录不存在")
				return
			}
			response.ErrorInternal(c, "读取刷卡记录失败")
			return
		}
		now := time.Now()
		if err := db.Model(&row).Update("deleted_at", now).Error; err != nil {
			response.ErrorInternal(c, "删除刷卡记录失败")
			return
		}
		publishDataChanged(userID, "card", "uncharged", id, originClientID(c))
		response.Success(c, nil)
	}
}

// GET /cards/bill ——「账单」弹窗：每张卡的额度记账/当前与下次还款/刷卡明细。
func handleCardsBill(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := currentUserID(c)
		bills, err := buildCardBills(db, userID, time.Now())
		if err != nil {
			response.ErrorInternal(c, "读取账单失败")
			return
		}
		response.Success(c, bills)
	}
}

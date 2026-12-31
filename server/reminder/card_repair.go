package reminder

import (
	"errors"
	"regexp"
	"strings"
	"time"

	"gorm.io/gorm"
)

// 信用卡还款提醒的历史数据修复。
//
// 0.26.0 把「还款日前 N 天单独提醒」并入「账单日起提醒到还款日」窗口，
// 但旧提醒备注里还留着「还款日前 3 天会提前提醒一次」，和卡片页的
// 「账单日起提醒，还款日 23:59 到期」对不上。
//
// 另外，卡片还款、任务列表手动完成、双机同步三条路径都可能让「还款日」
// 提醒和账单的已还周期错位：
//   - 已经还过的周期，提醒还停在那一期（截图里的浦发卡、建行卡）；
//   - 任务列表先勾了本期、再从卡片点还款，会多写一条下一期的完成记录
//     （信用贷 2026-12-18 就是 12 月先手动完成、22 秒后点还款，提醒被推到 2 月）；
//   - 同步把旧提醒状态盖回来。
//
// 修复以卡片账单（账单期/已还状态）和提醒自己的完成记录为准：
//   1. 去掉旧文案中的提前提醒行，换成当前窗口文案；
//   2. 删掉「和某次还款同时生成、却落在该账单周期之后」的完成记录；
//   3. 按剩余完成记录与最近已还账单算出下一期应还款日，修正被落下的提醒。
//
// 这个修复既挂在启动迁移里，也在每次同步落地后跑一遍，避免下一次同步再把
// 提醒盖回旧周期。幂等：没有不一致时不写任何数据。

const cardPaymentCompletionTolerance = 5 * time.Second

var obsoleteCardAdvanceNoteLine = regexp.MustCompile(`^还款日前 [0-9]+ 天会提前提醒一次$`)

type cardReminderRepairStats struct {
	Reminders          int
	RemovedCompletions int
	Users              []uint
}

// repairCardReminderNote 把旧版「还款日前 N 天会提前提醒一次」换成现在的
// 提醒窗口说明；保留用户自己改过的其它备注行。
func repairCardReminderNote(notes string) (string, bool) {
	lines := strings.Split(notes, "\n")
	out := make([]string, 0, len(lines))
	changed := false
	seenWindow := false
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if obsoleteCardAdvanceNoteLine.MatchString(trimmed) {
			line = cardReminderWindowNote
			trimmed = line
			changed = true
		}
		if trimmed == cardReminderWindowNote {
			if seenWindow {
				changed = true
				continue
			}
			seenWindow = true
		}
		out = append(out, line)
	}
	if !changed {
		return notes, false
	}
	return strings.Join(out, "\n"), true
}

// removeMisappliedCardPaymentCompletion 删除「还款时顺手写错周期」的完成记录。
//
// 典型场景：任务列表里先勾了本期提醒（提醒滚到下一期），接着在卡片上点「还款」。
// completeReminder 会按当前提醒再滚一期，于是同一笔还款凭空多出一条下一期的完成记录。
// 这里按「完成时间紧挨着账单 paid_at」认出这笔还款留下的完成记录；如果它的
// scheduled_for 已经晚于该账单的还款日，就是多出来的那一期，软删掉。
func removeMisappliedCardPaymentCompletion(tx *gorm.DB, item Reminder) (int, error) {
	var paidStatements []CardStatement
	if err := tx.Where("user_id = ? AND card_id = ? AND deleted_at IS NULL AND paid_at IS NOT NULL",
		item.UserID, item.CardID).Find(&paidStatements).Error; err != nil {
		return 0, err
	}
	if len(paidStatements) == 0 {
		return 0, nil
	}
	var completions []Completion
	if err := tx.Where("user_id = ? AND reminder_id = ? AND deleted_at IS NULL",
		item.UserID, item.ID).Find(&completions).Error; err != nil {
		return 0, err
	}
	loc := shanghai()
	removed := 0
	for i := range completions {
		c := &completions[i]
		if c.ScheduledFor == nil {
			continue
		}
		scheduled := c.ScheduledFor.In(loc)
		for j := range paidStatements {
			s := &paidStatements[j]
			if s.PaidAt == nil {
				continue
			}
			diff := c.CompletedAt.Sub(*s.PaidAt)
			if diff < 0 {
				diff = -diff
			}
			if diff > cardPaymentCompletionTolerance {
				continue
			}
			if !dayOf(scheduled, loc).After(dayOf(s.DueDate.In(loc), loc)) {
				continue
			}
			if err := tx.Where("id = ?", c.ID).Delete(&Completion{}).Error; err != nil {
				return removed, err
			}
			removed++
			break
		}
	}
	return removed, nil
}

// expectedCardReminderDue 算这张卡的还款日提醒下一期应在哪一天：
// 取「最近一条完成记录的下一期」和「最近一期已还账单的下一期」中较晚的那个。
//
// 只看完成记录会漏掉同步丢掉的记录；只看账单会漏掉用户在任务列表里手动完成、
// 但还没在卡片上点还款的周期。两者取较晚能同时照顾到。
func expectedCardReminderDue(tx *gorm.DB, item Reminder) (time.Time, bool, error) {
	var candidates []time.Time

	// 1) 最近一次完成记录（不包含被撤销/软删的）。
	var latest Completion
	var found bool
	err := tx.Where("user_id = ? AND reminder_id = ? AND deleted_at IS NULL AND scheduled_for IS NOT NULL",
		item.UserID, item.ID).Order("scheduled_for DESC, id DESC").First(&latest).Error
	if err == nil {
		found = true
		next, nextErr := nextOccurrenceWithCalendar(*latest.ScheduledFor, item.RepeatRule, item.Calendar, item.LunarAnchor)
		if nextErr != nil {
			return time.Time{}, false, nextErr
		}
		if next.After(*latest.ScheduledFor) {
			candidates = append(candidates, next)
		}
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return time.Time{}, false, err
	}

	// 2) 最近一期已还账单的下一期。只有卡片还在时才能按卡片的账单日/还款日推算。
	var card Card
	err = tx.Where("id = ? AND deleted_at IS NULL", item.CardID).First(&card).Error
	if err == nil && validCardDay(card.StatementDay) && validCardDay(card.DueDay) {
		var last CardStatement
		stmtErr := tx.Where("user_id = ? AND card_id = ? AND deleted_at IS NULL AND paid_at IS NOT NULL",
			item.UserID, item.CardID).Order("period DESC, id DESC").First(&last).Error
		if stmtErr == nil {
			if statement, _, parseErr := parsePeriodDates(card, last.Period); parseErr == nil {
				_, _, nextDue := nextPeriod(card, statement)
				candidates = append(candidates, withCardDueClock(nextDue))
				found = true
			}
		} else if !errors.Is(stmtErr, gorm.ErrRecordNotFound) {
			return time.Time{}, false, stmtErr
		}
	} else if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return time.Time{}, false, err
	}

	if !found || len(candidates) == 0 {
		return time.Time{}, false, nil
	}
	due := candidates[0]
	for _, candidate := range candidates[1:] {
		if candidate.After(due) {
			due = candidate
		}
	}
	return due, true, nil
}

// repairCardReminders 修正历史信用卡还款提醒，返回改动计数与涉及用户。
// 挂在启动迁移和同步落地后；没有问题时不会写库。
func repairCardReminders(tx *gorm.DB) (cardReminderRepairStats, error) {
	var stats cardReminderRepairStats
	var rows []Reminder
	if err := tx.Where("card_id <> 0 AND card_role = ? AND deleted_at IS NULL", cardRoleDue).
		Find(&rows).Error; err != nil {
		return stats, err
	}
	now := time.Now()
	for i := range rows {
		item := &rows[i]
		removed, err := removeMisappliedCardPaymentCompletion(tx, *item)
		if err != nil {
			return stats, err
		}
		stats.RemovedCompletions += removed

		updates := map[string]interface{}{}
		if note, changed := repairCardReminderNote(item.Notes); changed {
			item.Notes = note
			updates["notes"] = note
		}

		dueChanged := false
		if item.CompletedAt == nil && item.DueAt != nil && item.RepeatRule != "" && item.RepeatRule != "none" {
			expected, ok, err := expectedCardReminderDue(tx, *item)
			if err != nil {
				return stats, err
			}
			if ok {
				shouldSet := expected.After(*item.DueAt) || (removed > 0 && expected.Before(*item.DueAt))
				if shouldSet {
					item.DueAt = &expected
					item.SnoozedUntil = nil
					updates["due_at"] = expected
					updates["snoozed_until"] = nil
					dueChanged = true
				}
			}
		}

		if len(updates) > 0 {
			updates["version"] = item.Version + 1
			updates["updated_at"] = now
			if err := tx.Model(&Reminder{}).Where("id = ?", item.ID).Updates(updates).Error; err != nil {
				return stats, err
			}
			stats.Reminders++
		}
		if removed > 0 || len(updates) > 0 {
			stats.Users = append(stats.Users, item.UserID)
		}
		if dueChanged {
			// 这一期已经还过/已完成，之前弹出的「到点」「逾期」通知不再算是新的。
			if err := retireCardReminderNotifications(tx, item.UserID, item.ID, now); err != nil {
				return stats, err
			}
			var channelRows []ReminderChannel
			if err := tx.Where("reminder_id = ? AND user_id = ? AND enabled = ?", item.ID, item.UserID, true).
				Find(&channelRows).Error; err != nil {
				return stats, err
			}
			channels := make([]string, 0, len(channelRows))
			for _, row := range channelRows {
				channels = append(channels, row.Channel)
			}
			if err := rebuildJobs(tx, *item, channels); err != nil {
				return stats, err
			}
		}
	}
	stats.Users = dedupeUint(stats.Users)
	return stats, nil
}

func retireCardReminderNotifications(tx *gorm.DB, userID, reminderID uint, at time.Time) error {
	if err := retireDueNotifications(tx, userID, reminderID, at); err != nil {
		return err
	}
	return tx.Model(&Notification{}).
		Where("user_id = ? AND reminder_id = ? AND type = ? AND read_at IS NULL", userID, reminderID, "reminder_overdue").
		Update("read_at", &at).Error
}

func dayOf(t time.Time, loc *time.Location) time.Time {
	t = t.In(loc)
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, loc)
}

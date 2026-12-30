package reminder

import (
	"encoding/json"
	"strings"
	"time"

	"smallgo/server/carlog"
	"smallgo/server/database"
	"smallgo/server/sysconfig"
	"smallgo/server/timetable"
	"smallgo/server/version"

	"gorm.io/gorm"
)

// buildSyncSnapshot 读出本机的全部可同步数据，组装成一份同步报文。
//
// 同步哪些、不同步哪些，是一条条权衡出来的：
//
//   - 同步：清单、提醒/记事、完成历史、提醒所选的渠道名、信用卡与账单、
//     课程表与条目、个人偏好（主题/字号/通知分钟/栏目开关…）、站点设置。
//     这些是用户真正的内容资产，换一台机器应该一模一样。
//   - 不同步：账号密码、API Key / 同步令牌 / JWT 密钥等凭据（syncConfigSecrets），
//     通知渠道绑定（邮箱/短信/机器人凭据）、投递记录、站内通知、操作日志、
//     飞牛绑定关系。把对端的短信凭据搬过来会在错误的机器上发消息。
//
// 顺序固定为 用户 → 清单 → 提醒 → 完成历史：应用时按同一顺序落地，
// 提醒要靠清单、完成历史要靠提醒，先有后引用。
func buildSyncSnapshot(db *gorm.DB) (syncSnapshot, error) {
	settings, err := loadSyncSettings(db)
	if err != nil {
		return syncSnapshot{}, err
	}
	snap := syncSnapshot{
		Format:      syncFormat,
		InstanceID:  settings.InstanceID,
		AppName:     version.AppName,
		AppVersion:  version.Version,
		SiteTitle:   syncConfigValue(db, "site_title"),
		GeneratedAt: time.Now(),
	}

	users, err := usernameByID(db)
	if err != nil {
		return snap, err
	}
	snap.Users = make([]syncUser, 0, len(users))
	{
		var rows []struct {
			ID       uint
			Username string
			Role     string
		}
		if err := db.Table("users").Select("id, username, role").Find(&rows).Error; err != nil {
			return snap, err
		}
		for _, r := range rows {
			snap.Users = append(snap.Users, syncUser{Username: r.Username, Role: r.Role})
		}
	}
	var lists []List
	if err := db.Find(&lists).Error; err != nil {
		return snap, err
	}
	listUID := make(map[uint]string, len(lists))
	snap.Lists = make([]syncList, 0, len(lists))
	for _, l := range lists {
		listUID[l.ID] = l.SyncUID
		snap.Lists = append(snap.Lists, syncList{
			UID:       l.SyncUID,
			Owner:     users[l.UserID],
			Name:      l.Name,
			Color:     l.Color,
			TextColor: l.TextColor,
			Icon:      l.Icon,
			Position:  l.Position,
			IsDefault: l.IsDefault,
			Template:  l.Template,
			Deleted:   l.DeletedAt != nil,
			CreatedAt: l.CreatedAt,
			UpdatedAt: l.UpdatedAt,
		})
	}

	// 信用卡与账单期：卡片用 list_uid 指清单；账单期用 card_uid 指卡片。
	var cards []Card
	if err := db.Find(&cards).Error; err != nil {
		return snap, err
	}
	cardUID := make(map[uint]string, len(cards))
	snap.Cards = make([]syncCard, 0, len(cards))
	for _, card := range cards {
		cardUID[card.ID] = card.SyncUID
		snap.Cards = append(snap.Cards, syncCard{
			UID: card.SyncUID, Owner: users[card.UserID], ListUID: listUID[card.ListID],
			Name: card.Name, Bank: card.Bank, No: card.No, Holder: card.Holder, Limit: card.Limit,
			StatementDay: card.StatementDay, DueDay: card.DueDay,
			AdvanceDays: card.AdvanceDays, AutoRepeat: card.AutoRepeat,
			Notes: card.Notes, Color: card.Color, Position: card.Position,
			InstallmentPeriods: card.InstallmentPeriods, InstallmentPaid: card.InstallmentPaid,
			InstallmentPrincipal: card.InstallmentPrincipal, InstallmentRate: card.InstallmentRate,
			Deleted: card.DeletedAt != nil, CreatedAt: card.CreatedAt, UpdatedAt: card.UpdatedAt,
		})
	}

	var statements []CardStatement
	if err := db.Find(&statements).Error; err != nil {
		return snap, err
	}
	snap.CardStatements = make([]syncCardStatement, 0, len(statements))
	for _, st := range statements {
		snap.CardStatements = append(snap.CardStatements, syncCardStatement{
			UID: st.SyncUID, Owner: users[st.UserID], CardUID: cardUID[st.CardID],
			Period: st.Period, StatementDate: st.StatementDate, DueDate: st.DueDate,
			Amount: st.Amount, Minimum: st.Minimum, PaidAt: st.PaidAt, PaidAmount: st.PaidAmount,
			Note: st.Note, Deleted: st.DeletedAt != nil, CreatedAt: st.CreatedAt, UpdatedAt: st.UpdatedAt,
		})
	}

	var charges []CardCharge
	if err := db.Find(&charges).Error; err != nil {
		return snap, err
	}
	snap.CardCharges = make([]syncCardCharge, 0, len(charges))
	for _, ch := range charges {
		snap.CardCharges = append(snap.CardCharges, syncCardCharge{
			UID: ch.SyncUID, Owner: users[ch.UserID], CardUID: cardUID[ch.CardID],
			ChargeDate: ch.ChargeDate, Period: ch.Period, Amount: ch.Amount, Note: ch.Note,
			Deleted: ch.DeletedAt != nil, CreatedAt: ch.CreatedAt, UpdatedAt: ch.UpdatedAt,
		})
	}

	var reminders []Reminder
	if err := db.Find(&reminders).Error; err != nil {
		return snap, err
	}
	channelRows, err := loadChannelNames(db)
	if err != nil {
		return snap, err
	}
	reminderUID := make(map[uint]string, len(reminders))
	for _, r := range reminders {
		reminderUID[r.ID] = r.SyncUID
	}
	snap.Reminders = make([]syncReminder, 0, len(reminders))
	for _, r := range reminders {
		progress := r.Progress
		snap.Reminders = append(snap.Reminders, syncReminder{
			UID:                 r.SyncUID,
			Owner:               users[r.UserID],
			ListUID:             listUID[r.ListID],
			Title:               r.Title,
			Notes:               r.Notes,
			Color:               r.Color,
			BottomText:          r.BottomText,
			Icon:                r.Icon,
			CardRole:            r.CardRole,
			CardUID:             cardUID[r.CardID],
			Kind:                r.Kind,
			ParentUID:           reminderUID[r.ParentID],
			Progress:            &progress,
			Priority:            r.Priority,
			DueAt:               r.DueAt,
			AllDay:              r.AllDay,
			StartAt:             r.StartAt,
			EndAt:               r.EndAt,
			RepeatRule:          r.RepeatRule,
			Calendar:            r.Calendar,
			LunarAnchor:         r.LunarAnchor,
			Accent:              r.Accent,
			Background:          r.Background,
			BgBlur:              r.BgBlur,
			BgMask:              r.BgMask,
			RepeatNotifyMinutes: r.RepeatNotifyMinutes,
			CompletedAt:         r.CompletedAt,
			CompletedNote:       r.CompletedNote,
			SnoozedUntil:        r.SnoozedUntil,
			Position:            r.Position,
			Version:             r.Version,
			Channels:            channelRows[r.ID],
			Deleted:             r.DeletedAt != nil,
			PurgedAt:            r.PurgedAt,
			CreatedAt:           r.CreatedAt,
			UpdatedAt:           r.UpdatedAt,
		})
	}

	// 完成记录要**连软删的一起发**：deleted_at 就是「这条被撤回了」的墓碑，
	// 用 Unscoped 才看得到（普通查询会被 GORM 自动过滤掉）。
	var completions []Completion
	if err := db.Unscoped().Find(&completions).Error; err != nil {
		return snap, err
	}
	snap.Completions = make([]syncCompletion, 0, len(completions))
	for _, c := range completions {
		snap.Completions = append(snap.Completions, syncCompletion{
			UID:           c.SyncUID,
			Owner:         users[c.UserID],
			ReminderUID:   reminderUID[c.ReminderID],
			TitleSnapshot: c.TitleSnapshot,
			ScheduledFor:  c.ScheduledFor,
			CompletedAt:   c.CompletedAt,
			Note:          c.Note,
			Deleted:       c.DeletedAt.Valid,
		})
	}
	// ---- 课程表 ----
	var tables []timetable.Timetable
	if err := db.Unscoped().Find(&tables).Error; err != nil {
		return snap, err
	}
	tableUID := make(map[uint]string, len(tables))
	snap.Timetables = make([]syncTimetable, 0, len(tables))
	for _, t := range tables {
		tableUID[t.ID] = t.SyncUID
		var periods []timetable.CoursePeriod
		if t.PeriodsJSON != "" {
			_ = json.Unmarshal([]byte(t.PeriodsJSON), &periods)
		}
		out := make([]syncCoursePeriod, 0, len(periods))
		for _, p := range periods {
			out = append(out, syncCoursePeriod{Section: p.Section, Start: p.Start, End: p.End})
		}
		stamp := t.UpdatedAt
		if t.DeletedAt.Valid && t.DeletedAt.Time.After(stamp) {
			stamp = t.DeletedAt.Time
		}
		snap.Timetables = append(snap.Timetables, syncTimetable{
			UID: t.SyncUID, Owner: users[t.UserID], Name: t.Name, Location: t.Location,
			Position: t.Position, LessonMinutes: t.LessonMinutes, BreakMinutes: t.BreakMinutes,
			PeriodCount: t.PeriodCount, Periods: out, Deleted: t.DeletedAt.Valid,
			CreatedAt: t.CreatedAt, UpdatedAt: stamp,
		})
	}
	var entries []timetable.TimetableEntry
	if err := db.Unscoped().Find(&entries).Error; err != nil {
		return snap, err
	}
	snap.TimetableEntries = make([]syncTimetableEntry, 0, len(entries))
	for _, e := range entries {
		// 软删不会改 updated_at，墓碑时间就是删除时刻；不带上它，对端会一直
		// 判成「我这边更新」而不肯删。
		stamp := e.UpdatedAt
		if e.DeletedAt.Valid && e.DeletedAt.Time.After(stamp) {
			stamp = e.DeletedAt.Time
		}
		snap.TimetableEntries = append(snap.TimetableEntries, syncTimetableEntry{
			UID: e.SyncUID, Owner: users[e.UserID], TimetableUID: tableUID[e.TimetableID],
			Title: e.Title, Kind: e.Kind, Weekday: e.Weekday, WeekStart: e.WeekStart, StartTime: e.StartTime,
			EndTime: e.EndTime, Location: e.Location, Teacher: e.Teacher, Note: e.Note,
			Color: e.Color, Deleted: e.DeletedAt.Valid, CreatedAt: e.CreatedAt, UpdatedAt: stamp,
		})
	}

	// ---- 养车录 ----
	var carRecords []carlog.CarRecord
	if err := db.Unscoped().Find(&carRecords).Error; err != nil {
		return snap, err
	}
	snap.CarRecords = make([]syncCarRecord, 0, len(carRecords))
	for _, r := range carRecords {
		stamp := r.UpdatedAt
		if r.DeletedAt.Valid && r.DeletedAt.Time.After(stamp) {
			stamp = r.DeletedAt.Time
		}
		snap.CarRecords = append(snap.CarRecords, syncCarRecord{
			UID: r.SyncUID, Owner: users[r.UserID], Vehicle: r.Vehicle, Category: r.Category,
			Title: r.Title, Date: r.Date, Mileage: r.Mileage, CostCents: r.CostCents,
			Parts: r.Parts, Shop: r.Shop, Note: r.Note, Deleted: r.DeletedAt.Valid,
			CreatedAt: r.CreatedAt, UpdatedAt: stamp,
		})
	}

	// ---- 设置：个人偏好 + 站点设置（凭据类键一律不发）----
	var rows []database.SystemConfig
	if err := db.Find(&rows).Error; err != nil {
		return snap, err
	}
	for _, row := range rows {
		// 安卓客户端已下线（2026-10-29）：历史 android_* 配置不再参与同步，
		// 否则对端启动时刚清掉的行会被下一次同步原样拉回来。
		if syncConfigSecrets[row.Key] || strings.HasPrefix(row.Key, "sync_") || strings.HasPrefix(row.Key, "android") {
			continue
		}
		if row.UserID == 0 {
			if def, ok := sysconfig.GetConfigDef(row.Key); ok && def.Internal {
				continue
			}
			snap.SystemConfigs = append(snap.SystemConfigs, syncSystemConfig{
				Key: row.Key, Value: row.Value, UpdatedAt: row.UpdatedAt,
			})
			continue
		}
		owner, ok := users[row.UserID]
		if !ok {
			continue
		}
		snap.UserConfigs = append(snap.UserConfigs, syncUserConfig{
			Owner: owner, Key: row.Key, Value: row.Value, UpdatedAt: row.UpdatedAt,
		})
	}
	return snap, nil
}

// loadChannelNames 读「提醒 ID → 已启用渠道名」。只带名字不带 Targets，
// 原因见 syncReminder.Channels。
func loadChannelNames(db *gorm.DB) (map[uint][]string, error) {
	var rows []ReminderChannel
	if err := db.Where("enabled = ?", true).Order("reminder_id ASC, channel ASC").Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make(map[uint][]string)
	for _, row := range rows {
		out[row.ReminderID] = append(out[row.ReminderID], row.Channel)
	}
	return out, nil
}

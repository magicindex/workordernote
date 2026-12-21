package reminder

import (
	"strings"
	"testing"
	"time"

	"smallgo/server/carlog"
	"smallgo/server/database"
	"smallgo/server/timetable"
)

// 课程表与设置的双机同步（0.39.0）：用户 2026-10-19 要求「除密码外全部同步」。
func TestSyncTimetableAndSettings(t *testing.T) {
	withShanghaiLocal(t)
	dbA, dbB := newSyncDB(t), newSyncDB(t)
	userA := seedUser(t, dbA, "王耀辉", "admin")
	userB := seedUser(t, dbB, "王耀辉", "admin")

	table := timetable.Timetable{
		UserID: userA.ID, Name: "妹妹的课表", Location: "三班",
		LessonMinutes: 45, BreakMinutes: 10, PeriodCount: 8,
	}
	if err := dbA.Create(&table).Error; err != nil {
		t.Fatal(err)
	}
	entry := timetable.TimetableEntry{
		UserID: userA.ID, TimetableID: table.ID, Title: "数学", Kind: timetable.KindCourse,
		Weekday: 1, StartTime: "08:00", EndTime: "08:45", Location: "三班", Teacher: "李老师",
	}
	if err := dbA.Create(&entry).Error; err != nil {
		t.Fatal(err)
	}
	// 个人偏好 + 站点设置
	if err := dbA.Create(&database.SystemConfig{UserID: userA.ID, Key: "theme_mode", Value: "dark"}).Error; err != nil {
		t.Fatal(err)
	}
	if err := dbA.Model(&database.SystemConfig{}).Where("user_id = 0 AND key = ?", "site_title").
		Updates(map[string]interface{}{"value": "家里的序记"}).Error; err != nil {
		t.Fatal(err)
	}
	// 密钥类键不能被带出去
	if err := dbA.Create(&database.SystemConfig{UserID: userA.ID, Key: "assistant_api_key", Value: "sk-secret"}).Error; err != nil {
		t.Fatal(err)
	}

	snap, err := buildSyncSnapshot(dbA)
	if err != nil {
		t.Fatal(err)
	}
	if len(snap.Timetables) != 1 || len(snap.TimetableEntries) != 1 {
		t.Fatalf("报文里没有课程表：%+v", snap.Timetables)
	}
	for _, cfg := range snap.UserConfigs {
		if cfg.Key == "assistant_api_key" {
			t.Fatal("API Key 不该出现在同步报文里")
		}
	}
	for _, cfg := range snap.SystemConfigs {
		if cfg.Key == "jwt_secret" || cfg.Key == "sync_token" {
			t.Fatalf("密钥 %q 不该出现在同步报文里", cfg.Key)
		}
	}

	stats, err := applySyncSnapshot(dbB, snap)
	if err != nil {
		t.Fatal(err)
	}
	if stats.TimetablesCreated != 1 || stats.EntriesCreated != 1 {
		t.Fatalf("课程表计数不对：%+v", stats)
	}

	var gotTable timetable.Timetable
	if err := dbB.Where("sync_uid = ?", table.SyncUID).First(&gotTable).Error; err != nil {
		t.Fatal(err)
	}
	if gotTable.UserID != userB.ID || gotTable.Name != "妹妹的课表" || gotTable.Location != "三班" {
		t.Fatalf("课程表落错了：%+v", gotTable)
	}
	var gotEntry timetable.TimetableEntry
	if err := dbB.Where("sync_uid = ?", entry.SyncUID).First(&gotEntry).Error; err != nil {
		t.Fatal(err)
	}
	if gotEntry.TimetableID != gotTable.ID || gotEntry.Title != "数学" || gotEntry.Weekday != 1 {
		t.Fatalf("条目落错了：%+v", gotEntry)
	}

	var theme database.SystemConfig
	if err := dbB.Where("user_id = ? AND key = ?", userB.ID, "theme_mode").First(&theme).Error; err != nil {
		t.Fatal(err)
	}
	if theme.Value != "dark" {
		t.Fatalf("个人偏好没同步：%q", theme.Value)
	}
	var site database.SystemConfig
	if err := dbB.Where("user_id = 0 AND key = ?", "site_title").First(&site).Error; err != nil {
		t.Fatal(err)
	}
	if site.Value != "家里的序记" {
		t.Fatalf("站点设置没同步：%q", site.Value)
	}

	// 再同步一次幂等。
	if second, err := applySyncSnapshot(dbB, snap); err != nil {
		t.Fatal(err)
	} else if second.total() != 0 {
		t.Fatalf("重复合并产生了改动：%+v", second)
	}

	// 删除必须带墓碑传过去：表与条目都软删，对端不能「复活」。
	time.Sleep(10 * time.Millisecond)
	if err := dbA.Where("timetable_id = ?", table.ID).Delete(&timetable.TimetableEntry{}).Error; err != nil {
		t.Fatal(err)
	}
	if err := dbA.Delete(&timetable.Timetable{}, table.ID).Error; err != nil {
		t.Fatal(err)
	}
	deleted, err := buildSyncSnapshot(dbA)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := applySyncSnapshot(dbB, deleted); err != nil {
		t.Fatal(err)
	}
	if err := dbB.Where("sync_uid = ?", entry.SyncUID).First(&timetable.TimetableEntry{}).Error; err == nil {
		t.Fatal("删除的课程条目在对端还查得到")
	}
	if err := dbB.Where("sync_uid = ?", table.SyncUID).First(&timetable.Timetable{}).Error; err == nil {
		t.Fatal("删除的课程表在对端还查得到")
	}
	var raw timetable.Timetable
	if err := dbB.Unscoped().Where("sync_uid = ?", table.SyncUID).First(&raw).Error; err != nil {
		t.Fatal(err)
	}
	if !raw.DeletedAt.Valid {
		t.Fatal("墓碑没传过来：对端下次同步会把它复活")
	}
}

// 安卓客户端下线后，历史 android_* 设置必须既不随同步发出去，也不从对端写进来。
func TestSyncSkipsRetiredAndroidConfigs(t *testing.T) {
	dbA, dbB := newSyncDB(t), newSyncDB(t)
	userA := seedUser(t, dbA, "王耀辉", "admin")
	seedUser(t, dbB, "王耀辉", "admin")

	if err := dbA.Create(&database.SystemConfig{UserID: 0, Key: "android_version", Value: "0.1.0"}).Error; err != nil {
		t.Fatal(err)
	}
	if err := dbA.Create(&database.SystemConfig{UserID: userA.ID, Key: "android_notes", Value: "旧说明"}).Error; err != nil {
		t.Fatal(err)
	}

	snap, err := buildSyncSnapshot(dbA)
	if err != nil {
		t.Fatal(err)
	}
	for _, cfg := range snap.SystemConfigs {
		if strings.HasPrefix(cfg.Key, "android") {
			t.Fatalf("android 配置 %q 不该出现在系统设置报文里", cfg.Key)
		}
	}
	for _, cfg := range snap.UserConfigs {
		if strings.HasPrefix(cfg.Key, "android") {
			t.Fatalf("android 配置 %q 不该出现在个人设置报文里", cfg.Key)
		}
	}

	// 模拟对端仍带旧键：应用时也必须跳过。
	snap.SystemConfigs = append(snap.SystemConfigs, syncSystemConfig{Key: "android_wan_url", Value: "https://old/apk"})
	snap.UserConfigs = append(snap.UserConfigs, syncUserConfig{Owner: "王耀辉", Key: "android_lan_url", Value: "http://old"})
	if _, err := applySyncSnapshot(dbB, snap); err != nil {
		t.Fatal(err)
	}
	var count int64
	if err := dbB.Model(&database.SystemConfig{}).Where("key LIKE ?", "android%").Count(&count).Error; err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatalf("对端的 android 配置不该被同步进来，实际 %d 行", count)
	}
}

// 养车录也走全量同步：记录、修改、删除（墓碑）都要在对端收敛。
func TestSyncCarRecords(t *testing.T) {
	withShanghaiLocal(t)
	dbA, dbB := newSyncDB(t), newSyncDB(t)
	userA := seedUser(t, dbA, "王耀辉", "admin")
	userB := seedUser(t, dbB, "王耀辉", "admin")

	record := carlog.CarRecord{
		UserID: userA.ID, Vehicle: "我的车", Category: carlog.CategoryMaintenance,
		Title: "更换机油", Date: "2026-12-01", Mileage: 12345, CostCents: 46600,
		Parts: "机油 4L、机滤", Shop: "4S 店", Note: "胎压正常",
	}
	if err := dbA.Create(&record).Error; err != nil {
		t.Fatal(err)
	}
	if record.SyncUID == "" {
		t.Fatal("养车记录创建后应有 SyncUID")
	}

	snap, err := buildSyncSnapshot(dbA)
	if err != nil {
		t.Fatal(err)
	}
	if len(snap.CarRecords) != 1 {
		t.Fatalf("同步报文里应有 1 条养车记录，实际 %d", len(snap.CarRecords))
	}
	stats, err := applySyncSnapshot(dbB, snap)
	if err != nil {
		t.Fatal(err)
	}
	if stats.CarRecordsCreated != 1 {
		t.Fatalf("养车记录创建计数不对：%+v", stats)
	}
	var got carlog.CarRecord
	if err := dbB.Where("sync_uid = ?", record.SyncUID).First(&got).Error; err != nil {
		t.Fatal(err)
	}
	if got.UserID != userB.ID || got.Title != "更换机油" || got.Date != "2026-12-01" ||
		got.Mileage != 12345 || got.CostCents != 46600 || got.Parts != "机油 4L、机滤" {
		t.Fatalf("养车记录落错了：%+v", got)
	}
	if second, err := applySyncSnapshot(dbB, snap); err != nil {
		t.Fatal(err)
	} else if second.total() != 0 {
		t.Fatalf("重复合并产生了改动：%+v", second)
	}

	// 修改：对端应跟着更新。
	time.Sleep(10 * time.Millisecond)
	record.Title = "更换机油与机滤"
	record.Mileage = 12400
	record.CostCents = 52000
	if err := dbA.Save(&record).Error; err != nil {
		t.Fatal(err)
	}
	snap, err = buildSyncSnapshot(dbA)
	if err != nil {
		t.Fatal(err)
	}
	stats, err = applySyncSnapshot(dbB, snap)
	if err != nil {
		t.Fatal(err)
	}
	if stats.CarRecordsUpdated != 1 {
		t.Fatalf("养车记录更新计数不对：%+v", stats)
	}
	if err := dbB.Where("sync_uid = ?", record.SyncUID).First(&got).Error; err != nil {
		t.Fatal(err)
	}
	if got.Title != "更换机油与机滤" || got.CostCents != 52000 {
		t.Fatalf("对端没有更新：%+v", got)
	}

	// 删除：墓碑必须传过去，否则下次同步又回来。
	time.Sleep(10 * time.Millisecond)
	if err := dbA.Delete(&carlog.CarRecord{}, record.ID).Error; err != nil {
		t.Fatal(err)
	}
	snap, err = buildSyncSnapshot(dbA)
	if err != nil {
		t.Fatal(err)
	}
	stats, err = applySyncSnapshot(dbB, snap)
	if err != nil {
		t.Fatal(err)
	}
	if stats.CarRecordsDeleted != 1 {
		t.Fatalf("养车记录删除计数不对：%+v", stats)
	}
	if err := dbB.Where("sync_uid = ?", record.SyncUID).First(&carlog.CarRecord{}).Error; err == nil {
		t.Fatal("删除的养车记录在对端还查得到")
	}
	var raw carlog.CarRecord
	if err := dbB.Unscoped().Where("sync_uid = ?", record.SyncUID).First(&raw).Error; err != nil {
		t.Fatal(err)
	}
	if !raw.DeletedAt.Valid {
		t.Fatal("墓碑没传过来：对端下次同步会把它复活")
	}
}

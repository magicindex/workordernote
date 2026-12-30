package reminder

import (
	"strings"
)

// 清单图标白名单：必须与 web/src/utils/list-icons.ts 里的 LIST_ICONS 一一对应。
//
// 为什么后端也要有一份：`List.Icon` 是用户可控的字符串，API 直接存任意文本的话，
// 前端拿不到对应图形（会静默退回默认图标），用户会以为「选了没生效」。两边一起改，
// 与「日出日落城市」同一套规矩。
var listIconDefs = []struct {
	Key   string
	Label string
}{
	{Key: "list", Label: "清单"},
	{Key: "card", Label: "银行卡"},
	{Key: "notebook", Label: "记事本"},
	{Key: "ceremony", Label: "仪式感"},
	{Key: "cake", Label: "生日"},
	{Key: "check", Label: "待办"},
	{Key: "star", Label: "重要"},
	{Key: "flag", Label: "标记"},
	{Key: "work", Label: "工作"},
	{Key: "workplan", Label: "工作提醒"},
	{Key: "meet", Label: "会议"},
	{Key: "study", Label: "学习"},
	{Key: "book", Label: "阅读"},
	{Key: "idea", Label: "灵感"},
	{Key: "home", Label: "家庭"},
	{Key: "money", Label: "财务"},
	{Key: "cart", Label: "购物"},
	{Key: "health", Label: "健康"},
	{Key: "sport", Label: "运动"},
	{Key: "travel", Label: "出行"},
	{Key: "car", Label: "车辆"},
	{Key: "phone", Label: "电话"},
	{Key: "mail", Label: "邮件"},
	{Key: "repair", Label: "维修"},
	{Key: "camera", Label: "影像"},
	{Key: "music", Label: "音乐"},
	{Key: "gift", Label: "礼物"},
	{Key: "pet", Label: "宠物"},
	{Key: "clock", Label: "定时"},
	{Key: "calendar", Label: "日程"},
	{Key: "timetable", Label: "课程表"},
	{Key: "fire", Label: "紧急"},
	{Key: "lantern", Label: "灯笼"},
	{Key: "firework", Label: "烟花"},
	{Key: "moon", Label: "月亮"},
	{Key: "zongzi", Label: "粽子"},
	{Key: "heart", Label: "爱心"},
	{Key: "tree", Label: "圣诞树"},
	{Key: "rings", Label: "对戒"},
	{Key: "flower", Label: "花"},
	{Key: "grad", Label: "毕业"},
	{Key: "baby", Label: "宝宝"},
	{Key: "party", Label: "派对"},
	{Key: "bell", Label: "提醒"},
}

// listIconKeys 返回全部图标 key（顺序与前端 LIST_ICONS 一致）。
// 它们也用作 work_reminder_icon 这个用户偏好的可选值，由 sysconfig 做白名单校验。
func listIconKeys() []string {
	out := make([]string, 0, len(listIconDefs))
	for _, def := range listIconDefs {
		out = append(out, def.Key)
	}
	return out
}

func validListIcon(key string) bool {
	for _, def := range listIconDefs {
		if def.Key == key {
			return true
		}
	}
	return false
}

// normalizeListIcon 空值或未知值一律落到默认图标，避免存进一个前端画不出来的 key。
func normalizeListIcon(key string) string {
	key = strings.TrimSpace(key)
	if key == "" || !validListIcon(key) {
		return "list"
	}
	return key
}

package carlog

import (
	"crypto/rand"
	"encoding/hex"
	"time"

	"gorm.io/gorm"
)

// 养车录是个人偏好 carlog_enabled 控制显隐的一个固定页面，不是普通清单。
//
// 一条 CarRecord 就是一次养车花费或事项：保养、维修、改装、审车、保险、
// 修车、装饰或其他。车辆用自由文本（车名/车牌）保存，不单独建车辆表；
// 页面顶部按出现过的车辆筛选，既支持一辆车，也支持家里多辆车。
//
// 这一版刻意保持简单：只记「什么时候、哪辆车、做了什么、花了多少、里程
// 多少、用了什么耗材」。数据按 user_id 隔离；SyncUID/DeletedAt 为双机同步
// 保留稳定的行标识与删除墓碑。
const (
	CategoryMaintenance  = "maintenance"
	CategoryRepair       = "repair"
	CategoryModification = "modification"
	CategoryInspection   = "inspection"
	CategoryInsurance    = "insurance"
	CategoryBodywork     = "bodywork"
	CategoryDecoration   = "decoration"
	CategoryOther        = "other"

	defaultVehicle    = "我的车"
	maxRecordsPerUser = 2000
)

// CategoryOrder 同时也是合法类型列表；前端按同一顺序显示分类按钮。
var CategoryOrder = []string{
	CategoryMaintenance,
	CategoryRepair,
	CategoryModification,
	CategoryInspection,
	CategoryInsurance,
	CategoryBodywork,
	CategoryDecoration,
	CategoryOther,
}

var validCategories = func() map[string]bool {
	out := make(map[string]bool, len(CategoryOrder))
	for _, category := range CategoryOrder {
		out[category] = true
	}
	return out
}()

type CarRecord struct {
	ID       uint   `gorm:"primaryKey" json:"id"`
	UserID   uint   `gorm:"index;not null" json:"-"`
	Vehicle  string `gorm:"size:40;not null;default:''" json:"vehicle"`
	Category string `gorm:"size:20;not null" json:"category"`
	Title    string `gorm:"size:80;not null" json:"title"`
	// Date 是事项发生的日期（YYYY-MM-DD）。用字符串而不是 time.Time：
	// 记账只关心哪一天，不让服务器时区/UTC 把日期挪到前一天。
	Date      string `gorm:"size:10;not null;index" json:"date"`
	Mileage   int    `gorm:"not null;default:0" json:"mileage"` // 当前里程（km），0 = 未填写
	CostCents int64  `gorm:"not null;default:0" json:"cost_cents"`
	Parts     string `gorm:"size:160;not null;default:''" json:"parts"`
	Shop      string `gorm:"size:80;not null;default:''" json:"shop"`
	Note      string `gorm:"size:500;not null;default:''" json:"note"`

	// SyncUID / DeletedAt：与清单、提醒、课程表相同的双机同步约定。
	SyncUID   string         `gorm:"size:40;index" json:"-"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
}

func (r *CarRecord) BeforeCreate(*gorm.DB) error {
	if r.SyncUID != "" {
		return nil
	}
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return err
	}
	r.SyncUID = hex.EncodeToString(buf)
	return nil
}

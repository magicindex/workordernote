package carlog

import (
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"smallgo/server/response"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	maxVehicleRunes = 30
	maxTitleRunes   = 60
	maxPartsRunes   = 120
	maxShopRunes    = 60
	maxNoteRunes    = 500
	maxMileage      = 99999999
	maxCostCents    = int64(999_999_999_999) // 单位是分，约 100 亿元，足够记账，也挡住误填
)

type recordPayload struct {
	Vehicle   string `json:"vehicle"`
	Category  string `json:"category"`
	Title     string `json:"title"`
	Date      string `json:"date"`
	Mileage   int    `json:"mileage"`
	CostCents int64  `json:"cost_cents"`
	Parts     string `json:"parts"`
	Shop      string `json:"shop"`
	Note      string `json:"note"`
}

// normalizeRecordInput 把前端提交的内容清洗成可入库的记录。返回的第二个值
// 是给用户看的中文错误；为空表示通过。
func normalizeRecordInput(in recordPayload) (CarRecord, string) {
	vehicle := strings.TrimSpace(in.Vehicle)
	if vehicle == "" {
		vehicle = defaultVehicle
	}
	category := strings.TrimSpace(in.Category)
	if category == "" {
		category = CategoryOther
	}
	title := strings.TrimSpace(in.Title)
	date := strings.TrimSpace(in.Date)
	parts := strings.TrimSpace(in.Parts)
	shop := strings.TrimSpace(in.Shop)
	note := strings.TrimSpace(in.Note)

	if !validCategories[category] {
		return CarRecord{}, "类型不正确"
	}
	if title == "" {
		return CarRecord{}, "请填写项目或内容"
	}
	if utf8.RuneCountInString(title) > maxTitleRunes {
		return CarRecord{}, "项目或内容最多 60 个字"
	}
	if date == "" {
		return CarRecord{}, "请选择日期"
	}
	parsed, err := time.Parse("2006-01-02", date)
	if err != nil || parsed.Format("2006-01-02") != date {
		return CarRecord{}, "日期格式应为 年-月-日"
	}
	if in.Mileage < 0 {
		return CarRecord{}, "里程不能小于 0"
	}
	if in.Mileage > maxMileage {
		return CarRecord{}, "里程数值过大"
	}
	if in.CostCents < 0 {
		return CarRecord{}, "花费不能小于 0"
	}
	if in.CostCents > maxCostCents {
		return CarRecord{}, "花费数值过大"
	}
	if utf8.RuneCountInString(vehicle) > maxVehicleRunes {
		return CarRecord{}, "车辆名称最多 30 个字"
	}
	if utf8.RuneCountInString(parts) > maxPartsRunes {
		return CarRecord{}, "耗材或配件最多 120 个字"
	}
	if utf8.RuneCountInString(shop) > maxShopRunes {
		return CarRecord{}, "商家或地点最多 60 个字"
	}
	if utf8.RuneCountInString(note) > maxNoteRunes {
		return CarRecord{}, "备注最多 500 个字"
	}

	return CarRecord{
		Vehicle:   vehicle,
		Category:  category,
		Title:     title,
		Date:      date,
		Mileage:   in.Mileage,
		CostCents: in.CostCents,
		Parts:     parts,
		Shop:      shop,
		Note:      note,
	}, ""
}

func handleListRecords(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetUint("userID")
		rows := make([]CarRecord, 0)
		if err := db.Where("user_id = ?", userID).
			Order("date DESC, id DESC").Find(&rows).Error; err != nil {
			response.ErrorInternal(c, "读取养车记录失败")
			return
		}
		response.Success(c, rows)
	}
}

func handleCreateRecord(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetUint("userID")
		var in recordPayload
		if err := c.ShouldBindJSON(&in); err != nil {
			response.ErrorBadRequest(c, "请输入正确的记录内容")
			return
		}
		row, message := normalizeRecordInput(in)
		if message != "" {
			response.ErrorBadRequest(c, message)
			return
		}
		var count int64
		if err := db.Model(&CarRecord{}).Where("user_id = ?", userID).Count(&count).Error; err != nil {
			response.ErrorInternal(c, "读取养车记录失败")
			return
		}
		if count >= maxRecordsPerUser {
			response.ErrorBadRequest(c, "养车记录已达到 2000 条上限")
			return
		}
		row.UserID = userID
		if err := db.Create(&row).Error; err != nil {
			response.ErrorInternal(c, "保存养车记录失败")
			return
		}
		response.Success(c, row)
	}
}

func handleUpdateRecord(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetUint("userID")
		var existing CarRecord
		err := db.Where("id = ? AND user_id = ?", c.Param("id"), userID).First(&existing).Error
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				response.Error(c, http.StatusNotFound, response.CodeNotFound, "记录不存在")
				return
			}
			response.ErrorInternal(c, "读取养车记录失败")
			return
		}
		var in recordPayload
		if err := c.ShouldBindJSON(&in); err != nil {
			response.ErrorBadRequest(c, "请输入正确的记录内容")
			return
		}
		next, message := normalizeRecordInput(in)
		if message != "" {
			response.ErrorBadRequest(c, message)
			return
		}
		existing.Vehicle = next.Vehicle
		existing.Category = next.Category
		existing.Title = next.Title
		existing.Date = next.Date
		existing.Mileage = next.Mileage
		existing.CostCents = next.CostCents
		existing.Parts = next.Parts
		existing.Shop = next.Shop
		existing.Note = next.Note
		if err := db.Save(&existing).Error; err != nil {
			response.ErrorInternal(c, "保存养车记录失败")
			return
		}
		response.Success(c, existing)
	}
}

func handleDeleteRecord(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetUint("userID")
		result := db.Where("id = ? AND user_id = ?", c.Param("id"), userID).Delete(&CarRecord{})
		if result.Error != nil {
			response.ErrorInternal(c, "删除养车记录失败")
			return
		}
		if result.RowsAffected == 0 {
			response.Error(c, http.StatusNotFound, response.CodeNotFound, "记录不存在")
			return
		}
		response.Success(c, nil)
	}
}

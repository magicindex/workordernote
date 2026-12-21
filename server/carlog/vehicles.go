package carlog

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"smallgo/server/response"
	"smallgo/server/sysconfig"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// 车辆列表与固定保养里程都按个人保存在 system_configs 里：
//   - carlog_vehicles：["朗逸1V122", "另一辆车"]（允许暂时没有记录的车辆）
//   - carlog_maintenance_intervals：{"朗逸1V122": 5000}
//
// 车辆记录本身仍用车辆名称关联。重命名时在同一事务里更新名下记录、
// 车辆列表和保养间隔，避免只改了一半导致页面出现两辆车。
const (
	VehicleListConfigKey         = "carlog_vehicles"
	MaintenanceIntervalConfigKey = "carlog_maintenance_intervals"
)

type vehicleNamePayload struct {
	Name string `json:"name"`
}

type vehicleRenamePayload struct {
	From string `json:"from"`
	To   string `json:"to"`
}

func normalizeVehicleName(raw string) (string, string) {
	name := strings.TrimSpace(raw)
	if name == "" {
		return "", "请填写车辆名称"
	}
	if utf8.RuneCountInString(name) > maxVehicleRunes {
		return "", "车辆名称最多 30 个字"
	}
	return name, ""
}

func containsString(list []string, name string) bool {
	for _, item := range list {
		if item == name {
			return true
		}
	}
	return false
}

func loadVehicleList(db *gorm.DB, userID uint) ([]string, error) {
	raw, err := sysconfig.GetConfig(db, VehicleListConfigKey, userID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return []string{}, nil
	}
	if err != nil {
		return nil, err
	}
	var list []string
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &list); err != nil {
			return []string{}, nil
		}
	}
	seen := make(map[string]bool, len(list))
	out := make([]string, 0, len(list))
	for _, item := range list {
		name := strings.TrimSpace(item)
		if name == "" || seen[name] {
			continue
		}
		seen[name] = true
		out = append(out, name)
	}
	return out, nil
}

func saveVehicleList(db *gorm.DB, userID uint, list []string) error {
	raw, err := json.Marshal(list)
	if err != nil {
		return err
	}
	return sysconfig.UpdateConfig(db, VehicleListConfigKey, string(raw), userID)
}

// loadIntervalMap 用 RawMessage 保留每个间隔数字的原始写法；我们只需要
// 在重命名 / 删除时搬动或移除 key，不应该顺手改动用户已有的值。
func loadIntervalMap(db *gorm.DB, userID uint) (map[string]json.RawMessage, bool, error) {
	raw, err := sysconfig.GetConfig(db, MaintenanceIntervalConfigKey, userID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return map[string]json.RawMessage{}, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	out := map[string]json.RawMessage{}
	if raw == "" {
		return out, true, nil
	}
	if err := json.Unmarshal([]byte(raw), &out); err != nil {
		return map[string]json.RawMessage{}, true, nil
	}
	return out, true, nil
}

func saveIntervalMap(db *gorm.DB, userID uint, intervals map[string]json.RawMessage) error {
	raw, err := json.Marshal(intervals)
	if err != nil {
		return err
	}
	return sysconfig.UpdateConfig(db, MaintenanceIntervalConfigKey, string(raw), userID)
}

func userCarRecordCount(db *gorm.DB, userID uint, vehicle string) (int64, error) {
	var count int64
	err := db.Model(&CarRecord{}).
		Where("user_id = ? AND vehicle = ?", userID, vehicle).
		Count(&count).Error
	return count, err
}

func handleAddVehicle(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetUint("userID")
		var in vehicleNamePayload
		if err := c.ShouldBindJSON(&in); err != nil {
			response.ErrorBadRequest(c, "请输入正确的车辆名称")
			return
		}
		name, message := normalizeVehicleName(in.Name)
		if message != "" {
			response.ErrorBadRequest(c, message)
			return
		}
		list, err := loadVehicleList(db, userID)
		if err != nil {
			response.ErrorInternal(c, "读取车辆列表失败")
			return
		}
		if containsString(list, name) {
			response.ErrorBadRequest(c, "已存在同名车辆")
			return
		}
		count, err := userCarRecordCount(db, userID, name)
		if err != nil {
			response.ErrorInternal(c, "读取养车记录失败")
			return
		}
		if count > 0 {
			response.ErrorBadRequest(c, "已存在同名车辆")
			return
		}
		list = append(list, name)
		if err := saveVehicleList(db, userID, list); err != nil {
			response.ErrorInternal(c, "保存车辆列表失败")
			return
		}
		response.Success(c, gin.H{"vehicles": list})
	}
}

func handleRenameVehicle(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetUint("userID")
		var in vehicleRenamePayload
		if err := c.ShouldBindJSON(&in); err != nil {
			response.ErrorBadRequest(c, "请输入正确的车辆名称")
			return
		}
		from, message := normalizeVehicleName(in.From)
		if message != "" {
			response.ErrorBadRequest(c, message)
			return
		}
		to, message := normalizeVehicleName(in.To)
		if message != "" {
			response.ErrorBadRequest(c, message)
			return
		}
		if from == to {
			response.Success(c, gin.H{"updated": 0})
			return
		}

		list, err := loadVehicleList(db, userID)
		if err != nil {
			response.ErrorInternal(c, "读取车辆列表失败")
			return
		}
		fromCount, err := userCarRecordCount(db, userID, from)
		if err != nil {
			response.ErrorInternal(c, "读取养车记录失败")
			return
		}
		if !containsString(list, from) && fromCount == 0 {
			response.Error(c, http.StatusNotFound, response.CodeNotFound, "车辆不存在")
			return
		}
		if containsString(list, to) {
			response.ErrorBadRequest(c, "已存在同名车辆")
			return
		}
		toCount, err := userCarRecordCount(db, userID, to)
		if err != nil {
			response.ErrorInternal(c, "读取养车记录失败")
			return
		}
		if toCount > 0 {
			response.ErrorBadRequest(c, "已存在同名车辆")
			return
		}

		intervals, intervalsExists, err := loadIntervalMap(db, userID)
		if err != nil {
			response.ErrorInternal(c, "读取保养里程配置失败")
			return
		}
		nextList := make([]string, 0, len(list)+1)
		for _, item := range list {
			if item == from {
				continue
			}
			nextList = append(nextList, item)
		}
		if !containsString(nextList, to) {
			nextList = append(nextList, to)
		}

		for key, value := range intervals {
			if key == from {
				delete(intervals, key)
				intervals[to] = value
				break
			}
		}

		var updated int64
		err = db.Transaction(func(tx *gorm.DB) error {
			result := tx.Model(&CarRecord{}).
				Where("user_id = ? AND vehicle = ?", userID, from).
				Update("vehicle", to)
			if result.Error != nil {
				return result.Error
			}
			updated = result.RowsAffected
			if err := saveVehicleList(tx, userID, nextList); err != nil {
				return err
			}
			if intervalsExists {
				if err := saveIntervalMap(tx, userID, intervals); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			response.ErrorInternal(c, "重命名车辆失败")
			return
		}
		response.Success(c, gin.H{"updated": updated, "vehicles": nextList})
	}
}

func handleDeleteVehicle(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetUint("userID")
		var in vehicleNamePayload
		if err := c.ShouldBindJSON(&in); err != nil {
			response.ErrorBadRequest(c, "请输入正确的车辆名称")
			return
		}
		name, message := normalizeVehicleName(in.Name)
		if message != "" {
			response.ErrorBadRequest(c, message)
			return
		}
		count, err := userCarRecordCount(db, userID, name)
		if err != nil {
			response.ErrorInternal(c, "读取养车记录失败")
			return
		}
		if count > 0 {
			response.ErrorBadRequest(c, fmt.Sprintf("该车还有 %d 条记录，请先删除记录", count))
			return
		}
		list, err := loadVehicleList(db, userID)
		if err != nil {
			response.ErrorInternal(c, "读取车辆列表失败")
			return
		}
		if !containsString(list, name) {
			response.Error(c, http.StatusNotFound, response.CodeNotFound, "车辆不存在")
			return
		}
		nextList := make([]string, 0, len(list)-1)
		for _, item := range list {
			if item != name {
				nextList = append(nextList, item)
			}
		}

		intervals, intervalsExists, err := loadIntervalMap(db, userID)
		if err != nil {
			response.ErrorInternal(c, "读取保养里程配置失败")
			return
		}
		removedInterval := false
		for key := range intervals {
			if key == name {
				delete(intervals, key)
				removedInterval = true
				break
			}
		}
		err = db.Transaction(func(tx *gorm.DB) error {
			if err := saveVehicleList(tx, userID, nextList); err != nil {
				return err
			}
			if intervalsExists && removedInterval {
				if err := saveIntervalMap(tx, userID, intervals); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			response.ErrorInternal(c, "删除车辆失败")
			return
		}
		response.Success(c, gin.H{"vehicles": nextList})
	}
}

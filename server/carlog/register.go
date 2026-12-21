package carlog

import (
	"smallgo/server/database"
	"smallgo/server/sysconfig"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func init() {
	database.RegisterModels(&CarRecord{})

	// 与课程表等内置栏目一致：个人偏好、默认开。关掉只隐藏入口，数据不删。
	sysconfig.RegisterConfig(sysconfig.ConfigDef{
		Key: "carlog_enabled", Scope: sysconfig.ScopeUser, Type: sysconfig.TypeBool,
		Default: "true", Public: true,
		Group: "features", Label: "养车录",
		Description: "在侧栏显示固定的「养车录」页面（保养、维修、改装、审车、保险、修车、装饰等记录与花费）；关掉后入口隐藏，数据保留",
	})
}

// RegisterRoutes 注册养车录接口。所有接口都在登录组里，按 user_id 隔离。
func RegisterRoutes(auth *gin.RouterGroup, db *gorm.DB) {
	group := auth.Group("/carlog")
	group.GET("/records", handleListRecords(db))
	group.POST("/records", handleCreateRecord(db))
	group.PATCH("/records/:id", handleUpdateRecord(db))
	group.DELETE("/records/:id", handleDeleteRecord(db))
	group.POST("/vehicles", handleAddVehicle(db))
	group.POST("/vehicles/rename", handleRenameVehicle(db))
	group.POST("/vehicles/delete", handleDeleteVehicle(db))
}

package reminder

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"smallgo/server/database"
	"smallgo/server/sysconfig"

	"github.com/gin-gonic/gin"
)

// TestListListsSeedsCreditCardBucket 新装实例的侧栏必须有「信用卡账单」入口：
// credit_card_enabled 默认开时，GET /lists 要补建固定栏目；关掉偏好时不返回它。
func TestListListsSeedsCreditCardBucket(t *testing.T) {
	db, err := database.InitDB(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("init db: %v", err)
	}
	if err := database.AutoMigrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	user := seedUser(t, db, "fresh", "admin")

	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(http.MethodGet, "/api/reminder/lists", nil)
	ctx.Set("userID", user.ID)
	handleListLists(db)(ctx)
	if recorder.Code != http.StatusOK {
		t.Fatalf("期望 200，实际 %d（%s）", recorder.Code, recorder.Body.String())
	}
	var parsed struct {
		Code int    `json:"code"`
		Data []List `json:"data"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("响应不是合法 JSON：%v", err)
	}
	found := false
	for _, l := range parsed.Data {
		if l.Template == listTemplateCard && l.Name == cardBucketListName {
			found = true
		}
	}
	if !found {
		t.Fatalf("新装用户应该自动补建「%s」栏目，实际列表：%+v", cardBucketListName, parsed.Data)
	}

	// 关掉偏好：栏目不再返回（行保留）。
	if err := sysconfig.UpdateConfig(db, "credit_card_enabled", "false", user.ID); err != nil {
		t.Fatalf("写入 credit_card_enabled=false 失败：%v", err)
	}
	resetCardFeatureCache()
	recorder2 := httptest.NewRecorder()
	ctx2, _ := gin.CreateTestContext(recorder2)
	ctx2.Request = httptest.NewRequest(http.MethodGet, "/api/reminder/lists", nil)
	ctx2.Set("userID", user.ID)
	handleListLists(db)(ctx2)
	var parsed2 struct {
		Code int    `json:"code"`
		Data []List `json:"data"`
	}
	if err := json.Unmarshal(recorder2.Body.Bytes(), &parsed2); err != nil {
		t.Fatalf("第二次响应不是合法 JSON：%v", err)
	}
	for _, l := range parsed2.Data {
		if l.Template == listTemplateCard {
			t.Fatalf("credit_card_enabled=false 时不应返回信用卡栏目：%+v", parsed2.Data)
		}
	}
}

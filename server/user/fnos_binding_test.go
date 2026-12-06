package user

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"smallgo/server/database"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func newUserTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := database.InitDB(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("init db: %v", err)
	}
	if err := database.AutoMigrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	return db
}

// TestFnOSBindingStatusOnlyReturnsOwnBinding 个人设置页的卡片只能看到自己的绑定：
// 已绑定用户回用户名，未绑定用户回 linked=false 且不能带出别人的飞牛账号。
func TestFnOSBindingStatusOnlyReturnsOwnBinding(t *testing.T) {
	db := newUserTestDB(t)
	nasUID := uint(1000)
	bound := database.User{Username: "bound", Password: "x", Role: "admin", Status: 1, AuthVersion: 1, FnOSUserID: &nasUID, FnOSUsername: "alice"}
	unbound := database.User{Username: "unbound", Password: "x", Role: "user", Status: 1, AuthVersion: 1}
	if err := db.Create(&bound).Error; err != nil {
		t.Fatalf("create bound: %v", err)
	}
	if err := db.Create(&unbound).Error; err != nil {
		t.Fatalf("create unbound: %v", err)
	}

	cases := []struct {
		name         string
		userID       uint
		wantLinked   bool
		wantUsername string
	}{
		{name: "已绑定", userID: bound.ID, wantLinked: true, wantUsername: "alice"},
		{name: "未绑定", userID: unbound.ID, wantLinked: false, wantUsername: ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			gin.SetMode(gin.TestMode)
			recorder := httptest.NewRecorder()
			ctx, _ := gin.CreateTestContext(recorder)
			ctx.Request = httptest.NewRequest(http.MethodGet, "/api/auth/fnos/binding", nil)
			ctx.Set("userID", tc.userID)
			handleFnOSBinding(db)(ctx)

			if recorder.Code != http.StatusOK {
				t.Fatalf("期望 200，实际 %d（%s）", recorder.Code, recorder.Body.String())
			}
			var parsed struct {
				Code int `json:"code"`
				Data struct {
					Linked       bool   `json:"linked"`
					FnOSUsername string `json:"fnos_username"`
				} `json:"data"`
			}
			if err := json.Unmarshal(recorder.Body.Bytes(), &parsed); err != nil {
				t.Fatalf("响应不是合法 JSON：%v（%s）", err, recorder.Body.String())
			}
			if parsed.Code != 0 {
				t.Fatalf("期望 code=0，实际 %d", parsed.Code)
			}
			if parsed.Data.Linked != tc.wantLinked || parsed.Data.FnOSUsername != tc.wantUsername {
				t.Fatalf("绑定状态不对：linked=%t username=%q，期望 linked=%t username=%q",
					parsed.Data.Linked, parsed.Data.FnOSUsername, tc.wantLinked, tc.wantUsername)
			}
		})
	}
}

package carlog

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"smallgo/server/database"
	"smallgo/server/sysconfig"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func newTestDB(t *testing.T) *gorm.DB {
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

type params map[string]string

func call(t *testing.T, handler gin.HandlerFunc, method, body string, userID uint, p params) (int, map[string]interface{}) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(method, "/api/carlog/test", strings.NewReader(body))
	ctx.Request.Header.Set("Content-Type", "application/json")
	ctx.Set("userID", userID)
	for k, v := range p {
		ctx.Params = append(ctx.Params, gin.Param{Key: k, Value: v})
	}
	handler(ctx)
	var parsed map[string]interface{}
	if err := json.Unmarshal(recorder.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("响应不是合法 JSON: %v（%s）", err, recorder.Body.String())
	}
	return recorder.Code, parsed
}

func dataID(t *testing.T, parsed map[string]interface{}) string {
	t.Helper()
	data, _ := parsed["data"].(map[string]interface{})
	if data == nil {
		t.Fatalf("响应缺少 data：%v", parsed)
	}
	n, ok := data["id"].(float64)
	if !ok {
		t.Fatalf("响应缺少 id：%v", parsed)
	}
	return fmt.Sprintf("%.0f", n)
}

func TestCarLogFeatureConfig(t *testing.T) {
	def, ok := sysconfig.GetConfigDef("carlog_enabled")
	if !ok {
		t.Fatal("养车录功能开关 carlog_enabled 没有注册")
	}
	if def.Scope != sysconfig.ScopeUser || def.Type != sysconfig.TypeBool ||
		def.Default != "true" || !def.Public || def.Group != "features" || def.Label != "养车录" {
		t.Fatalf("carlog_enabled 定义不符合预期：%+v", def)
	}
}

func TestCarRecordCRUDAndUserIsolation(t *testing.T) {
	db := newTestDB(t)

	status, created := call(t, handleCreateRecord(db), http.MethodPost, `{
		"vehicle": "  ", "category": "maintenance", "title": " 更换机油 ",
		"date": "2026-12-01", "mileage": 12345, "cost_cents": 46600,
		"parts": " 机油 4L、机滤 ", "shop": " 4S 店 ", "note": " 顺手检查胎压 "
	}`, 7, nil)
	if status != http.StatusOK || created["code"].(float64) != 0 {
		t.Fatalf("创建养车记录应当成功，实际 %d（%v）", status, created)
	}
	id := dataID(t, created)
	data := created["data"].(map[string]interface{})
	if data["vehicle"] != "我的车" {
		t.Errorf("车辆留空应默认「我的车」，实际 %v", data["vehicle"])
	}
	if data["title"] != "更换机油" || data["parts"] != "机油 4L、机滤" || data["shop"] != "4S 店" {
		t.Errorf("字段应去掉首尾空格，实际 %v", data)
	}
	if data["cost_cents"].(float64) != 46600 || data["mileage"].(float64) != 12345 {
		t.Errorf("里程/花费没有原样保存：%v", data)
	}

	// 另一个账号也能记自己的车，但互不可见。
	if status, other := call(t, handleCreateRecord(db), http.MethodPost, `{
		"vehicle": "另一辆", "category": "repair", "title": "补胎", "date": "2026-12-02",
		"mileage": 5000, "cost_cents": 3500
	}`, 8, nil); status != http.StatusOK {
		t.Fatalf("另一个账号创建失败：%d（%v）", status, other)
	}
	_, other := call(t, handleListRecords(db), http.MethodGet, "", 7, nil)
	rows, _ := other["data"].([]interface{})
	if len(rows) != 1 {
		t.Fatalf("用户 7 只应看到自己的 1 条记录，实际 %d 条", len(rows))
	}
	own := rows[0].(map[string]interface{})
	if own["title"] != "更换机油" {
		t.Fatalf("列表内容不对：%v", own)
	}

	// 编辑：项目、类别、里程、花费、耗材都能改。
	status, updated := call(t, handleUpdateRecord(db), http.MethodPatch, `{
		"vehicle": "我的车", "category": "repair", "title": "更换机油和机滤",
		"date": "2026-12-03", "mileage": 12400, "cost_cents": 52000,
		"parts": "全合成机油 4L、机滤、垫片", "shop": "维修店", "note": "下次 18000 km 保养"
	}`, 7, params{"id": id})
	if status != http.StatusOK || updated["code"].(float64) != 0 {
		t.Fatalf("编辑养车记录应当成功：%d（%v）", status, updated)
	}
	if updated["data"].(map[string]interface{})["title"] != "更换机油和机滤" {
		t.Fatalf("编辑结果不对：%v", updated)
	}
	var stored CarRecord
	if err := db.First(&stored, id).Error; err != nil {
		t.Fatalf("读回记录失败：%v", err)
	}
	if stored.SyncUID == "" {
		t.Fatal("新建记录应生成 SyncUID，供双机同步识别")
	}

	// 别人的记录改不到、删不掉。
	if status, _ := call(t, handleUpdateRecord(db), http.MethodPatch, `{
		"category": "repair", "title": "越权", "date": "2026-12-03"
	}`, 8, params{"id": id}); status != http.StatusNotFound {
		t.Fatalf("跨账号编辑应返回 404，实际 %d", status)
	}
	if status, _ := call(t, handleDeleteRecord(db), http.MethodDelete, "", 8, params{"id": id}); status != http.StatusNotFound {
		t.Fatalf("跨账号删除应返回 404，实际 %d", status)
	}

	// 删除后列表里不再有，重复删除也是 404。
	if status, deleted := call(t, handleDeleteRecord(db), http.MethodDelete, "", 7, params{"id": id}); status != http.StatusOK {
		t.Fatalf("删除失败：%d（%v）", status, deleted)
	}
	_, after := call(t, handleListRecords(db), http.MethodGet, "", 7, nil)
	if rows, _ := after["data"].([]interface{}); len(rows) != 0 {
		t.Fatalf("删除后列表应为空，实际 %d 条", len(rows))
	}
	if status, _ := call(t, handleDeleteRecord(db), http.MethodDelete, "", 7, params{"id": id}); status != http.StatusNotFound {
		t.Fatalf("重复删除应返回 404，实际 %d", status)
	}

	// 另一账号的数据没被误伤。
	_, otherRows := call(t, handleListRecords(db), http.MethodGet, "", 8, nil)
	if rows, _ := otherRows["data"].([]interface{}); len(rows) != 1 {
		t.Fatalf("用户 8 的记录应仍在，实际 %d 条", len(rows))
	}
}

func TestCarRecordValidation(t *testing.T) {
	db := newTestDB(t)
	cases := []struct {
		name string
		body string
		want string
	}{
		{"缺少项目", `{"category":"maintenance","date":"2026-12-01"}`, "项目或内容"},
		{"未知类型", `{"category":"unknown","title":"x","date":"2026-12-01"}`, "类型"},
		{"日期格式错", `{"category":"maintenance","title":"x","date":"2026/12/01"}`, "日期"},
		{"日期不存在", `{"category":"maintenance","title":"x","date":"2026-02-30"}`, "日期"},
		{"负里程", `{"category":"maintenance","title":"x","date":"2026-12-01","mileage":-1}`, "里程"},
		{"负花费", `{"category":"maintenance","title":"x","date":"2026-12-01","cost_cents":-1}`, "花费"},
		{"项目过长", `{"category":"maintenance","title":"` + strings.Repeat("车", 61) + `","date":"2026-12-01"}`, "60"},
		{"备注过长", `{"category":"maintenance","title":"x","date":"2026-12-01","note":"` + strings.Repeat("备", 501) + `"}`, "500"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			status, parsed := call(t, handleCreateRecord(db), http.MethodPost, tc.body, 1, nil)
			if status != http.StatusBadRequest {
				t.Fatalf("应返回 400，实际 %d（%v）", status, parsed)
			}
			message, _ := parsed["message"].(string)
			if !strings.Contains(message, tc.want) {
				t.Fatalf("错误信息应包含 %q，实际 %q", tc.want, message)
			}
		})
	}

	// 空分类默认归到「其他」，不会因为没选类型就失败。
	status, parsed := call(t, handleCreateRecord(db), http.MethodPost,
		`{"title":"洗车","date":"2026-12-01","cost_cents":3000}`, 1, nil)
	if status != http.StatusOK {
		t.Fatalf("空分类应默认成功：%d（%v）", status, parsed)
	}
	if got := parsed["data"].(map[string]interface{})["category"]; got != CategoryOther {
		t.Fatalf("空分类应默认 %s，实际 %v", CategoryOther, got)
	}
}

func TestCarRecordListOrder(t *testing.T) {
	db := newTestDB(t)
	bodies := []string{
		`{"category":"maintenance","title":"一月保养","date":"2026-01-01"}`,
		`{"category":"repair","title":"三月维修","date":"2026-03-01"}`,
		`{"category":"insurance","title":"三月保险","date":"2026-03-01"}`,
	}
	for _, body := range bodies {
		if status, parsed := call(t, handleCreateRecord(db), http.MethodPost, body, 1, nil); status != http.StatusOK {
			t.Fatalf("造数据失败：%d（%v）", status, parsed)
		}
	}
	_, parsed := call(t, handleListRecords(db), http.MethodGet, "", 1, nil)
	rows := parsed["data"].([]interface{})
	got := make([]string, 0, len(rows))
	for _, raw := range rows {
		got = append(got, raw.(map[string]interface{})["title"].(string))
	}
	want := []string{"三月保险", "三月维修", "一月保养"}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("列表应按日期倒序、同日期新记录在前，实际 %v，期望 %v", got, want)
	}
}

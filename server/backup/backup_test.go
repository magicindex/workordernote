package backup

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"gorm.io/gorm"

	"smallgo/server/config"
	"smallgo/server/database"
	"smallgo/server/sysconfig"
)

func testDB(t *testing.T) *gorm.DB {
	t.Helper()
	dir := t.TempDir()
	db, err := database.InitDB(filepath.Join(dir, "test.db"))
	if err != nil {
		t.Fatalf("init db: %v", err)
	}
	if err := database.AutoMigrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if err := sysconfig.InitDefaultConfigs(db); err != nil {
		t.Fatalf("init configs: %v", err)
	}
	t.Cleanup(func() { database.CloseDB(db) })
	return db
}

func TestCreateArchiveIncludesDatabaseAndUploads(t *testing.T) {
	db := testDB(t)
	if err := db.Exec("CREATE TABLE demo (id INTEGER PRIMARY KEY, name TEXT)").Error; err != nil {
		t.Fatalf("create table: %v", err)
	}
	if err := db.Exec("INSERT INTO demo (name) VALUES ('备份测试')").Error; err != nil {
		t.Fatalf("insert: %v", err)
	}

	dir := t.TempDir()
	appCfg = config.Config{DataDir: dir, DBPath: filepath.Join(dir, "db", "workordernote.db"), UploadDir: filepath.Join(dir, "uploads")}
	os.MkdirAll(filepath.Join(appCfg.UploadDir, "ceremony"), 0o755)
	os.WriteFile(filepath.Join(appCfg.UploadDir, "ceremony", "a.png"), []byte("PNG-DATA"), 0o644)

	dest := filepath.Join(dir, "backup.tar.gz")
	size, err := createArchive(db, dest, time.Date(2026, 10, 20, 3, 0, 0, 0, time.Local))
	if err != nil {
		t.Fatalf("createArchive: %v", err)
	}
	if size <= 0 {
		t.Fatalf("size = %d", size)
	}

	f, err := os.Open(dest)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	gz, err := gzip.NewReader(f)
	if err != nil {
		t.Fatal(err)
	}
	tr := tar.NewReader(gz)
	got := map[string]string{}
	for {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(tr)
		got[h.Name] = string(body)
	}
	for _, want := range []string{"manifest.json", "db/workordernote.db", "uploads/ceremony/a.png"} {
		if _, ok := got[want]; !ok {
			t.Fatalf("archive missing %q, got %v", want, keys(got))
		}
	}
	if got["uploads/ceremony/a.png"] != "PNG-DATA" {
		t.Fatalf("upload content = %q", got["uploads/ceremony/a.png"])
	}
	if !strings.Contains(got["manifest.json"], `"database": "db/workordernote.db"`) {
		t.Fatalf("manifest = %s", got["manifest.json"])
	}
}

func TestPruneLocalKeepsNewestOnly(t *testing.T) {
	dir := t.TempDir()
	names := []string{
		filePrefix + "20261018-030000.tar.gz",
		filePrefix + "20261019-030000.tar.gz",
		filePrefix + "20261020-030000.tar.gz",
		"unrelated.txt",
	}
	for _, name := range names {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	pruneLocal(dir, 2)
	left, _ := os.ReadDir(dir)
	if len(left) != 3 { // 最新的两份 + unrelated.txt
		t.Fatalf("left %d files", len(left))
	}
	for _, entry := range left {
		if entry.Name() == names[0] {
			t.Fatalf("oldest backup should be removed")
		}
	}
}

func TestWebDAVBrowse(t *testing.T) {
	db := testDB(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "PROPFIND" {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		w.WriteHeader(207)
		io.WriteString(w, `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
<d:response><d:href>/dav/wb/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
<d:response><d:href>/dav/wb/Alpha/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
<d:response><d:href>/dav/wb/Beta/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
<d:response><d:href>/dav/wb/not-a-dir.txt</d:href><d:propstat><d:prop><d:resourcetype/></d:prop></d:propstat></d:response>
</d:multistatus>`)
	}))
	defer srv.Close()
	sysconfig.UpdateConfig(db, "backup_webdav_url", srv.URL+"/dav", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_dir", "wb", 0)
	res, err := BrowseWebDAV(db, nil)
	if err != nil {
		t.Fatalf("browse: %v", err)
	}
	if res.Path != "wb" || len(res.Dirs) != 2 || res.Dirs[0].Name != "Alpha" || res.Dirs[1].Name != "Beta" {
		t.Fatalf("browse result = %+v", res)
	}
	if res.Dirs[1].Path != "wb/Beta" {
		t.Fatalf("child path = %q", res.Dirs[1].Path)
	}
}

func TestWebDAVConnection(t *testing.T) {
	db := testDB(t)
	var method, auth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		method, auth = r.Method, r.Header.Get("Authorization")
		w.WriteHeader(207)
	}))
	defer srv.Close()

	sysconfig.UpdateConfig(db, "backup_webdav_url", srv.URL+"/dav", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_dir", "wb", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_username", "u", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_password", "p", 0)

	latency, err := TestWebDAV(db)
	if err != nil {
		t.Fatalf("test webdav: %v", err)
	}
	if latency < 0 {
		t.Fatalf("latency = %d", latency)
	}
	if method != "PROPFIND" {
		t.Fatalf("method = %q, want PROPFIND", method)
	}
	if !strings.HasPrefix(auth, "Basic ") {
		t.Fatalf("missing basic auth: %q", auth)
	}
}

func TestWebDAVUploadAndPrune(t *testing.T) {
	db := testDB(t)
	var putPath, putAuth, putBody string
	var deleted []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case "MKCOL":
			w.WriteHeader(http.StatusCreated)
		case http.MethodPut:
			body, _ := io.ReadAll(r.Body)
			putPath, putAuth, putBody = r.URL.Path, r.Header.Get("Authorization"), string(body)
			w.WriteHeader(http.StatusCreated)
		case "PROPFIND":
			w.WriteHeader(207)
			var b strings.Builder
			b.WriteString(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">`)
			for _, n := range []string{
				filePrefix + "20261015-030000.tar.gz",
				filePrefix + "20261016-030000.tar.gz",
				filePrefix + "20261017-030000.tar.gz",
			} {
				fmt.Fprintf(&b, `<d:response><d:href>/dav/wb/%s</d:href></d:response>`, n)
			}
			b.WriteString(`</d:multistatus>`)
			io.WriteString(w, b.String())
		case http.MethodDelete:
			deleted = append(deleted, r.URL.Path)
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}))
	defer srv.Close()

	sysconfig.UpdateConfig(db, "backup_webdav_url", srv.URL+"/dav", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_dir", "wb", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_username", "u", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_password", "p", 0)

	dir := t.TempDir()
	file := filepath.Join(dir, "x.tar.gz")
	os.WriteFile(file, []byte("ARCHIVE"), 0o644)
	remote, err := uploadWebDAV(db, file, "workordernote-backup-20261020-030000.tar.gz")
	if err != nil {
		t.Fatalf("upload: %v", err)
	}
	if putPath != "/dav/wb/workordernote-backup-20261020-030000.tar.gz" {
		t.Fatalf("put path = %q", putPath)
	}
	if !strings.HasPrefix(putAuth, "Basic ") {
		t.Fatalf("missing basic auth: %q", putAuth)
	}
	if putBody != "ARCHIVE" || !strings.Contains(remote, putPath) {
		t.Fatalf("body/remote = %q / %q", putBody, remote)
	}

	pruneWebDAV(db, 1)
	if len(deleted) != 2 {
		t.Fatalf("deleted = %v", deleted)
	}
	for _, d := range deleted {
		if strings.HasSuffix(d, "20261017-030000.tar.gz") {
			t.Fatalf("newest should be kept: %v", deleted)
		}
	}
}

func keys(m map[string]string) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}

// 自建 NAS 常见：证书是自签的，或用 IP 访问而证书只有 DNS SAN。
// 默认必须校验失败，并给出「跳过 HTTPS 证书校验」的提示；开启后才放行。
func TestWebDAVSkipVerifyForSelfSigned(t *testing.T) {
	db := testDB(t)
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case "MKCOL", http.MethodPut:
			w.WriteHeader(http.StatusCreated)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}))
	defer srv.Close()

	sysconfig.UpdateConfig(db, "backup_webdav_url", srv.URL+"/dav", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_dir", "wb", 0)

	dir := t.TempDir()
	file := filepath.Join(dir, "x.tar.gz")
	if err := os.WriteFile(file, []byte("ARCHIVE"), 0o644); err != nil {
		t.Fatalf("write archive: %v", err)
	}
	name := "workordernote-backup-20261026-164601.tar.gz"

	_, err := uploadWebDAV(db, file, name)
	if err == nil {
		t.Fatal("自签名证书在没有开启跳过校验时应当失败")
	}
	if !strings.Contains(err.Error(), "跳过 HTTPS 证书校验") {
		t.Fatalf("证书错误应带可操作提示，got %v", err)
	}

	if err := sysconfig.UpdateConfig(db, "backup_webdav_insecure", "true", 0); err != nil {
		t.Fatalf("enable insecure: %v", err)
	}
	if _, err := uploadWebDAV(db, file, name); err != nil {
		t.Fatalf("开启跳过校验后上传失败: %v", err)
	}
}

func TestWebDAVErrorMessages(t *testing.T) {
	db := testDB(t)
	sysconfig.UpdateConfig(db, "backup_webdav_username", "u", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_password", "p", 0)

	cases := []struct {
		status int
		want   string
	}{
		{http.StatusUnauthorized, "用户名或密码错误"},
		{http.StatusForbidden, "无权限访问"},
		{http.StatusNotFound, "远程目录或文件不存在"},
		{http.StatusConflict, "无法创建"},
		{http.StatusRequestEntityTooLarge, "超过 WebDAV 服务器允许的大小"},
		{http.StatusTooManyRequests, "请求过于频繁"},
		{http.StatusInternalServerError, "服务器内部错误"},
		{http.StatusServiceUnavailable, "服务暂时不可用"},
		{http.StatusInsufficientStorage, "空间不足"},
	}
	for _, tc := range cases {
		err := davHTTPStatusError(db, tc.status)
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("HTTP %d 应提示 %q，实际 %v", tc.status, tc.want, err)
		}
	}

	// 401 区分「没填」和「填了但不对」；协议本身不区分用户名错还是密码错。
	for _, tc := range []struct {
		user, pass, want string
	}{
		{"", "", "请填写 WebDAV 用户名和密码"},
		{"", "p", "用户名未填写"},
		{"u", "", "密码未填写"},
		{"u", "p", "用户名或密码错误"},
	} {
		sysconfig.UpdateConfig(db, "backup_webdav_username", tc.user, 0)
		sysconfig.UpdateConfig(db, "backup_webdav_password", tc.pass, 0)
		err := davHTTPStatusError(db, http.StatusUnauthorized)
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("401 user=%q pass=%q 应提示 %q，实际 %v", tc.user, tc.pass, tc.want, err)
		}
	}

	// 真实 HTTP 请求失败时，状态码也应落到同一套中文原因。
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer srv.Close()
	sysconfig.UpdateConfig(db, "backup_webdav_url", srv.URL, 0)
	sysconfig.UpdateConfig(db, "backup_webdav_dir", "", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_username", "u", 0)
	sysconfig.UpdateConfig(db, "backup_webdav_password", "p", 0)
	if _, err := TestWebDAV(db); err == nil || !strings.Contains(err.Error(), "用户名或密码错误") {
		t.Fatalf("TestWebDAV 401 应提示用户名或密码错误，实际 %v", err)
	}
}

func TestWebDAVConnectionErrorMessages(t *testing.T) {
	if msg := explainDAVError(&url.Error{
		Op: "Get", URL: "http://bad.invalid",
		Err: &net.DNSError{Name: "bad.invalid", IsNotFound: true},
	}).Error(); !strings.Contains(msg, "网络不通") || !strings.Contains(msg, "域名解析失败") {
		t.Fatalf("DNS 失败提示不对：%s", msg)
	}
	if msg := explainDAVError(&url.Error{
		Op: "Get", URL: "http://bad.invalid",
		Err: &net.DNSError{Name: "bad.invalid", IsTimeout: true},
	}).Error(); !strings.Contains(msg, "网络不通") || !strings.Contains(msg, "域名解析超时") {
		t.Fatalf("DNS 超时提示不对：%s", msg)
	}
	if msg := explainDAVError(&net.OpError{
		Op: "dial", Net: "tcp",
		Err: os.NewSyscallError("connect", syscall.ECONNREFUSED),
	}).Error(); !strings.Contains(msg, "网络不通") || !strings.Contains(msg, "拒绝连接") {
		t.Fatalf("连接被拒提示不对：%s", msg)
	}
	if msg := explainDAVError(context.DeadlineExceeded).Error(); !strings.Contains(msg, "连接超时") {
		t.Fatalf("超时提示不对：%s", msg)
	}
	if msg := explainDAVError(fmt.Errorf("Get https://nas: server gave HTTP response to HTTPS client")).Error(); !strings.Contains(msg, "协议不对") {
		t.Fatalf("协议不匹配提示不对：%s", msg)
	}

	// 真正连一个已关闭的本地端口，确认网络错误在 HTTP 客户端这一层被识别。
	db := testDB(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	closedURL := srv.URL
	srv.Close()
	sysconfig.UpdateConfig(db, "backup_webdav_url", closedURL, 0)
	sysconfig.UpdateConfig(db, "backup_webdav_dir", "", 0)
	if _, err := TestWebDAV(db); err == nil || !strings.Contains(err.Error(), "网络不通") {
		t.Fatalf("已关闭端口应提示网络不通，实际 %v", err)
	}
}

func TestRestoreReplacesDatabaseAndUploads(t *testing.T) {
	db := testDB(t)
	dir := t.TempDir()
	appCfg = config.Config{
		DataDir:   dir,
		DBPath:    filepath.Join(dir, "db", "workordernote.db"),
		UploadDir: filepath.Join(dir, "uploads"),
	}
	if err := db.Create(&database.User{Username: "admin", Password: "x", Role: "admin", Status: 1}).Error; err != nil {
		t.Fatalf("create user: %v", err)
	}
	if err := db.Exec("CREATE TABLE demo (id INTEGER PRIMARY KEY, name TEXT)").Error; err != nil {
		t.Fatal(err)
	}
	db.Exec("INSERT INTO demo (name) VALUES ('恢复前数据')")
	os.MkdirAll(filepath.Join(appCfg.UploadDir, "ceremony"), 0o755)
	os.WriteFile(filepath.Join(appCfg.UploadDir, "ceremony", "keep.png"), []byte("KEEP"), 0o644)

	if err := os.MkdirAll(localDir(db), 0o755); err != nil {
		t.Fatal(err)
	}
	name := filePrefix + "20261020-030000.tar.gz"
	archive := filepath.Join(localDir(db), name)
	if _, err := createArchive(db, archive, time.Date(2026, 10, 20, 3, 0, 0, 0, time.Local)); err != nil {
		t.Fatalf("createArchive: %v", err)
	}

	// 弄乱当前数据：表没了、图片也换掉，恢复后应回到备份里的状态。
	if err := db.Exec("DROP TABLE demo").Error; err != nil {
		t.Fatal(err)
	}
	os.RemoveAll(appCfg.UploadDir)
	os.MkdirAll(appCfg.UploadDir, 0o755)
	os.WriteFile(filepath.Join(appCfg.UploadDir, "old.txt"), []byte("OLD"), 0o644)

	res, err := RestoreLocal(db, name, time.Date(2026, 10, 21, 4, 0, 0, 0, time.Local))
	if err != nil {
		t.Fatalf("RestoreLocal: %v", err)
	}
	if res.Users != 1 || res.Uploads != 1 {
		t.Fatalf("result users/uploads = %d/%d", res.Users, res.Uploads)
	}
	if !strings.Contains(res.SafetyFile, "before-restore") {
		t.Fatalf("safety = %q", res.SafetyFile)
	}

	var got string
	if err := db.Raw("SELECT name FROM demo WHERE id = 1").Scan(&got).Error; err != nil {
		t.Fatalf("restored demo row: %v", err)
	}
	if got != "恢复前数据" {
		t.Fatalf("demo name = %q", got)
	}
	raw, err := os.ReadFile(filepath.Join(appCfg.UploadDir, "ceremony", "keep.png"))
	if err != nil || string(raw) != "KEEP" {
		t.Fatalf("restored upload = %q, %v", raw, err)
	}
	if _, err := os.Stat(filepath.Join(appCfg.UploadDir, "old.txt")); !os.IsNotExist(err) {
		t.Fatalf("old upload should be gone, err=%v", err)
	}
	if _, err := os.Stat(filepath.Join(localDir(db), res.SafetyFile)); err != nil {
		t.Fatalf("safety backup missing: %v", err)
	}
}

func TestRestoreRejectsPathTraversal(t *testing.T) {
	db := testDB(t)
	dir := t.TempDir()
	appCfg = config.Config{DataDir: dir, DBPath: filepath.Join(dir, "db", "workordernote.db"), UploadDir: filepath.Join(dir, "uploads")}

	archive := filepath.Join(dir, "evil.tar.gz")
	f, err := os.Create(archive)
	if err != nil {
		t.Fatal(err)
	}
	gz := gzip.NewWriter(f)
	tw := tar.NewWriter(gz)
	body := []byte("EVIL")
	tw.WriteHeader(&tar.Header{Name: "../evil.txt", Mode: 0o644, Size: int64(len(body)), Typeflag: tar.TypeReg})
	tw.Write(body)
	tw.Close()
	gz.Close()
	f.Close()

	if _, err := restoreArchive(db, archive, "evil.tar.gz", time.Now()); err == nil {
		t.Fatal("path traversal archive should be rejected")
	}
	if _, err := os.Stat(filepath.Join(dir, "evil.txt")); !os.IsNotExist(err) {
		t.Fatalf("evil file escaped staging: %v", err)
	}
}

func TestRestoreRejectsDatabaseWithoutUsers(t *testing.T) {
	db := testDB(t)
	dir := t.TempDir()
	appCfg = config.Config{DataDir: dir, DBPath: filepath.Join(dir, "db", "workordernote.db"), UploadDir: filepath.Join(dir, "uploads")}
	snapshot := filepath.Join(dir, "snapshot.db")
	if err := vacuumInto(db, snapshot); err != nil {
		t.Fatal(err)
	}
	if err := inspectSnapshot(snapshot); err == nil {
		t.Fatal("empty user table should be rejected")
	}
}

func TestListLocalFiltersAndSorts(t *testing.T) {
	db := testDB(t)
	dir := t.TempDir()
	appCfg = config.Config{DataDir: dir}
	os.MkdirAll(localDir(db), 0o755)
	for _, name := range []string{
		filePrefix + "20261018-030000.tar.gz",
		filePrefix + "20261020-030000.tar.gz",
		"notes.txt",
		"other.tar.gz",
	} {
		os.WriteFile(filepath.Join(localDir(db), name), []byte("x"), 0o644)
	}
	files, err := ListLocal(db)
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 2 || files[0].Name != filePrefix+"20261020-030000.tar.gz" {
		t.Fatalf("files = %+v", files)
	}
}

func TestRestoreSurvivesReopen(t *testing.T) {
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "db", "app.db")
	if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
		t.Fatal(err)
	}
	db, err := database.InitDB(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := database.AutoMigrate(db); err != nil {
		t.Fatal(err)
	}
	appCfg = config.Config{DataDir: dir, DBPath: dbPath, UploadDir: filepath.Join(dir, "uploads")}
	if err := db.Create(&database.User{Username: "admin", Password: "x", Role: "admin", Status: 1}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec("CREATE TABLE demo (id INTEGER PRIMARY KEY, name TEXT)").Error; err != nil {
		t.Fatal(err)
	}
	db.Exec("INSERT INTO demo (name) VALUES ('落盘测试')")
	os.MkdirAll(localDir(db), 0o755)
	name := filePrefix + "20261020-040000.tar.gz"
	if _, err := createArchive(db, filepath.Join(localDir(db), name), time.Now()); err != nil {
		t.Fatal(err)
	}
	db.Exec("DELETE FROM demo")

	if _, err := RestoreLocal(db, name, time.Now()); err != nil {
		t.Fatal(err)
	}
	if err := database.CloseDB(db); err != nil {
		t.Fatal(err)
	}

	reopened, err := database.InitDB(dbPath)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	defer database.CloseDB(reopened)
	var got string
	if err := reopened.Raw("SELECT name FROM demo WHERE id = 1").Scan(&got).Error; err != nil {
		t.Fatalf("query after reopen: %v", err)
	}
	if got != "落盘测试" {
		t.Fatalf("after reopen name = %q", got)
	}
	var integrity string
	if err := reopened.Raw("PRAGMA integrity_check").Scan(&integrity).Error; err != nil || integrity != "ok" {
		t.Fatalf("integrity after reopen = %q, %v", integrity, err)
	}
}

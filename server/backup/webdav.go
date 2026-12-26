package backup

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"regexp"
	"sort"
	"strings"
	"syscall"
	"time"

	"gorm.io/gorm"

	"smallgo/server/sysconfig"
)

var hrefPattern = regexp.MustCompile(`<[^>]*href[^>]*>([^<]+)</[^>]*href>`)

// webdavTarget 拼出最终 URL：地址 + 子目录 + 文件名。
func webdavTarget(db *gorm.DB, name string) (string, error) {
	dir, _ := sysconfig.GetConfig(db, "backup_webdav_dir", 0)
	return webdavTargetAt(db, dir, name)
}

// webdavTargetAt 用指定目录覆盖配置里的子目录，供「逐级浏览」用。
func webdavTargetAt(db *gorm.DB, dir, name string) (string, error) {
	base, _ := sysconfig.GetConfig(db, "backup_webdav_url", 0)
	base = strings.TrimSpace(base)
	if base == "" {
		return "", fmt.Errorf("没有填写 WebDAV 地址")
	}
	u, err := url.Parse(base)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return "", fmt.Errorf("WebDAV 地址不合法（请以 http:// 或 https:// 开头，例如 http://192.168.3.202:5005）")
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return "", fmt.Errorf("WebDAV 地址只支持 http:// 或 https://")
	}
	sub := strings.Trim(strings.TrimSpace(dir), "/")
	u.Path = strings.TrimRight(u.Path, "/")
	if sub != "" {
		u.Path += "/" + sub
	}
	if name != "" {
		u.Path += "/" + name
	}
	return u.String(), nil
}

func davRequest(db *gorm.DB, method, target string, body io.Reader, header map[string]string) (*http.Response, error) {
	req, err := http.NewRequest(method, target, body)
	if err != nil {
		return nil, err
	}
	user, _ := sysconfig.GetConfig(db, "backup_webdav_username", 0)
	pass, _ := sysconfig.GetConfig(db, "backup_webdav_password", 0)
	if user != "" || pass != "" {
		req.SetBasicAuth(user, pass)
	}
	for key, value := range header {
		req.Header.Set(key, value)
	}
	client := davClient(db)
	resp, err := client.Do(req)
	if err != nil {
		return nil, explainDAVError(err)
	}
	return resp, nil
}

// davClient 每次请求新建。自建 NAS 常用自签名证书，或用 IP 访问而证书里只有域名 SAN，
// Go 的默认校验会直接报 x509；只有管理员显式开启「跳过 HTTPS 证书校验」才放行。
func davClient(db *gorm.DB) *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	if insecure, _ := sysconfig.GetConfig(db, "backup_webdav_insecure", 0); insecure == "true" {
		transport.TLSClientConfig = &tls.Config{InsecureSkipVerify: true}
	}
	return &http.Client{Timeout: 90 * time.Second, Transport: transport}
}

// explainDAVError 把连接错误翻成用户能照着排查的中文原因；原始错误仍包在 %w 里，
// 页面上的「上次备份结果」与日志都能看到完整底层原因。
func explainDAVError(err error) error {
	var (
		certErr *tls.CertificateVerificationError
		hostErr x509.HostnameError
		caErr   x509.UnknownAuthorityError
	)
	if errors.As(err, &certErr) || errors.As(err, &hostErr) || errors.As(err, &caErr) {
		return fmt.Errorf("%w（HTTPS 证书不受信任或与访问地址不匹配：可改用证书里的主机名，或在「数据备份」里开启「跳过 HTTPS 证书校验」）", err)
	}

	// 协议填反：https:// 连到了只会 HTTP 的端口。Go 的报错比较技术化，
	// 这里补一句能直接检查的提示。
	message := err.Error()
	if strings.Contains(message, "server gave HTTP response to HTTPS client") ||
		strings.Contains(message, "first record does not look like a TLS handshake") {
		return fmt.Errorf("WebDAV 地址协议不对：地址填了 https://，但服务器看起来是 HTTP；请把地址改成 http:// 再试（%w）", err)
	}

	var dnsErr *net.DNSError
	if errors.As(err, &dnsErr) {
		if dnsErr.IsTimeout {
			return fmt.Errorf("网络不通：域名解析超时（%s）；请检查服务器地址和网络（%w）", dnsErr.Name, err)
		}
		return fmt.Errorf("网络不通：域名解析失败（%s）；请检查服务器地址是否写错、网络是否通（%w）", dnsErr.Name, err)
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return fmt.Errorf("连接超时：网络不通或服务器 90 秒内没有响应（%w）", err)
	}
	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return fmt.Errorf("连接超时：网络不通或服务器没有响应（%w）", err)
	}
	switch {
	case errors.Is(err, syscall.ECONNREFUSED):
		return fmt.Errorf("网络不通：服务器拒绝连接（请检查地址端口、WebDAV 服务是否启动；%w）", err)
	case errors.Is(err, syscall.EHOSTUNREACH), errors.Is(err, syscall.ENETUNREACH):
		return fmt.Errorf("网络不通：找不到目标服务器（请检查网络或防火墙；%w）", err)
	case errors.Is(err, syscall.ECONNRESET):
		return fmt.Errorf("连接被服务器重置（网络不稳定，或服务中断了连接；%w）", err)
	case errors.Is(err, io.EOF), errors.Is(err, io.ErrUnexpectedEOF):
		return fmt.Errorf("连接被服务器提前断开（请检查协议、端口和 WebDAV 服务；%w）", err)
	}
	return fmt.Errorf("网络不通或 WebDAV 服务无法连接（%w）", err)
}

// davHTTPStatusError 把 WebDAV 的 HTTP 状态翻成可操作的中文提示。
// 401 无法分辨用户名错还是密码错（标准协议只返回「未认证」），所以按
// 用户名/密码是否填写分别提示；两项都填了就是「用户名或密码错误」。
func davHTTPStatusError(db *gorm.DB, status int) error {
	switch status {
	case http.StatusUnauthorized:
		user, _ := sysconfig.GetConfig(db, "backup_webdav_username", 0)
		pass, _ := sysconfig.GetConfig(db, "backup_webdav_password", 0)
		user = strings.TrimSpace(user)
		switch {
		case user == "" && pass == "":
			return errors.New("需要登录认证（HTTP 401）：请填写 WebDAV 用户名和密码；坚果云、邮箱类 WebDAV 通常要填应用密码")
		case user == "":
			return errors.New("用户名未填写（HTTP 401 认证失败）")
		case pass == "":
			return errors.New("密码未填写（HTTP 401 认证失败；坚果云、邮箱类 WebDAV 通常要填应用密码）")
		default:
			return errors.New("用户名或密码错误（HTTP 401 认证失败）；坚果云、邮箱类 WebDAV 通常要填应用密码")
		}
	case http.StatusForbidden:
		return errors.New("无权限访问（HTTP 403）：账号没有该目录的读写权限，或服务器拒绝了该账号的访问")
	case http.StatusNotFound:
		return errors.New("远程目录或文件不存在（HTTP 404）：请检查服务器地址、路径和子目录")
	case http.StatusBadRequest:
		return errors.New("请求被 WebDAV 服务器拒绝（HTTP 400）：请检查地址和请求格式")
	case http.StatusMethodNotAllowed:
		return errors.New("WebDAV 服务器不支持这个操作（HTTP 405）")
	case http.StatusConflict:
		return errors.New("远程目录不存在或无法创建（HTTP 409）：请检查路径的上级目录是否存在、账号是否有权限")
	case http.StatusRequestEntityTooLarge:
		return errors.New("备份文件超过 WebDAV 服务器允许的大小（HTTP 413）")
	case http.StatusLocked:
		return errors.New("远程资源被锁定（HTTP 423）")
	case http.StatusTooManyRequests:
		return errors.New("请求过于频繁（HTTP 429），请稍后再试")
	case http.StatusInternalServerError:
		return errors.New("WebDAV 服务器内部错误（HTTP 500）")
	case http.StatusBadGateway:
		return errors.New("WebDAV 网关错误（HTTP 502）")
	case http.StatusServiceUnavailable:
		return errors.New("WebDAV 服务暂时不可用（HTTP 503）")
	case http.StatusGatewayTimeout:
		return errors.New("WebDAV 服务响应超时（HTTP 504）")
	default:
		if status == 507 {
			return errors.New("WebDAV 服务器空间不足（HTTP 507）")
		}
		return fmt.Errorf("WebDAV 返回 HTTP %d", status)
	}
}

// DAVDir 是远程目录选择器里的一项。
type DAVDir struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

// DAVBrowseResult 是当前路径与下一层目录。
type DAVBrowseResult struct {
	Path   string   `json:"path"`
	Parent string   `json:"parent"`
	Dirs   []DAVDir `json:"dirs"`
}

type davBrowseResponse struct {
	Href     string `xml:"href"`
	Propstat []struct {
		Prop struct {
			ResourceType struct {
				Collection *struct{} `xml:"collection"`
			} `xml:"resourcetype"`
		} `xml:"prop"`
	} `xml:"propstat"`
}

// BrowseWebDAV 用 PROPFIND Depth:1 列出当前目录下的子目录，供「查看远程目录」选择路径。
func BrowseWebDAV(db *gorm.DB, overridePath *string) (DAVBrowseResult, error) {
	dir, _ := sysconfig.GetConfig(db, "backup_webdav_dir", 0)
	if overridePath != nil {
		dir = *overridePath
	}
	current := strings.Trim(strings.TrimSpace(dir), "/")
	target, err := webdavTargetAt(db, current, "")
	if err != nil {
		return DAVBrowseResult{}, err
	}
	parent := ""
	if current != "" {
		parent = strings.Trim(strings.TrimSpace(path.Dir(current)), "/")
		if parent == "." {
			parent = ""
		}
	}
	body := `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>`
	resp, err := davRequest(db, "PROPFIND", target, strings.NewReader(body), map[string]string{
		"Depth": "1", "Content-Type": "application/xml; charset=utf-8",
	})
	if err != nil {
		return DAVBrowseResult{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == 401 || resp.StatusCode == 403 || resp.StatusCode == 404 {
		return DAVBrowseResult{}, davHTTPStatusError(db, resp.StatusCode)
	}
	if resp.StatusCode != 207 && resp.StatusCode != 200 {
		return DAVBrowseResult{}, davHTTPStatusError(db, resp.StatusCode)
	}
	var ms struct {
		Responses []davBrowseResponse `xml:"response"`
	}
	if err := xml.NewDecoder(resp.Body).Decode(&ms); err != nil {
		return DAVBrowseResult{}, fmt.Errorf("解析远程目录失败：%w", err)
	}
	base, _ := url.Parse(target)
	basePath := strings.TrimRight(base.Path, "/")
	seen := map[string]bool{}
	dirs := make([]DAVDir, 0)
	for _, item := range ms.Responses {
		href := strings.TrimSpace(item.Href)
		u, err := url.Parse(href)
		if err != nil {
			continue
		}
		p := strings.TrimRight(u.Path, "/")
		if basePath != "" {
			if !strings.HasPrefix(p, basePath) {
				continue
			}
			p = strings.TrimPrefix(p, basePath)
		}
		rel := strings.Trim(p, "/")
		if rel == "" || strings.Contains(rel, "/") {
			continue
		}
		isCollection := strings.HasSuffix(href, "/")
		for _, ps := range item.Propstat {
			if ps.Prop.ResourceType.Collection != nil {
				isCollection = true
			}
		}
		if !isCollection {
			continue
		}
		name, err := url.PathUnescape(rel)
		if err != nil || name == "" || seen[name] {
			continue
		}
		seen[name] = true
		child := name
		if current != "" {
			child = current + "/" + name
		}
		dirs = append(dirs, DAVDir{Name: name, Path: child})
	}
	sort.Slice(dirs, func(i, j int) bool { return dirs[i].Name < dirs[j].Name })
	return DAVBrowseResult{Path: current, Parent: parent, Dirs: dirs}, nil
}

// TestWebDAV 测一次 WebDAV 目录连通性：PROPFIND Depth:0。
// 404 视为「连上了、目录还没建」（备份时会自动 MKCOL）；401/403 明确提示认证失败。
func TestWebDAV(db *gorm.DB) (int64, error) {
	target, err := webdavTarget(db, "")
	if err != nil {
		return 0, err
	}
	start := time.Now()
	resp, err := davRequest(db, "PROPFIND", target, nil, map[string]string{"Depth": "0"})
	if err != nil {
		return time.Since(start).Milliseconds(), err
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, resp.Body)
	latency := time.Since(start).Milliseconds()
	switch resp.StatusCode {
	case 207, 200, 404:
		return latency, nil
	case 401, 403:
		return latency, davHTTPStatusError(db, resp.StatusCode)
	default:
		return latency, davHTTPStatusError(db, resp.StatusCode)
	}
}

// uploadWebDAV 先补建目录（忽略「已存在」的 405），再 PUT 整个文件。
func uploadWebDAV(db *gorm.DB, file, name string) (string, error) {
	target, err := webdavTarget(db, name)
	if err != nil {
		return "", err
	}
	// MKCOL 子目录：父目录必须存在，这里只建配置里那一层。
	if dirURL, err := webdavTarget(db, ""); err == nil && dirURL != strings.TrimRight(target, "/") {
		resp, err := davRequest(db, "MKCOL", dirURL, nil, nil)
		if err != nil {
			return "", err
		}
		resp.Body.Close()
		if (resp.StatusCode < 200 || resp.StatusCode >= 300) && resp.StatusCode != http.StatusMethodNotAllowed {
			return "", davHTTPStatusError(db, resp.StatusCode)
		}
	}

	f, err := os.Open(file)
	if err != nil {
		return "", err
	}
	defer f.Close()
	resp, err := davRequest(db, http.MethodPut, target, f, map[string]string{"Content-Type": "application/gzip"})
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", davHTTPStatusError(db, resp.StatusCode)
	}
	return target, nil
}

// pruneWebDAV 用 PROPFIND 列出目录里的备份文件，按名字倒序保留最新 keep 份。
func pruneWebDAV(db *gorm.DB, keep int) {
	if keep <= 0 {
		return
	}
	dirURL, err := webdavTarget(db, "")
	if err != nil {
		return
	}
	body := strings.NewReader(`<?xml version="1.0"?>
<d:propfind xmlns:d="DAV:"><d:prop><d:getcontentlength/></d:prop></d:propfind>`)
	resp, err := davRequest(db, "PROPFIND", dirURL, body, map[string]string{"Depth": "1", "Content-Type": "application/xml"})
	if err != nil {
		return
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))

	type entry struct{ name, href string }
	var files []entry
	for _, match := range hrefPattern.FindAllStringSubmatch(string(raw), -1) {
		href := strings.TrimSpace(match[1])
		name := path.Base(href)
		if strings.HasPrefix(name, filePrefix) && strings.HasSuffix(name, ".tar.gz") {
			files = append(files, entry{name: name, href: href})
		}
	}
	sort.Slice(files, func(i, j int) bool { return files[i].name > files[j].name })
	for i, f := range files {
		if i < keep {
			continue
		}
		deleteURL := f.href
		if !strings.HasPrefix(deleteURL, "http://") && !strings.HasPrefix(deleteURL, "https://") {
			base, err := url.Parse(dirURL)
			if err != nil {
				return
			}
			rel, err := url.Parse(f.href)
			if err != nil {
				return
			}
			deleteURL = base.ResolveReference(rel).String()
		}
		resp, err := davRequest(db, http.MethodDelete, deleteURL, nil, nil)
		if err == nil {
			resp.Body.Close()
		}
	}
}

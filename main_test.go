package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

const example = `[{"id":"nas","name":"NAS","url":"https://nas.home.arpa:8443","icon":"link","category":"存储"}]`

func newHandler(t *testing.T, path string, readOnly bool) http.Handler {
	t.Helper()
	c, err := openCatalog(path, readOnly)
	if err != nil {
		t.Fatal(err)
	}
	files, err := webFiles("")
	if err != nil {
		t.Fatal(err)
	}
	return routes(c, files)
}

func TestEmbeddedFrontend(t *testing.T) {
	handler := newHandler(t, filepath.Join(t.TempDir(), "services.json"), false)
	for path, marker := range map[string]string{
		"/":                     `<div id="root">`,
		"/manifest.webmanifest": "standalone",
		"/sw.js":                "/assets/",
		"/icon-192.png":         "PNG",
	} {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
		if rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(marker)) {
			t.Errorf("missing embedded resource %s (HTTP %d)", path, rec.Code)
		}
	}
}

func TestExternalFrontend(t *testing.T) {
	dir := t.TempDir()
	if _, err := webFiles(dir); err == nil {
		t.Fatal("accepted external directory without index.html")
	}
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("external"), 0600); err != nil {
		t.Fatal(err)
	}
	files, err := webFiles(dir)
	if err != nil {
		t.Fatal(err)
	}
	handler := routes(&catalog{data: examples}, files)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest("GET", "/", nil))
	if rec.Code != http.StatusOK || rec.Body.String() != "external" {
		t.Fatal("external frontend override failed")
	}
}

func send(handler http.Handler, method, body, version string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "/api/services", bytes.NewBufferString(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("If-Match", version)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}

func TestCatalogPersistence(t *testing.T) {
	path := filepath.Join(t.TempDir(), "data", "services.json")
	handler := newHandler(t, path, false)
	before := send(handler, "GET", "", "")
	version := before.Header().Get("ETag")
	if before.Code != 200 || version == "" || !bytes.Contains(before.Body.Bytes(), []byte("Jellyfin")) {
		t.Fatal("missing initial catalog")
	}
	saved := send(handler, "PUT", example, version)
	if saved.Code != 200 || saved.Header().Get("ETag") == version {
		t.Fatalf("save status %d", saved.Code)
	}
	for _, stale := range []string{"", version} {
		if rec := send(handler, "PUT", "[]", stale); rec.Code != 412 {
			t.Errorf("expected precondition failure, got %d", rec.Code)
		}
	}
	restarted := newHandler(t, path, false)
	after := send(restarted, "GET", "", "")
	if after.Body.String() != saved.Body.String() {
		t.Fatal("persisted catalog differs after restart")
	}
	empty := send(restarted, "PUT", "[]", after.Header().Get("ETag"))
	if empty.Code != 200 || empty.Body.String() != "[]" {
		t.Fatal("removing the last service failed")
	}
}

func TestValidation(t *testing.T) {
	for _, body := range []string{
		"null", "{}", "[{}]", example + "[]", example[:len(example)-1] + "," + example[1:],
		`[{"id":"x","name":"x","url":"javascript:alert(1)","category":"x","icon":"link"}]`,
		`[{"id":"x","name":"x","url":"https://user@host","category":"x","icon":"link"}]`,
	} {
		if _, err := parseCatalog([]byte(body)); err == nil {
			t.Error("accepted invalid catalog")
		}
	}
}

func TestRestrictedWrites(t *testing.T) {
	path := filepath.Join(t.TempDir(), "services.json")
	handler := newHandler(t, path, true)
	rec := send(handler, "GET", "", "")
	version := rec.Header().Get("ETag")
	if rec.Header().Get("X-Read-Only") != "true" || send(handler, "PUT", example, version).Code != 405 {
		t.Fatal("read-only mode failed")
	}
	handler = newHandler(t, path, false)
	req := httptest.NewRequest("PUT", "/api/services", bytes.NewBufferString(example))
	req.Header.Set("If-Match", version)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != 403 {
		t.Error("accepted cross-site write")
	}
}

func TestFailedWriteKeepsVersion(t *testing.T) {
	dir := t.TempDir()
	c, err := openCatalog(filepath.Join(dir, "missing", "services.json"), false)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "missing"), nil, 0600); err != nil {
		t.Fatal(err)
	}
	version := send(c, "GET", "", "").Header().Get("ETag")
	if send(c, "PUT", example, version).Code != 500 || send(c, "GET", "", "").Header().Get("ETag") != version {
		t.Error("failed write changed catalog")
	}
}

func TestLANAddresses(t *testing.T) {
	for _, address := range []string{"http://[::1]:8080", "https://nas.home.arpa", "http://192.168.1.5:3000/app"} {
		if !validURL(address) {
			t.Errorf("rejected valid address %q", address)
		}
	}
	for _, address := range []string{"https://host:65536", "http://[bad]", "file:///dir", "https://user@host"} {
		if validURL(address) {
			t.Errorf("accepted invalid address %q", address)
		}
	}
}

func TestLegacyCatalogIsNotRewrittenOnRead(t *testing.T) {
	path := filepath.Join(t.TempDir(), "services.json")
	legacy := `[{"id":"z","name":"Z","url":"https://z","icon":"link","category":"B"},
	{"id":"a","name":"A","url":"https://a","icon":"link","category":"A"},
	{"id":"b","name":"B","url":"https://b","icon":"link","category":"B"}]`
	if err := os.WriteFile(path, []byte(legacy), 0600); err != nil {
		t.Fatal(err)
	}
	handler := newHandler(t, path, false)
	rec := send(handler, "GET", "", "")
	disk, err := os.ReadFile(path)
	var rows []struct{ ID, Category string }
	if err != nil || string(disk) != legacy || rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &rows) != nil ||
		len(rows) != 3 || rows[0].ID != "z" || rows[1].Category != "A" || rows[2].ID != "b" {
		t.Fatal("reading a legacy catalog changed its contents or order")
	}
	converted := `{"items":[{"id":"z","name":"Z","url":"https://z","description":"","icon":"link"},
	{"id":"a","name":"A","url":"https://a","description":"","icon":"link"},{"id":"b","name":"B","url":"https://b","description":"","icon":"link"}],
	"categories":[{"name":"B","ids":["z","b"]},{"name":"A","ids":["a","b","z"]},{"name":"empty","ids":[]}]}`
	version := rec.Header().Get("ETag")
	saved := send(handler, "PUT", converted, version)
	if saved.Code != 200 || saved.Header().Get("ETag") == version {
		t.Fatalf("multi-category save returned %d", saved.Code)
	}
	if send(handler, "PUT", legacy, version).Code != 412 {
		t.Fatal("stale write overwrote categories")
	}
	restarted := send(newHandler(t, path, false), "GET", "", "")
	var want, got any
	if json.Unmarshal([]byte(converted), &want) != nil || json.Unmarshal(restarted.Body.Bytes(), &got) != nil ||
		!reflect.DeepEqual(want, got) || saved.Header().Get("ETag") != restarted.Header().Get("ETag") {
		t.Fatal("memberships or order changed on restart")
	}
}

func TestCategoryValidation(t *testing.T) {
	for _, categories := range []string{
		`null`, `[]`, `[{"name":"A","ids":[]}]`, `[{"name":"A","ids":null}]`,
		`[{"name":"A","ids":["a","a"]}]`, `[{"name":"A","ids":["a","b"]}]`,
		`[{"name":"A","ids":["a"]},{"name":"A","ids":[]}]`, `[{"name":" ","ids":["a"]}]`,
		`[{"name":"bad\n","ids":["a"]}]`, `[{"name":"12345678901234567","ids":["a"]}]`,
		`[{"name":"A","ids":["a"],"extra":1}]`,
	} {
		body := `{"items":[{"id":"a","name":"A","url":"https://a","description":"","icon":"link"}],"categories":` + categories + `}`
		if _, err := parseCatalog([]byte(body)); err == nil {
			t.Errorf("accepted invalid categories %s", categories)
		}
	}
	if _, err := parseCatalog([]byte(`{"items":[],"categories":[]}`)); err != nil {
		t.Fatal(err)
	}
}

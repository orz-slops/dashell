package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func testPNG(t *testing.T, size int) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, size, size))); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestCatalogIcon(t *testing.T) {
	path := filepath.Join(t.TempDir(), "services.json")
	h := newHandler(t, path, false)
	version := send(h, "GET", "", "").Header().Get("ETag")
	picture := testPNG(t, 96)
	encode := func(b []byte) string { return pngPrefix + base64.StdEncoding.EncodeToString(b) }
	withIcon := func(icon string) string { return strings.Replace(example, "link", icon, 1) }
	for _, icon := range []string{
		"data:image/svg+xml;base64,PHN2Zy8+", "https://example.org/icon.png", pngPrefix + "!",
		encode(testPNG(t, 97)), encode(picture[:len(picture)-10]), encode(append(picture, 0)),
		encode(make([]byte, 64<<10)), encode([]byte("<svg/>")),
	} {
		if send(h, "PUT", withIcon(icon), version).Code != 400 {
			t.Error("accepted invalid thumbnail")
		}
	}
	icon := encode(picture)
	saved := send(h, "PUT", withIcon(icon), version)
	if saved.Code != 200 || !strings.Contains(saved.Body.String(), icon) {
		t.Fatalf("thumbnail save failed (%d)", saved.Code)
	}
	restarted := newHandler(t, path, true)
	if send(restarted, "GET", "", "").Body.String() != saved.Body.String() {
		t.Error("missing thumbnail after restart")
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func TestAppStoreArtwork(t *testing.T) {
	const cdn = "https://is1-ssl.mzstatic.com/image/thumb/app/100x100bb.png"
	lookup := func(address string) string {
		return fmt.Sprintf(`{"results":[{"trackId":123,"wrapperType":"software","artworkUrl100":%q}]}`, address)
	}
	picture := string(testPNG(t, 100))
	for _, tc := range []struct {
		name, metadata, body string
		want, requests       int
	}{
		{"success", lookup(cdn), picture, 200, 2},
		{"missing", `{"results":[]}`, "", 404, 1},
		{"different ID", strings.Replace(lookup(cdn), "123", "124", 1), "", 404, 1},
		{"not software", strings.Replace(lookup(cdn), "software", "album", 1), "", 404, 1},
		{"unexpected host", lookup("https://example.org/image/a.png"), "", 502, 1},
		{"wrong scheme", lookup(strings.Replace(cdn, "https:", "http:", 1)), "", 502, 1},
		{"redirect", lookup(cdn), "", 502, 2},
		{"not an image", lookup(cdn), "bad", 502, 2},
		{"oversize", lookup(cdn), picture + strings.Repeat("x", 512<<10), 502, 2},
		{"invalid response", "bad", "", 502, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			requests := 0
			h := appStoreIcon(roundTripFunc(func(r *http.Request) (*http.Response, error) {
				requests++
				if _, ok := r.Context().Deadline(); !ok {
					t.Error("missing request deadline")
				}
				res := &http.Response{StatusCode: 200, Header: make(http.Header)}
				switch r.URL.String() {
				case "https://itunes.apple.com/lookup?id=123&country=cn":
					res.Body = io.NopCloser(strings.NewReader(tc.metadata))
				case cdn:
					res.Body = io.NopCloser(strings.NewReader(tc.body))
					if tc.name == "redirect" {
						res.StatusCode = 302
						res.Header.Set("Location", "https://example.org/")
					}
				default:
					t.Fatal("unexpected request")
				}
				return res, nil
			}))
			req := httptest.NewRequest("POST", "/", nil)
			req.SetPathValue("id", "123")
			req.SetPathValue("country", "cn")
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != tc.want || requests != tc.requests {
				t.Fatalf("HTTP %d after %d requests", rec.Code, requests)
			}
			if tc.want == 200 && (rec.Body.String() != picture || rec.Header().Get("Content-Type") != "image/png") {
				t.Error("incorrect image response")
			}
		})
	}
}

func TestAppStoreAccess(t *testing.T) {
	for _, tc := range []struct {
		path                string
		readOnly, crossSite bool
		want                int
	}{
		{"us/123", true, false, 405},
		{"us/123", false, true, 403},
		{"wrong/123", false, false, 400},
		{"us/not-an-id", false, false, 400},
	} {
		req := httptest.NewRequest("POST", "/api/icons/app-store/"+tc.path, nil)
		if tc.crossSite {
			req.Header.Set("Sec-Fetch-Site", "cross-site")
		}
		rec := httptest.NewRecorder()
		newHandler(t, filepath.Join(t.TempDir(), "services.json"), tc.readOnly).ServeHTTP(rec, req)
		if rec.Code != tc.want {
			t.Errorf("HTTP %d, expected %d", rec.Code, tc.want)
		}
	}
}

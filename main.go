package main

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

//go:embed services.json
var examples []byte

//go:embed dist
var frontend embed.FS

// ko overrides these defaults for the container. Explicit flags still win.
var (
	defaultListen = "127.0.0.1:8080"
	defaultConfig = "data/services.json"
)

type service struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	URL         string `json:"url"`
	Description string `json:"description"`
	Category    string `json:"category,omitempty"` // Legacy arrays only.
	Icon        string `json:"icon"`
}

type category struct {
	Name string   `json:"name"`
	IDs  []string `json:"ids"`
}

type document struct {
	Items      []service  `json:"items"`
	Categories []category `json:"categories"`
}

var identifier = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

const maxBytes = 1 << 20

var errCatalogTooLarge = errors.New("catalog too large")

func validCategory(name string) bool {
	return strings.TrimSpace(name) != "" && utf8.RuneCountInString(name) <= 16 &&
		strings.IndexFunc(name, unicode.IsControl) == -1
}

func parseCatalog(body []byte) ([]byte, error) {
	// Keep legacy arrays in their original wire format (including their ETag)
	// until a client explicitly saves a categorized document.
	body = bytes.TrimSpace(body)
	legacy := len(body) > 0 && body[0] == '['
	var doc document
	var target any = &doc
	if legacy {
		target = &doc.Items
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil || doc.Items == nil || len(doc.Items) > 256 || decoder.Decode(new(any)) != io.EOF {
		return nil, errors.New("invalid service list")
	}
	seen := make(map[string]bool)
	for _, item := range doc.Items {
		if !validURL(item.URL) {
			return nil, errors.New("invalid service URL")
		}
		if !identifier.MatchString(item.ID) || seen[item.ID] || !validIcon(item.Icon) {
			return nil, errors.New("invalid service ID or icon")
		}
		seen[item.ID] = true
		if strings.TrimSpace(item.Name) == "" || utf8.RuneCountInString(item.Name) > 48 ||
			utf8.RuneCountInString(item.Description) > 80 ||
			strings.IndexFunc(item.Name+item.Description, unicode.IsControl) != -1 {
			return nil, errors.New("invalid service details")
		}
		if (legacy && !validCategory(item.Category)) || (!legacy && item.Category != "") {
			return nil, errors.New("invalid service category")
		}
	}
	if !legacy {
		if err := validateCategories(doc.Categories, seen); err != nil {
			return nil, err
		}
	}
	data, err := json.MarshalIndent(target, "", "  ")
	if len(data) > maxBytes {
		return nil, errCatalogTooLarge
	}
	return data, err
}

func validateCategories(categories []category, services map[string]bool) error {
	if categories == nil || len(categories) > 256 {
		return errors.New("invalid category list")
	}
	names := make(map[string]bool)
	assigned := make(map[string]bool)
	for _, group := range categories {
		if !validCategory(group.Name) || names[group.Name] || group.IDs == nil {
			return errors.New("invalid category")
		}
		names[group.Name] = true
		members := make(map[string]bool)
		for _, id := range group.IDs {
			if !services[id] || members[id] {
				return errors.New("invalid category membership")
			}
			members[id] = true
			assigned[id] = true
		}
	}
	if len(assigned) != len(services) {
		return errors.New("every service needs a category")
	}
	return nil
}

func validURL(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Hostname() == "" ||
		u.User != nil || strings.ContainsAny(raw, "\\\r\n\t ") || len(raw) > 2048 {
		return false
	}
	if port := u.Port(); port != "" {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return false
		}
	}
	if strings.HasPrefix(u.Host, "[") {
		addr, err := netip.ParseAddr(u.Hostname())
		return err == nil && addr.Is6() && addr.Zone() == ""
	}
	return true
}

type catalog struct {
	mu       sync.Mutex
	path     string
	data     []byte
	readOnly bool
}

func openCatalog(path string, readOnly bool) (*catalog, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		data = examples
	} else if err != nil {
		return nil, err
	}
	data, err = parseCatalog(data)
	if err != nil {
		return nil, err
	}
	return &catalog{path: path, data: data, readOnly: readOnly}, nil
}

// A failed write must leave both the current file and the in-memory version intact.
func (c *catalog) save(data []byte) error {
	dir := filepath.Dir(c.path)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	temp, err := os.CreateTemp(dir, ".dashell-*")
	if err != nil {
		return err
	}
	defer os.Remove(temp.Name())
	_, err = temp.Write(data)
	if closeErr := temp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err := os.Rename(temp.Name(), c.path); err != nil {
		return err
	}
	c.data = data
	return nil
}

func (c *catalog) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodGet && (r.Method != http.MethodPut || c.readOnly) {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var next []byte
	if r.Method == http.MethodPut {
		mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if mediaType != "application/json" {
			http.Error(w, "expected JSON", http.StatusUnsupportedMediaType)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBytes))
		if err != nil {
			http.Error(w, "invalid request size", http.StatusRequestEntityTooLarge)
			return
		}
		if next, err = parseCatalog(body); err != nil {
			status := http.StatusBadRequest
			if errors.Is(err, errCatalogTooLarge) {
				status = http.StatusRequestEntityTooLarge
			}
			http.Error(w, err.Error(), status)
			return
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	version := fmt.Sprintf(`"%x"`, sha256.Sum256(c.data))
	if next != nil {
		if r.Header.Get("If-Match") != version {
			http.Error(w, "catalog changed", http.StatusPreconditionFailed)
			return
		}
		if err := c.save(next); err != nil {
			http.Error(w, "cannot save catalog", http.StatusInternalServerError)
			return
		}
		version = fmt.Sprintf(`"%x"`, sha256.Sum256(c.data))
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("ETag", version)
	if c.readOnly {
		w.Header().Set("X-Read-Only", "true")
	}
	w.Write(c.data)
}

func webFiles(dir string) (fs.FS, error) {
	if dir == "" {
		return fs.Sub(frontend, "dist")
	}
	files := os.DirFS(dir)
	info, err := fs.Stat(files, "index.html")
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, errors.New("index.html must be a regular file")
	}
	return files, nil
}

func routes(c *catalog, web fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /api/services", c)
	mux.Handle("PUT /api/services", http.NewCrossOriginProtection().Handler(c))
	if !c.readOnly {
		mux.Handle("POST /api/icons/app-store/{country}/{id}", http.NewCrossOriginProtection().Handler(appStoreIcon(nil)))
	}
	mux.Handle("GET /", http.FileServerFS(web))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
		w.Header().Set("Cache-Control", "no-cache")
		if r.URL.Path == "/manifest.webmanifest" {
			w.Header().Set("Content-Type", "application/manifest+json")
		}
		mux.ServeHTTP(w, r)
	})
}

func main() {
	listen := flag.String("listen", defaultListen, "HTTP listen address")
	web := flag.String("web", "", "serve an external frontend directory instead of the embedded site")
	config := flag.String("config", defaultConfig, "service list file")
	readOnly := flag.Bool("read-only", false, "disable catalog writes")
	cert := flag.String("tls-cert", "", "TLS certificate file")
	key := flag.String("tls-key", "", "TLS key file")
	flag.Parse()

	if (*cert == "") != (*key == "") {
		log.Fatal("Set -tls-cert and -tls-key together.")
	}
	files, err := webFiles(*web)
	if err != nil {
		log.Fatalf("Cannot load frontend: %v", err)
	}
	c, err := openCatalog(*config, *readOnly)
	if err != nil {
		log.Fatal(err)
	}
	server := &http.Server{
		Addr:              *listen,
		Handler:           routes(c, files),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       90 * time.Second,
	}
	log.Printf("Dashell listening on %s", *listen)
	if *cert != "" {
		log.Fatal(server.ListenAndServeTLS(*cert, *key))
	}
	log.Fatal(server.ListenAndServe())
}

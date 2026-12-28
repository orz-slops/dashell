package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	_ "image/jpeg"
	"image/png"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const pngPrefix = "data:image/png;base64,"

// Only the rendered thumbnail belongs in the shared catalog, never the SVG or a remote URL.
func validIcon(icon string) bool {
	if identifier.MatchString(icon) {
		return true
	}
	payload, ok := strings.CutPrefix(icon, pngPrefix)
	if !ok || len(payload) > 64<<10 || strings.ContainsAny(payload, "\r\n") {
		return false
	}
	data, err := base64.StdEncoding.Strict().DecodeString(payload)
	if err != nil {
		return false
	}
	config, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width > 96 || config.Height > 96 {
		return false
	}
	r := bytes.NewReader(data)
	_, err = png.Decode(r)
	return err == nil && r.Len() == 0
}

var (
	storeCountry = regexp.MustCompile(`^[a-z]{2}$`)
	storeID      = regexp.MustCompile(`^[1-9][0-9]{0,14}$`)
	artworkHost  = regexp.MustCompile(`^is[0-9]+(-ssl)?\.mzstatic\.com$`)
)

func fetchApple(ctx context.Context, client *http.Client, address string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, err
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, errors.New("Apple request failed")
	}
	const limit = 512 << 10
	body, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || len(body) > limit {
		return nil, errors.New("invalid Apple response")
	}
	return body, nil
}

func appStoreIcon(transport http.RoundTripper) http.HandlerFunc {
	client := &http.Client{
		Transport:     transport,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		country, id := r.PathValue("country"), r.PathValue("id")
		if !storeCountry.MatchString(country) || !storeID.MatchString(id) {
			http.Error(w, "invalid storefront or app ID", http.StatusBadRequest)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		var lookup struct {
			Results []struct {
				TrackID int64  `json:"trackId"`
				Kind    string `json:"wrapperType"`
				Artwork string `json:"artworkUrl100"`
			} `json:"results"`
		}
		data, err := fetchApple(ctx, client, "https://itunes.apple.com/lookup?id="+id+"&country="+country)
		if err != nil || json.Unmarshal(data, &lookup) != nil || lookup.Results == nil {
			http.Error(w, "App Store lookup failed", http.StatusBadGateway)
			return
		}
		if len(lookup.Results) == 0 || lookup.Results[0].Kind != "software" ||
			strconv.FormatInt(lookup.Results[0].TrackID, 10) != id {
			http.Error(w, "app not found", http.StatusNotFound)
			return
		}
		// The client never supplies a download URL. Constrain even Apple's returned URL.
		art, err := url.Parse(lookup.Results[0].Artwork)
		if err != nil || art.Scheme != "https" || art.User != nil || !artworkHost.MatchString(art.Host) ||
			!strings.HasPrefix(art.Path, "/image/") {
			http.Error(w, "invalid artwork URL", http.StatusBadGateway)
			return
		}
		body, err := fetchApple(ctx, client, art.String())
		if err != nil {
			http.Error(w, "artwork download failed", http.StatusBadGateway)
			return
		}
		config, format, err := image.DecodeConfig(bytes.NewReader(body))
		if err != nil || (format != "jpeg" && format != "png") || config.Width > 512 || config.Height > 512 {
			http.Error(w, "invalid artwork", http.StatusBadGateway)
			return
		}
		w.Header().Set("Content-Type", "image/"+format)
		w.Write(body)
	}
}

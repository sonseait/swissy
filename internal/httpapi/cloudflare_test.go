package httpapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"swissy/internal/cloudflare"
	"swissy/internal/store"
)

type mockCloudflare struct {
	mu      sync.Mutex
	zones   map[string][]cloudflare.Zone      // token -> zones
	records map[string][]cloudflare.DNSRecord // zoneID -> records
	seq     int
}

func newMockCloudflare() *mockCloudflare {
	return &mockCloudflare{
		zones: map[string][]cloudflare.Zone{
			"tok-a": {
				{ID: "z-a1", Name: "alpha.example", Status: "active", Plan: "Free Website", NameServers: []string{"ns1.cf.test"}},
			},
			"tok-b": {
				{ID: "z-b1", Name: "beta.example", Status: "active", Plan: "Pro", NameServers: []string{"ns2.cf.test"}},
			},
		},
		records: map[string][]cloudflare.DNSRecord{
			"z-a1": {
				{ID: "r-a1", ZoneID: "z-a1", ZoneName: "alpha.example", Type: "A", Name: "alpha.example", Content: "192.0.2.1", Proxiable: true, Proxied: false, TTL: 300},
				{ID: "r-a2", ZoneID: "z-a1", ZoneName: "alpha.example", Type: "TXT", Name: "alpha.example", Content: "google-site-verification=xyz", TTL: 1},
			},
			"z-b1": {
				{ID: "r-b1", ZoneID: "z-b1", ZoneName: "beta.example", Type: "A", Name: "beta.example", Content: "192.0.2.1", Proxiable: true, Proxied: true, TTL: 1},
			},
		},
	}
}

func (m *mockCloudflare) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		tok := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")

		m.mu.Lock()
		defer m.mu.Unlock()

		zones, ok := m.zones[tok]
		if !ok {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"success":false,"errors":[{"code":9109,"message":"Invalid access token"}]}`))
			return
		}

		if r.URL.Path == "/zones" {
			rawZones := make([]map[string]any, 0, len(zones))
			for _, z := range zones {
				rawZones = append(rawZones, map[string]any{
					"id":           z.ID,
					"name":         z.Name,
					"status":       z.Status,
					"name_servers": z.NameServers,
					"plan":         map[string]any{"name": z.Plan},
					"account":      map[string]any{"id": "cf-" + tok, "name": tok},
				})
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"success": true,
				"result":  rawZones,
				"result_info": map[string]any{
					"page": 1, "per_page": 50, "count": len(rawZones),
					"total_count": len(rawZones), "total_pages": 1,
				},
			})
			return
		}

		parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
		if len(parts) >= 3 && parts[0] == "zones" && parts[2] == "dns_records" {
			zid := parts[1]
			if len(parts) == 3 && r.Method == http.MethodGet {
				recs := m.records[zid]
				if recs == nil {
					recs = []cloudflare.DNSRecord{}
				}
				_ = json.NewEncoder(w).Encode(map[string]any{
					"success":     true,
					"result":      recs,
					"result_info": map[string]any{"page": 1, "per_page": 100, "count": len(recs), "total_count": len(recs), "total_pages": 1},
				})
				return
			}
			if len(parts) == 3 && r.Method == http.MethodPost {
				var in cloudflare.DNSRecordInput
				_ = json.NewDecoder(r.Body).Decode(&in)
				m.seq++
				rec := cloudflare.DNSRecord{
					ID:        fmt.Sprintf("new-%d", m.seq),
					ZoneID:    zid,
					Type:      in.Type,
					Name:      in.Name,
					Content:   in.Content,
					TTL:       in.TTL,
					Proxiable: cloudflare.IsProxyableType(in.Type),
					Priority:  in.Priority,
				}
				if in.Proxied != nil {
					rec.Proxied = *in.Proxied
				}
				if in.Comment != nil {
					rec.Comment = *in.Comment
				}
				m.records[zid] = append(m.records[zid], rec)
				_ = json.NewEncoder(w).Encode(map[string]any{"success": true, "result": rec})
				return
			}
			if len(parts) == 4 && r.Method == http.MethodPatch {
				rid := parts[3]
				var in cloudflare.DNSRecordInput
				_ = json.NewDecoder(r.Body).Decode(&in)
				for i := range m.records[zid] {
					if m.records[zid][i].ID == rid {
						if in.Type != "" {
							m.records[zid][i].Type = in.Type
						}
						if in.Name != "" {
							m.records[zid][i].Name = in.Name
						}
						if in.Content != "" {
							m.records[zid][i].Content = in.Content
						}
						if in.TTL != 0 {
							m.records[zid][i].TTL = in.TTL
						}
						if in.Proxied != nil {
							m.records[zid][i].Proxied = *in.Proxied
						}
						if in.Comment != nil {
							m.records[zid][i].Comment = *in.Comment
						}
						_ = json.NewEncoder(w).Encode(map[string]any{"success": true, "result": m.records[zid][i]})
						return
					}
				}
				w.WriteHeader(http.StatusNotFound)
				return
			}
			if len(parts) == 4 && r.Method == http.MethodDelete {
				rid := parts[3]
				recs := m.records[zid]
				for i := range recs {
					if recs[i].ID == rid {
						m.records[zid] = append(recs[:i], recs[i+1:]...)
						_ = json.NewEncoder(w).Encode(map[string]any{"success": true, "result": map[string]string{"id": rid}})
						return
					}
				}
				w.WriteHeader(http.StatusNotFound)
				return
			}
		}

		w.WriteHeader(http.StatusNotFound)
	})
}

type handlerTransport struct {
	handler http.Handler
}

func (t handlerTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	rr := httptest.NewRecorder()
	t.handler.ServeHTTP(rr, req)
	return rr.Result(), nil
}

func TestCloudflareMultiAccountAndBatchAPI(t *testing.T) {
	mock := newMockCloudflare()

	st, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	defer st.Close()

	srv := &Server{
		Store: st,
		Cloudflare: &cloudflare.Client{
			BaseURL:    "https://api.cloudflare.test",
			HTTPClient: &http.Client{Transport: handlerTransport{handler: mock.handler()}},
		},
	}
	handler := srv.Handler()

	doReq := func(method, path string, body any) *httptest.ResponseRecorder {
		t.Helper()
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequest(method, path, &buf)
		req.Header.Set("Content-Type", "application/json")
		rr := httptest.NewRecorder()
		handler.ServeHTTP(rr, req)
		return rr
	}

	// 1. Add two valid accounts and one broken (skip_verify) account.
	rr := doReq(http.MethodPost, "/api/cloudflare/accounts", map[string]any{
		"name": "Account A", "auth_type": "token", "api_key": "tok-a",
	})
	if rr.Code != http.StatusOK {
		t.Fatalf("add account A: %d %s", rr.Code, rr.Body.String())
	}
	var addA struct {
		Account   store.CloudflareAccount `json:"account"`
		ZoneCount int                     `json:"zone_count"`
	}
	_ = json.Unmarshal(rr.Body.Bytes(), &addA)
	if addA.ZoneCount != 1 {
		t.Fatalf("expected 1 zone for A, got %d", addA.ZoneCount)
	}

	rr = doReq(http.MethodPost, "/api/cloudflare/accounts", map[string]any{
		"name": "Account B", "auth_type": "token", "api_key": "tok-b",
	})
	if rr.Code != http.StatusOK {
		t.Fatalf("add account B: %d %s", rr.Code, rr.Body.String())
	}
	var addB struct {
		Account store.CloudflareAccount `json:"account"`
	}
	_ = json.Unmarshal(rr.Body.Bytes(), &addB)

	rr = doReq(http.MethodPost, "/api/cloudflare/accounts", map[string]any{
		"name": "Broken", "auth_type": "token", "api_key": "tok-expired", "skip_verify": true,
	})
	if rr.Code != http.StatusOK {
		t.Fatalf("add broken account: %d %s", rr.Code, rr.Body.String())
	}

	// 2. Aggregated zones endpoint returns both healthy zones AND reports the broken account error without failing.
	rr = doReq(http.MethodGet, "/api/cloudflare/zones", nil)
	if rr.Code != http.StatusOK {
		t.Fatalf("list zones: %d %s", rr.Code, rr.Body.String())
	}
	var zonesResp struct {
		Zones  []aggregatedZone    `json:"zones"`
		Errors []accountFetchError `json:"errors"`
	}
	_ = json.Unmarshal(rr.Body.Bytes(), &zonesResp)
	if len(zonesResp.Zones) != 2 {
		t.Fatalf("expected 2 aggregated zones, got %d", len(zonesResp.Zones))
	}
	if len(zonesResp.Errors) != 1 || zonesResp.Errors[0].AccountName != "Broken" {
		t.Fatalf("expected 1 broken account error, got %+v", zonesResp.Errors)
	}

	// 3. Batch upsert (dry_run=false) across BOTH accounts simultaneously:
	//    - Updates existing A @ record to 198.51.100.55 with proxied=true
	//    - Adds TXT @ record without clobbering existing google-site-verification TXT on alpha.example
	targets := []map[string]string{
		{"account_id": addA.Account.PublicID, "zone_id": "z-a1", "zone_name": "alpha.example"},
		{"account_id": addB.Account.PublicID, "zone_id": "z-b1", "zone_name": "beta.example"},
	}
	rr = doReq(http.MethodPost, "/api/cloudflare/batch", map[string]any{
		"mode":    "upsert",
		"dry_run": false,
		"targets": targets,
		"records": []map[string]any{
			{"type": "A", "name": "@", "content": "198.51.100.55", "ttl": 1, "proxied": true},
			{"type": "TXT", "name": "@", "content": "v=spf1 include:_spf.{{domain}} ~all", "ttl": 1},
		},
	})
	if rr.Code != http.StatusOK {
		t.Fatalf("batch upsert: %d %s", rr.Code, rr.Body.String())
	}
	var batchResp struct {
		Summary batchSummary      `json:"summary"`
		Results []batchResultItem `json:"results"`
	}
	_ = json.Unmarshal(rr.Body.Bytes(), &batchResp)
	if batchResp.Summary.Updated != 2 || batchResp.Summary.Created != 2 || batchResp.Summary.Failed != 0 {
		t.Fatalf("unexpected batch upsert summary: %+v", batchResp.Summary)
	}
	// Verify alpha.example still has its original google-site-verification TXT plus the new SPF TXT.
	if len(mock.records["z-a1"]) != 3 {
		t.Fatalf("expected 3 records on z-a1, got %+v", mock.records["z-a1"])
	}

	// 4. Batch Find & Replace dry-run does not mutate records.
	rr = doReq(http.MethodPost, "/api/cloudflare/batch", map[string]any{
		"mode":    "find_replace",
		"dry_run": true,
		"targets": targets,
		"filter":  map[string]any{"type": "A", "content": "198.51.100.55", "content_match": "exact"},
		"replace": map[string]any{"content": "203.0.113.99", "replace_mode": "full"},
	})
	if rr.Code != http.StatusOK {
		t.Fatalf("batch find_replace dry-run: %d %s", rr.Code, rr.Body.String())
	}
	if mock.records["z-a1"][0].Content != "198.51.100.55" {
		t.Fatalf("dry run should not mutate record, got %s", mock.records["z-a1"][0].Content)
	}

	// 5. Batch Delete removes SPF TXT across both accounts.
	rr = doReq(http.MethodPost, "/api/cloudflare/batch", map[string]any{
		"mode":    "delete",
		"dry_run": false,
		"targets": targets,
		"filter":  map[string]any{"type": "TXT", "content": "v=spf1", "content_match": "contains"},
	})
	if rr.Code != http.StatusOK {
		t.Fatalf("batch delete: %d %s", rr.Code, rr.Body.String())
	}
	_ = json.Unmarshal(rr.Body.Bytes(), &batchResp)
	if batchResp.Summary.Deleted != 2 {
		t.Fatalf("expected 2 deleted TXT records, got %+v", batchResp.Summary)
	}
}

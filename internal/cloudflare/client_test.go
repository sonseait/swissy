package cloudflare

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

type handlerTransport struct {
	handler http.Handler
}

func (t handlerTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	rr := httptest.NewRecorder()
	t.handler.ServeHTTP(rr, req)
	return rr.Result(), nil
}

func TestClientAuthAndPagination(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")

		switch {
		case r.Header.Get("Authorization") == "Bearer tok-valid":
			// valid token
		case r.Header.Get("X-Auth-Email") == "admin@example.com" && r.Header.Get("X-Auth-Key") == "gk-valid":
			// valid global key
		default:
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"success":false,"errors":[{"code":10000,"message":"Authentication error"}]}`))
			return
		}

		if r.URL.Path == "/zones" {
			page := r.URL.Query().Get("page")
			if page == "2" {
				_, _ = w.Write([]byte(`{
					"success":true,
					"result":[{"id":"z2","name":"beta.com","status":"active","name_servers":["ns1.cf.net"],"plan":{"name":"Pro"},"account":{"id":"a1","name":"Org"}}],
					"result_info":{"page":2,"per_page":50,"count":1,"total_count":2,"total_pages":2}
				}`))
				return
			}
			_, _ = w.Write([]byte(`{
				"success":true,
				"result":[{"id":"z1","name":"alpha.com","status":"active","name_servers":["ns1.cf.net"],"plan":{"name":"Free Website"},"account":{"id":"a1","name":"Org"}}],
				"result_info":{"page":1,"per_page":50,"count":1,"total_count":2,"total_pages":2}
			}`))
			return
		}

		if r.URL.Path == "/zones/z1/dns_records" && r.Method == http.MethodPost {
			var in DNSRecordInput
			_ = json.NewDecoder(r.Body).Decode(&in)
			if in.Proxied != nil && *in.Proxied && in.TTL != 1 {
				t.Errorf("expected TTL 1 for proxied record, got %d", in.TTL)
			}
			_, _ = w.Write([]byte(`{"success":true,"result":{"id":"r1","zone_id":"z1","type":"A","name":"alpha.com","content":"1.2.3.4","proxied":true,"proxiable":true,"ttl":1}}`))
			return
		}

		w.WriteHeader(http.StatusNotFound)
	})

	client := &Client{
		BaseURL:    "https://api.cloudflare.test",
		HTTPClient: &http.Client{Transport: handlerTransport{handler: handler}},
	}
	ctx := context.Background()

	count, err := client.Verify(ctx, Credentials{AuthType: AuthToken, APIKey: "tok-valid"})
	if err != nil || count != 2 {
		t.Fatalf("verify token: count=%d err=%v", count, err)
	}

	zones, err := client.ListZones(ctx, Credentials{AuthType: AuthGlobalKey, Email: "admin@example.com", APIKey: "gk-valid"})
	if err != nil {
		t.Fatalf("list zones: %v", err)
	}
	if len(zones) != 2 || zones[0].Name != "alpha.com" || zones[1].Name != "beta.com" {
		t.Fatalf("unexpected paginated zones: %+v", zones)
	}

	_, err = client.Verify(ctx, Credentials{AuthType: AuthToken, APIKey: "bad"})
	var apiErr *APIError
	if !errors.As(err, &apiErr) || apiErr.Code != 10000 {
		t.Fatalf("expected APIError code 10000, got %v", err)
	}

	proxied := true
	rec, err := client.CreateDNSRecord(ctx, Credentials{AuthType: AuthToken, APIKey: "tok-valid"}, "z1", DNSRecordInput{
		Type:    "a",
		Name:    "alpha.com",
		Content: "1.2.3.4",
		TTL:     300,
		Proxied: &proxied,
	})
	if err != nil || rec.ID != "r1" {
		t.Fatalf("create record: rec=%+v err=%v", rec, err)
	}
}

func TestHelpers(t *testing.T) {
	if got := ExpandRecordName("@", "Example.com."); got != "example.com" {
		t.Fatalf("ExpandRecordName(@): got %q", got)
	}
	if got := ExpandRecordName("www", "example.com"); got != "www.example.com" {
		t.Fatalf("ExpandRecordName(www): got %q", got)
	}
	if got := ExpandRecordName("api.example.com.", "example.com"); got != "api.example.com" {
		t.Fatalf("ExpandRecordName(fqdn): got %q", got)
	}
	if got := ExpandTemplate("mail.{{domain}}", "example.com", "MX"); got != "mail.example.com" {
		t.Fatalf("ExpandTemplate(MX): got %q", got)
	}
	if got := ExpandTemplate("@", "example.com", "CNAME"); got != "example.com" {
		t.Fatalf("ExpandTemplate(CNAME @): got %q", got)
	}
}

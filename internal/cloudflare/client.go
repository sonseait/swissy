// Package cloudflare implements a minimal Cloudflare API v4 client for zones and DNS records.
package cloudflare

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	DefaultBaseURL = "https://api.cloudflare.com/client/v4"
	AuthToken      = "token"
	AuthGlobalKey  = "global_key"

	maxResponseBytes = 10 << 20
	maxPages         = 100
)

type Credentials struct {
	AuthType string
	Email    string
	APIKey   string
}

type Client struct {
	BaseURL    string
	HTTPClient *http.Client
}

func NewClient() *Client {
	return &Client{
		BaseURL: DefaultBaseURL,
		HTTPClient: &http.Client{
			Timeout: 25 * time.Second,
		},
	}
}

type APIError struct {
	StatusCode int
	Code       int
	Message    string
}

func (e *APIError) Error() string {
	if e.Code != 0 {
		return fmt.Sprintf("cloudflare error %d: %s", e.Code, e.Message)
	}
	if e.Message != "" {
		return fmt.Sprintf("cloudflare HTTP %d: %s", e.StatusCode, e.Message)
	}
	return fmt.Sprintf("cloudflare HTTP %d", e.StatusCode)
}

type Zone struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Status        string   `json:"status"`
	Paused        bool     `json:"paused"`
	Type          string   `json:"type"`
	NameServers   []string `json:"name_servers"`
	Plan          string   `json:"plan"`
	CFAccountID   string   `json:"cf_account_id"`
	CFAccountName string   `json:"cf_account_name"`
}

type DNSRecord struct {
	ID         string         `json:"id"`
	ZoneID     string         `json:"zone_id"`
	ZoneName   string         `json:"zone_name"`
	Type       string         `json:"type"`
	Name       string         `json:"name"`
	Content    string         `json:"content"`
	Proxiable  bool           `json:"proxiable"`
	Proxied    bool           `json:"proxied"`
	TTL        int            `json:"ttl"`
	Priority   *int           `json:"priority,omitempty"`
	Comment    string         `json:"comment"`
	Data       map[string]any `json:"data,omitempty"`
	CreatedOn  string         `json:"created_on"`
	ModifiedOn string         `json:"modified_on"`
}

type DNSRecordInput struct {
	Type     string         `json:"type,omitempty"`
	Name     string         `json:"name,omitempty"`
	Content  string         `json:"content,omitempty"`
	TTL      int            `json:"ttl,omitempty"`
	Proxied  *bool          `json:"proxied,omitempty"`
	Priority *int           `json:"priority,omitempty"`
	Comment  *string        `json:"comment,omitempty"`
	Data     map[string]any `json:"data,omitempty"`
}

type apiEnvelope struct {
	Success    bool            `json:"success"`
	Errors     []apiErrorItem  `json:"errors"`
	Result     json.RawMessage `json:"result"`
	ResultInfo *apiResultInfo  `json:"result_info,omitempty"`
}

type apiErrorItem struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type apiResultInfo struct {
	Page       int `json:"page"`
	PerPage    int `json:"per_page"`
	Count      int `json:"count"`
	TotalCount int `json:"total_count"`
	TotalPages int `json:"total_pages"`
}

type rawZone struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Status      string   `json:"status"`
	Paused      bool     `json:"paused"`
	Type        string   `json:"type"`
	NameServers []string `json:"name_servers"`
	Plan        struct {
		Name string `json:"name"`
	} `json:"plan"`
	Account struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"account"`
}

func (c *Client) baseURL() string {
	if strings.TrimSpace(c.BaseURL) != "" {
		return strings.TrimRight(c.BaseURL, "/")
	}
	return DefaultBaseURL
}

func (c *Client) httpClient() *http.Client {
	if c.HTTPClient != nil {
		return c.HTTPClient
	}
	return &http.Client{Timeout: 25 * time.Second}
}

func (c *Client) do(ctx context.Context, creds Credentials, method, path string, body any) (*apiEnvelope, error) {
	if strings.TrimSpace(creds.APIKey) == "" {
		return nil, errors.New("cloudflare api key is required")
	}

	var reqBody io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, fmt.Errorf("encode request: %w", err)
		}
		reqBody = bytes.NewReader(b)
	}

	req, err := http.NewRequestWithContext(ctx, method, c.baseURL()+path, reqBody)
	if err != nil {
		return nil, fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if creds.AuthType == AuthGlobalKey {
		if strings.TrimSpace(creds.Email) == "" {
			return nil, errors.New("email is required for global api key authentication")
		}
		req.Header.Set("X-Auth-Email", strings.TrimSpace(creds.Email))
		req.Header.Set("X-Auth-Key", strings.TrimSpace(creds.APIKey))
	} else {
		req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(creds.APIKey))
	}

	resp, err := c.httpClient().Do(req)
	if err != nil {
		return nil, fmt.Errorf("cloudflare request failed: %w", err)
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		return nil, fmt.Errorf("read cloudflare response: %w", err)
	}

	var env apiEnvelope
	if err := json.Unmarshal(raw, &env); err != nil {
		if resp.StatusCode >= 400 {
			return nil, &APIError{
				StatusCode: resp.StatusCode,
				Message:    strings.TrimSpace(string(raw)),
			}
		}
		return nil, fmt.Errorf("decode cloudflare response: %w", err)
	}

	if !env.Success || resp.StatusCode >= 400 {
		apiErr := &APIError{StatusCode: resp.StatusCode}
		if len(env.Errors) > 0 {
			parts := make([]string, 0, len(env.Errors))
			apiErr.Code = env.Errors[0].Code
			for _, e := range env.Errors {
				if e.Message != "" {
					parts = append(parts, e.Message)
				}
			}
			apiErr.Message = strings.Join(parts, "; ")
		}
		if apiErr.Message == "" {
			apiErr.Message = http.StatusText(resp.StatusCode)
		}
		return nil, apiErr
	}

	return &env, nil
}

// Verify checks credentials by listing the first page of zones (works for both scoped API tokens and Global API keys).
func (c *Client) Verify(ctx context.Context, creds Credentials) (int, error) {
	env, err := c.do(ctx, creds, http.MethodGet, "/zones?per_page=1", nil)
	if err != nil {
		return 0, err
	}
	if env.ResultInfo != nil {
		return env.ResultInfo.TotalCount, nil
	}
	var zones []rawZone
	if err := json.Unmarshal(env.Result, &zones); err != nil {
		return 0, nil
	}
	return len(zones), nil
}

func (c *Client) ListZones(ctx context.Context, creds Credentials) ([]Zone, error) {
	out := []Zone{}
	for page := 1; page <= maxPages; page++ {
		path := "/zones?page=" + strconv.Itoa(page) + "&per_page=50&order=name&direction=asc"
		env, err := c.do(ctx, creds, http.MethodGet, path, nil)
		if err != nil {
			return nil, err
		}
		var pageZones []rawZone
		if err := json.Unmarshal(env.Result, &pageZones); err != nil {
			return nil, fmt.Errorf("decode zones page %d: %w", page, err)
		}
		for _, rz := range pageZones {
			ns := rz.NameServers
			if ns == nil {
				ns = []string{}
			}
			out = append(out, Zone{
				ID:            rz.ID,
				Name:          rz.Name,
				Status:        rz.Status,
				Paused:        rz.Paused,
				Type:          rz.Type,
				NameServers:   ns,
				Plan:          rz.Plan.Name,
				CFAccountID:   rz.Account.ID,
				CFAccountName: rz.Account.Name,
			})
		}
		if env.ResultInfo == nil || env.ResultInfo.TotalPages <= page || len(pageZones) == 0 {
			break
		}
	}
	return out, nil
}

func (c *Client) ListDNSRecords(ctx context.Context, creds Credentials, zoneID string) ([]DNSRecord, error) {
	out := []DNSRecord{}
	escapedZone := url.PathEscape(zoneID)
	for page := 1; page <= maxPages; page++ {
		path := "/zones/" + escapedZone + "/dns_records?page=" + strconv.Itoa(page) + "&per_page=100&order=type&direction=asc"
		env, err := c.do(ctx, creds, http.MethodGet, path, nil)
		if err != nil {
			return nil, err
		}
		var pageRecords []DNSRecord
		if err := json.Unmarshal(env.Result, &pageRecords); err != nil {
			return nil, fmt.Errorf("decode dns records page %d: %w", page, err)
		}
		out = append(out, pageRecords...)
		if env.ResultInfo == nil || env.ResultInfo.TotalPages <= page || len(pageRecords) == 0 {
			break
		}
	}
	return out, nil
}

func (c *Client) CreateDNSRecord(ctx context.Context, creds Credentials, zoneID string, in DNSRecordInput) (*DNSRecord, error) {
	path := "/zones/" + url.PathEscape(zoneID) + "/dns_records"
	env, err := c.do(ctx, creds, http.MethodPost, path, sanitizeRecordInput(in))
	if err != nil {
		return nil, err
	}
	var rec DNSRecord
	if err := json.Unmarshal(env.Result, &rec); err != nil {
		return nil, fmt.Errorf("decode created dns record: %w", err)
	}
	return &rec, nil
}

func (c *Client) UpdateDNSRecord(ctx context.Context, creds Credentials, zoneID, recordID string, in DNSRecordInput) (*DNSRecord, error) {
	path := "/zones/" + url.PathEscape(zoneID) + "/dns_records/" + url.PathEscape(recordID)
	env, err := c.do(ctx, creds, http.MethodPatch, path, sanitizeRecordInput(in))
	if err != nil {
		return nil, err
	}
	var rec DNSRecord
	if err := json.Unmarshal(env.Result, &rec); err != nil {
		return nil, fmt.Errorf("decode updated dns record: %w", err)
	}
	return &rec, nil
}

func (c *Client) DeleteDNSRecord(ctx context.Context, creds Credentials, zoneID, recordID string) error {
	path := "/zones/" + url.PathEscape(zoneID) + "/dns_records/" + url.PathEscape(recordID)
	_, err := c.do(ctx, creds, http.MethodDelete, path, nil)
	return err
}

func sanitizeRecordInput(in DNSRecordInput) DNSRecordInput {
	out := in
	out.Type = NormalizeRecordType(in.Type)
	out.Name = strings.TrimSpace(in.Name)
	out.Content = strings.TrimSpace(in.Content)
	if out.Type != "" && !IsProxyableType(out.Type) {
		out.Proxied = nil
	}
	if out.Proxied != nil && *out.Proxied {
		// Cloudflare enforces automatic TTL (1) for proxied records.
		out.TTL = 1
	}
	return out
}

func NormalizeRecordType(recType string) string {
	return strings.ToUpper(strings.TrimSpace(recType))
}

func IsProxyableType(recType string) bool {
	switch NormalizeRecordType(recType) {
	case "A", "AAAA", "CNAME":
		return true
	default:
		return false
	}
}

// ExpandRecordName normalizes a relative or root DNS record name against a zone name.
func ExpandRecordName(name, zoneName string) string {
	zone := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(zoneName)), ".")
	n := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(name)), ".")
	if n == "" || n == "@" {
		return zone
	}
	if zone == "" || n == zone || strings.HasSuffix(n, "."+zone) {
		return n
	}
	return n + "." + zone
}

// ExpandTemplate replaces {{domain}} and {domain} placeholders (and "@" for CNAME targets) with zoneName.
func ExpandTemplate(value, zoneName, recType string) string {
	zone := strings.TrimSuffix(strings.TrimSpace(zoneName), ".")
	v := strings.TrimSpace(value)
	if v == "@" && NormalizeRecordType(recType) == "CNAME" && zone != "" {
		return zone
	}
	if zone != "" {
		v = strings.ReplaceAll(v, "{{domain}}", zone)
		v = strings.ReplaceAll(v, "{domain}", zone)
	}
	return v
}

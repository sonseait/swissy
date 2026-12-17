package httpapi

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strings"
	"sync"

	"swissy/internal/cloudflare"
	"swissy/internal/store"
)

const (
	cfMaxPayloadBytes   = 2 << 20
	cfWorkerConcurrency = 4
)

func (s *Server) cfClient() *cloudflare.Client {
	if s.Cloudflare != nil {
		return s.Cloudflare
	}
	return cloudflare.NewClient()
}

func accountCreds(a *store.CloudflareAccount) cloudflare.Credentials {
	return cloudflare.Credentials{
		AuthType: a.AuthType,
		Email:    a.Email,
		APIKey:   a.APIKey,
	}
}

func writeCFError(w http.ResponseWriter, err error) {
	var apiErr *cloudflare.APIError
	if errors.As(err, &apiErr) {
		status := apiErr.StatusCode
		if status < 400 || status >= 600 {
			status = http.StatusBadGateway
		}
		http.Error(w, apiErr.Error(), status)
		return
	}
	if errors.Is(err, sql.ErrNoRows) {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	http.Error(w, err.Error(), http.StatusBadGateway)
}

func decodeJSONBody(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, cfMaxPayloadBytes)
	dec := json.NewDecoder(r.Body)
	return dec.Decode(dst)
}

func normalizeAuthType(raw string) (string, error) {
	t := strings.ToLower(strings.TrimSpace(raw))
	if t == "" || t == store.CloudflareAuthToken {
		return store.CloudflareAuthToken, nil
	}
	if t == store.CloudflareAuthGlobalKey {
		return store.CloudflareAuthGlobalKey, nil
	}
	return "", errors.New("auth_type must be 'token' or 'global_key'")
}

// ---------- Accounts ----------

func (s *Server) handleCloudflareAccounts(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		accounts, err := s.Store.ListCloudflareAccounts(r.Context())
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, accounts)
	case http.MethodPost:
		s.createCloudflareAccount(w, r)
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) createCloudflareAccount(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name       string `json:"name"`
		AuthType   string `json:"auth_type"`
		Email      string `json:"email"`
		APIKey     string `json:"api_key"`
		SkipVerify bool   `json:"skip_verify"`
	}
	if err := decodeJSONBody(w, r, &in); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	name := strings.TrimSpace(in.Name)
	if name == "" {
		http.Error(w, "account name is required", http.StatusBadRequest)
		return
	}
	authType, err := normalizeAuthType(in.AuthType)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	email := strings.TrimSpace(in.Email)
	apiKey := strings.TrimSpace(in.APIKey)
	if apiKey == "" {
		http.Error(w, "api_key is required", http.StatusBadRequest)
		return
	}
	if authType == store.CloudflareAuthGlobalKey && email == "" {
		http.Error(w, "email is required for Global API Key", http.StatusBadRequest)
		return
	}

	zoneCount := 0
	if !in.SkipVerify {
		n, err := s.cfClient().Verify(r.Context(), cloudflare.Credentials{
			AuthType: authType,
			Email:    email,
			APIKey:   apiKey,
		})
		if err != nil {
			http.Error(w, "verification failed: "+err.Error(), http.StatusBadRequest)
			return
		}
		zoneCount = n
	}

	acc, err := s.Store.InsertCloudflareAccount(r.Context(), name, authType, email, apiKey)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{
		"account":    acc,
		"zone_count": zoneCount,
	})
}

func (s *Server) handleCloudflareAccountsPath(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/api/cloudflare/accounts/")
	if rest == "test" {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		s.testCloudflareAccount(w, r)
		return
	}

	parts := strings.Split(strings.Trim(rest, "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		http.NotFound(w, r)
		return
	}
	accountID := parts[0]

	// /api/cloudflare/accounts/{account_id}
	if len(parts) == 1 {
		switch r.Method {
		case http.MethodPut:
			s.updateCloudflareAccount(w, r, accountID)
		case http.MethodDelete:
			if err := s.Store.DeleteCloudflareAccount(r.Context(), accountID); err != nil {
				if errors.Is(err, sql.ErrNoRows) {
					http.Error(w, "account not found", http.StatusNotFound)
					return
				}
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			w.WriteHeader(http.StatusNoContent)
		default:
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		}
		return
	}

	// /api/cloudflare/accounts/{account_id}/zones/{zone_id}/records[/{record_id}]
	if len(parts) >= 4 && parts[1] == "zones" && parts[3] == "records" {
		zoneID := parts[2]
		if zoneID == "" {
			http.Error(w, "zone id required", http.StatusBadRequest)
			return
		}
		if len(parts) == 4 {
			s.handleCloudflareZoneRecords(w, r, accountID, zoneID)
			return
		}
		if len(parts) == 5 && parts[4] != "" {
			s.handleCloudflareZoneRecordByID(w, r, accountID, zoneID, parts[4])
			return
		}
	}

	http.NotFound(w, r)
}

func (s *Server) testCloudflareAccount(w http.ResponseWriter, r *http.Request) {
	var in struct {
		PublicID string `json:"public_id"`
		AuthType string `json:"auth_type"`
		Email    string `json:"email"`
		APIKey   string `json:"api_key"`
	}
	if err := decodeJSONBody(w, r, &in); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	var creds cloudflare.Credentials
	if pid := strings.TrimSpace(in.PublicID); pid != "" {
		acc, err := s.Store.GetCloudflareAccount(r.Context(), pid)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				http.Error(w, "account not found", http.StatusNotFound)
				return
			}
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		creds = accountCreds(acc)
		if strings.TrimSpace(in.AuthType) != "" {
			at, err := normalizeAuthType(in.AuthType)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			creds.AuthType = at
		}
		if strings.TrimSpace(in.Email) != "" || creds.AuthType == store.CloudflareAuthToken {
			creds.Email = strings.TrimSpace(in.Email)
		}
		if strings.TrimSpace(in.APIKey) != "" {
			creds.APIKey = strings.TrimSpace(in.APIKey)
		}
	} else {
		authType, err := normalizeAuthType(in.AuthType)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		creds = cloudflare.Credentials{
			AuthType: authType,
			Email:    strings.TrimSpace(in.Email),
			APIKey:   strings.TrimSpace(in.APIKey),
		}
	}

	if creds.APIKey == "" {
		http.Error(w, "api_key is required", http.StatusBadRequest)
		return
	}
	if creds.AuthType == store.CloudflareAuthGlobalKey && creds.Email == "" {
		http.Error(w, "email is required for Global API Key", http.StatusBadRequest)
		return
	}

	zoneCount, err := s.cfClient().Verify(r.Context(), creds)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{
		"ok":         true,
		"zone_count": zoneCount,
	})
}

func (s *Server) updateCloudflareAccount(w http.ResponseWriter, r *http.Request, accountID string) {
	var in struct {
		Name       string `json:"name"`
		AuthType   string `json:"auth_type"`
		Email      string `json:"email"`
		APIKey     string `json:"api_key"`
		SkipVerify bool   `json:"skip_verify"`
	}
	if err := decodeJSONBody(w, r, &in); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	existing, err := s.Store.GetCloudflareAccount(r.Context(), accountID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "account not found", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	name := strings.TrimSpace(in.Name)
	if name == "" {
		http.Error(w, "account name is required", http.StatusBadRequest)
		return
	}
	authType, err := normalizeAuthType(in.AuthType)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	email := strings.TrimSpace(in.Email)
	apiKey := strings.TrimSpace(in.APIKey)
	effectiveKey := existing.APIKey
	if apiKey != "" {
		effectiveKey = apiKey
	}
	if authType == store.CloudflareAuthGlobalKey && email == "" {
		http.Error(w, "email is required for Global API Key", http.StatusBadRequest)
		return
	}

	if !in.SkipVerify {
		if _, err := s.cfClient().Verify(r.Context(), cloudflare.Credentials{
			AuthType: authType,
			Email:    email,
			APIKey:   effectiveKey,
		}); err != nil {
			http.Error(w, "verification failed: "+err.Error(), http.StatusBadRequest)
			return
		}
	}

	updated, err := s.Store.UpdateCloudflareAccount(r.Context(), accountID, name, authType, email, apiKey)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "account not found", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, updated)
}

// ---------- Zones Aggregation ----------

type aggregatedZone struct {
	cloudflare.Zone
	AccountID   string `json:"account_id"`
	AccountName string `json:"account_name"`
}

type accountFetchError struct {
	AccountID   string `json:"account_id"`
	AccountName string `json:"account_name"`
	Error       string `json:"error"`
}

func (s *Server) handleCloudflareZones(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	accounts, err := s.Store.ListCloudflareAccounts(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	filterAccount := strings.TrimSpace(r.URL.Query().Get("account_id"))
	targets := accounts
	if filterAccount != "" {
		targets = nil
		for _, a := range accounts {
			if a.PublicID == filterAccount {
				targets = append(targets, a)
				break
			}
		}
		if len(targets) == 0 {
			http.Error(w, "account not found", http.StatusNotFound)
			return
		}
	}

	type fetchResult struct {
		zones []aggregatedZone
		err   *accountFetchError
	}
	results := make([]fetchResult, len(targets))
	sem := make(chan struct{}, cfWorkerConcurrency)
	var wg sync.WaitGroup

	for i, acc := range targets {
		wg.Add(1)
		go func(idx int, a store.CloudflareAccount) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			zones, err := s.cfClient().ListZones(r.Context(), accountCreds(&a))
			if err != nil {
				results[idx].err = &accountFetchError{
					AccountID:   a.PublicID,
					AccountName: a.Name,
					Error:       err.Error(),
				}
				return
			}
			out := make([]aggregatedZone, 0, len(zones))
			for _, z := range zones {
				out = append(out, aggregatedZone{
					Zone:        z,
					AccountID:   a.PublicID,
					AccountName: a.Name,
				})
			}
			results[idx].zones = out
		}(i, acc)
	}
	wg.Wait()

	allZones := []aggregatedZone{}
	allErrors := []accountFetchError{}
	for _, res := range results {
		if res.err != nil {
			allErrors = append(allErrors, *res.err)
		}
		allZones = append(allZones, res.zones...)
	}

	sort.Slice(allZones, func(i, j int) bool {
		ni := strings.ToLower(allZones[i].Name)
		nj := strings.ToLower(allZones[j].Name)
		if ni != nj {
			return ni < nj
		}
		return strings.ToLower(allZones[i].AccountName) < strings.ToLower(allZones[j].AccountName)
	})

	writeJSON(w, map[string]any{
		"accounts": accounts,
		"zones":    allZones,
		"errors":   allErrors,
	})
}

// ---------- Single-Zone DNS Records ----------

func (s *Server) handleCloudflareZoneRecords(w http.ResponseWriter, r *http.Request, accountID, zoneID string) {
	acc, err := s.Store.GetCloudflareAccount(r.Context(), accountID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "account not found", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	switch r.Method {
	case http.MethodGet:
		records, err := s.cfClient().ListDNSRecords(r.Context(), accountCreds(acc), zoneID)
		if err != nil {
			writeCFError(w, err)
			return
		}
		writeJSON(w, records)
	case http.MethodPost:
		var in cloudflare.DNSRecordInput
		if err := decodeJSONBody(w, r, &in); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := validateRecordInput(in, true); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		rec, err := s.cfClient().CreateDNSRecord(r.Context(), accountCreds(acc), zoneID, in)
		if err != nil {
			writeCFError(w, err)
			return
		}
		writeJSON(w, rec)
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handleCloudflareZoneRecordByID(w http.ResponseWriter, r *http.Request, accountID, zoneID, recordID string) {
	acc, err := s.Store.GetCloudflareAccount(r.Context(), accountID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "account not found", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	switch r.Method {
	case http.MethodPatch, http.MethodPut:
		var in cloudflare.DNSRecordInput
		if err := decodeJSONBody(w, r, &in); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := validateRecordInput(in, false); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		rec, err := s.cfClient().UpdateDNSRecord(r.Context(), accountCreds(acc), zoneID, recordID, in)
		if err != nil {
			writeCFError(w, err)
			return
		}
		writeJSON(w, rec)
	case http.MethodDelete:
		if err := s.cfClient().DeleteDNSRecord(r.Context(), accountCreds(acc), zoneID, recordID); err != nil {
			writeCFError(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func validateRecordInput(in cloudflare.DNSRecordInput, requireAll bool) error {
	recType := cloudflare.NormalizeRecordType(in.Type)
	if requireAll {
		if recType == "" {
			return errors.New("record type is required")
		}
		if strings.TrimSpace(in.Name) == "" {
			return errors.New("record name is required")
		}
		if strings.TrimSpace(in.Content) == "" && len(in.Data) == 0 {
			return errors.New("record content is required")
		}
	}
	if in.TTL != 0 && in.TTL != 1 && (in.TTL < 60 || in.TTL > 86400) {
		return errors.New("ttl must be 1 (Auto) or between 60 and 86400")
	}
	if in.Priority != nil && (*in.Priority < 0 || *in.Priority > 65535) {
		return errors.New("priority must be between 0 and 65535")
	}
	return nil
}

// ---------- Multi-Account / Multi-Domain Batch DNS ----------

type batchTarget struct {
	AccountID string `json:"account_id"`
	ZoneID    string `json:"zone_id"`
	ZoneName  string `json:"zone_name"`
}

type batchRecordSpec struct {
	Type     string  `json:"type"`
	Name     string  `json:"name"`
	Content  string  `json:"content"`
	TTL      int     `json:"ttl"`
	Proxied  *bool   `json:"proxied,omitempty"`
	Priority *int    `json:"priority,omitempty"`
	Comment  *string `json:"comment,omitempty"`
}

type batchFilter struct {
	Type         string `json:"type"`
	Name         string `json:"name"`
	Content      string `json:"content"`
	ContentMatch string `json:"content_match"` // "exact" or "contains"
}

type batchReplace struct {
	Content     string  `json:"content"`
	ReplaceMode string  `json:"replace_mode"` // "full" or "substring"
	TTL         int     `json:"ttl"`
	Proxied     *bool   `json:"proxied,omitempty"`
	Comment     *string `json:"comment,omitempty"`
}

type batchRequest struct {
	Mode    string            `json:"mode"`
	DryRun  bool              `json:"dry_run"`
	Targets []batchTarget     `json:"targets"`
	Records []batchRecordSpec `json:"records"`
	Filter  batchFilter       `json:"filter"`
	Replace batchReplace      `json:"replace"`
}

type batchResultItem struct {
	AccountID     string `json:"account_id"`
	AccountName   string `json:"account_name"`
	ZoneID        string `json:"zone_id"`
	ZoneName      string `json:"zone_name"`
	Action        string `json:"action"` // create, update, delete, skip, error
	Status        string `json:"status"` // ok, planned, skipped, error
	RecordID      string `json:"record_id,omitempty"`
	Type          string `json:"type,omitempty"`
	Name          string `json:"name,omitempty"`
	BeforeContent string `json:"before_content,omitempty"`
	AfterContent  string `json:"after_content,omitempty"`
	Proxied       *bool  `json:"proxied,omitempty"`
	TTL           int    `json:"ttl,omitempty"`
	Message       string `json:"message,omitempty"`
}

type batchSummary struct {
	Total   int `json:"total"`
	Created int `json:"created"`
	Updated int `json:"updated"`
	Deleted int `json:"deleted"`
	Skipped int `json:"skipped"`
	Failed  int `json:"failed"`
}

func (s *Server) handleCloudflareBatch(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req batchRequest
	if err := decodeJSONBody(w, r, &req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := validateBatchRequest(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	accounts, err := s.Store.ListCloudflareAccounts(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	accByID := make(map[string]*store.CloudflareAccount, len(accounts))
	for i := range accounts {
		a := accounts[i]
		accByID[a.PublicID] = &a
	}

	perTarget := make([][]batchResultItem, len(req.Targets))
	sem := make(chan struct{}, cfWorkerConcurrency)
	var wg sync.WaitGroup

	for i, target := range req.Targets {
		wg.Add(1)
		go func(idx int, t batchTarget) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			acc := accByID[t.AccountID]
			if acc == nil {
				perTarget[idx] = []batchResultItem{{
					AccountID: t.AccountID,
					ZoneID:    t.ZoneID,
					ZoneName:  t.ZoneName,
					Action:    "error",
					Status:    "error",
					Message:   "account not found",
				}}
				return
			}
			perTarget[idx] = s.executeBatchTarget(r.Context(), acc, t, &req)
		}(i, target)
	}
	wg.Wait()

	allResults := []batchResultItem{}
	var summary batchSummary
	for _, items := range perTarget {
		for _, item := range items {
			allResults = append(allResults, item)
			summary.Total++
			if item.Status == "error" {
				summary.Failed++
				continue
			}
			switch item.Action {
			case "create":
				summary.Created++
			case "update":
				summary.Updated++
			case "delete":
				summary.Deleted++
			case "skip":
				summary.Skipped++
			}
		}
	}

	writeJSON(w, map[string]any{
		"dry_run": req.DryRun,
		"mode":    req.Mode,
		"summary": summary,
		"results": allResults,
	})
}

func validateBatchRequest(req *batchRequest) error {
	req.Mode = strings.ToLower(strings.TrimSpace(req.Mode))
	if len(req.Targets) == 0 {
		return errors.New("select at least one target domain")
	}
	for _, t := range req.Targets {
		if strings.TrimSpace(t.AccountID) == "" || strings.TrimSpace(t.ZoneID) == "" {
			return errors.New("each target requires account_id and zone_id")
		}
	}

	switch req.Mode {
	case "create", "upsert":
		if len(req.Records) == 0 {
			return errors.New("add at least one DNS record")
		}
		for _, rec := range req.Records {
			in := cloudflare.DNSRecordInput{
				Type:     rec.Type,
				Name:     rec.Name,
				Content:  rec.Content,
				TTL:      rec.TTL,
				Proxied:  rec.Proxied,
				Priority: rec.Priority,
				Comment:  rec.Comment,
			}
			if err := validateRecordInput(in, true); err != nil {
				return err
			}
		}
	case "find_replace":
		if strings.TrimSpace(req.Filter.Type) == "" &&
			strings.TrimSpace(req.Filter.Name) == "" &&
			strings.TrimSpace(req.Filter.Content) == "" {
			return errors.New("provide at least one filter (type, name, or content)")
		}
		if strings.TrimSpace(req.Replace.Content) == "" &&
			req.Replace.TTL == 0 &&
			req.Replace.Proxied == nil &&
			req.Replace.Comment == nil {
			return errors.New("provide at least one field to update")
		}
		if req.Replace.TTL != 0 && req.Replace.TTL != 1 && (req.Replace.TTL < 60 || req.Replace.TTL > 86400) {
			return errors.New("ttl must be 1 (Auto) or between 60 and 86400")
		}
	case "set_proxy":
		if req.Replace.Proxied == nil {
			return errors.New("proxied state is required")
		}
	case "delete":
		if strings.TrimSpace(req.Filter.Type) == "" &&
			strings.TrimSpace(req.Filter.Name) == "" &&
			strings.TrimSpace(req.Filter.Content) == "" {
			return errors.New("provide at least one filter (type, name, or content) to delete")
		}
	default:
		return errors.New("unsupported batch mode")
	}
	return nil
}

func (s *Server) executeBatchTarget(
	ctx context.Context,
	acc *store.CloudflareAccount,
	t batchTarget,
	req *batchRequest,
) []batchResultItem {
	creds := accountCreds(acc)

	switch req.Mode {
	case "create":
		return s.batchCreateForZone(ctx, acc, creds, t, req)
	case "upsert":
		return s.batchUpsertForZone(ctx, acc, creds, t, req)
	case "find_replace":
		return s.batchFindReplaceForZone(ctx, acc, creds, t, req)
	case "set_proxy":
		return s.batchSetProxyForZone(ctx, acc, creds, t, req)
	case "delete":
		return s.batchDeleteForZone(ctx, acc, creds, t, req)
	default:
		return nil
	}
}

func (s *Server) batchCreateForZone(
	ctx context.Context,
	acc *store.CloudflareAccount,
	creds cloudflare.Credentials,
	t batchTarget,
	req *batchRequest,
) []batchResultItem {
	out := make([]batchResultItem, 0, len(req.Records))
	for _, spec := range req.Records {
		in := buildRecordInputForZone(spec, t.ZoneName)
		item := batchResultItem{
			AccountID:    acc.PublicID,
			AccountName:  acc.Name,
			ZoneID:       t.ZoneID,
			ZoneName:     t.ZoneName,
			Action:       "create",
			Type:         in.Type,
			Name:         in.Name,
			AfterContent: in.Content,
			Proxied:      in.Proxied,
			TTL:          in.TTL,
		}
		if req.DryRun {
			item.Status = "planned"
			item.Message = "Will create record"
			out = append(out, item)
			continue
		}
		created, err := s.cfClient().CreateDNSRecord(ctx, creds, t.ZoneID, in)
		if err != nil {
			item.Status = "error"
			item.Message = err.Error()
		} else {
			item.Status = "ok"
			item.RecordID = created.ID
			item.Message = "Created"
		}
		out = append(out, item)
	}
	return out
}

func (s *Server) batchUpsertForZone(
	ctx context.Context,
	acc *store.CloudflareAccount,
	creds cloudflare.Credentials,
	t batchTarget,
	req *batchRequest,
) []batchResultItem {
	existing, err := s.cfClient().ListDNSRecords(ctx, creds, t.ZoneID)
	if err != nil {
		return []batchResultItem{{
			AccountID:   acc.PublicID,
			AccountName: acc.Name,
			ZoneID:      t.ZoneID,
			ZoneName:    t.ZoneName,
			Action:      "error",
			Status:      "error",
			Message:     "list records: " + err.Error(),
		}}
	}

	out := make([]batchResultItem, 0, len(req.Records))
	for _, spec := range req.Records {
		in := buildRecordInputForZone(spec, t.ZoneName)
		match := findUpsertMatch(existing, in)
		item := batchResultItem{
			AccountID:    acc.PublicID,
			AccountName:  acc.Name,
			ZoneID:       t.ZoneID,
			ZoneName:     t.ZoneName,
			Type:         in.Type,
			Name:         in.Name,
			AfterContent: in.Content,
			Proxied:      in.Proxied,
			TTL:          in.TTL,
		}

		if match == nil {
			item.Action = "create"
			if req.DryRun {
				item.Status = "planned"
				item.Message = "Will create record"
				out = append(out, item)
				continue
			}
			created, err := s.cfClient().CreateDNSRecord(ctx, creds, t.ZoneID, in)
			if err != nil {
				item.Status = "error"
				item.Message = err.Error()
			} else {
				item.Status = "ok"
				item.RecordID = created.ID
				item.Message = "Created"
				existing = append(existing, *created)
			}
			out = append(out, item)
			continue
		}

		item.RecordID = match.ID
		item.BeforeContent = match.Content
		if recordMatchesInput(*match, in) {
			item.Action = "skip"
			item.Status = "skipped"
			item.Message = "Already up to date"
			out = append(out, item)
			continue
		}

		item.Action = "update"
		if req.DryRun {
			item.Status = "planned"
			item.Message = "Will update existing record"
			out = append(out, item)
			continue
		}
		updated, err := s.cfClient().UpdateDNSRecord(ctx, creds, t.ZoneID, match.ID, in)
		if err != nil {
			item.Status = "error"
			item.Message = err.Error()
		} else {
			item.Status = "ok"
			item.Message = "Updated"
			for idx := range existing {
				if existing[idx].ID == match.ID {
					existing[idx] = *updated
					break
				}
			}
		}
		out = append(out, item)
	}
	return out
}

func (s *Server) batchFindReplaceForZone(
	ctx context.Context,
	acc *store.CloudflareAccount,
	creds cloudflare.Credentials,
	t batchTarget,
	req *batchRequest,
) []batchResultItem {
	existing, err := s.cfClient().ListDNSRecords(ctx, creds, t.ZoneID)
	if err != nil {
		return []batchResultItem{{
			AccountID:   acc.PublicID,
			AccountName: acc.Name,
			ZoneID:      t.ZoneID,
			ZoneName:    t.ZoneName,
			Action:      "error",
			Status:      "error",
			Message:     "list records: " + err.Error(),
		}}
	}

	out := []batchResultItem{}
	for _, rec := range existing {
		if !matchesFilter(rec, req.Filter, t.ZoneName) {
			continue
		}

		newContent := rec.Content
		if strings.TrimSpace(req.Replace.Content) != "" {
			expanded := cloudflare.ExpandTemplate(req.Replace.Content, t.ZoneName, rec.Type)
			if strings.ToLower(strings.TrimSpace(req.Replace.ReplaceMode)) == "substring" && req.Filter.Content != "" {
				newContent = strings.ReplaceAll(rec.Content, req.Filter.Content, expanded)
			} else {
				newContent = expanded
			}
		}

		newTTL := rec.TTL
		if req.Replace.TTL > 0 {
			newTTL = req.Replace.TTL
		}

		var newProxied *bool
		if req.Replace.Proxied != nil && cloudflare.IsProxyableType(rec.Type) {
			p := *req.Replace.Proxied
			newProxied = &p
			if p {
				newTTL = 1
			}
		} else if cloudflare.IsProxyableType(rec.Type) {
			p := rec.Proxied
			newProxied = &p
		}

		newComment := rec.Comment
		if req.Replace.Comment != nil {
			newComment = *req.Replace.Comment
		}

		in := cloudflare.DNSRecordInput{
			Type:     rec.Type,
			Name:     rec.Name,
			Content:  newContent,
			TTL:      newTTL,
			Proxied:  newProxied,
			Priority: rec.Priority,
			Comment:  &newComment,
		}

		item := batchResultItem{
			AccountID:     acc.PublicID,
			AccountName:   acc.Name,
			ZoneID:        t.ZoneID,
			ZoneName:      t.ZoneName,
			RecordID:      rec.ID,
			Type:          rec.Type,
			Name:          rec.Name,
			BeforeContent: rec.Content,
			AfterContent:  newContent,
			Proxied:       newProxied,
			TTL:           newTTL,
		}

		if recordMatchesInput(rec, in) {
			item.Action = "skip"
			item.Status = "skipped"
			item.Message = "No changes needed"
			out = append(out, item)
			continue
		}

		item.Action = "update"
		if req.DryRun {
			item.Status = "planned"
			item.Message = "Will update record"
			out = append(out, item)
			continue
		}
		if _, err := s.cfClient().UpdateDNSRecord(ctx, creds, t.ZoneID, rec.ID, in); err != nil {
			item.Status = "error"
			item.Message = err.Error()
		} else {
			item.Status = "ok"
			item.Message = "Updated"
		}
		out = append(out, item)
	}

	if len(out) == 0 {
		out = append(out, batchResultItem{
			AccountID:   acc.PublicID,
			AccountName: acc.Name,
			ZoneID:      t.ZoneID,
			ZoneName:    t.ZoneName,
			Action:      "skip",
			Status:      "skipped",
			Message:     "No matching records",
		})
	}
	return out
}

func (s *Server) batchSetProxyForZone(
	ctx context.Context,
	acc *store.CloudflareAccount,
	creds cloudflare.Credentials,
	t batchTarget,
	req *batchRequest,
) []batchResultItem {
	existing, err := s.cfClient().ListDNSRecords(ctx, creds, t.ZoneID)
	if err != nil {
		return []batchResultItem{{
			AccountID:   acc.PublicID,
			AccountName: acc.Name,
			ZoneID:      t.ZoneID,
			ZoneName:    t.ZoneName,
			Action:      "error",
			Status:      "error",
			Message:     "list records: " + err.Error(),
		}}
	}

	targetProxied := *req.Replace.Proxied
	out := []batchResultItem{}
	for _, rec := range existing {
		if !cloudflare.IsProxyableType(rec.Type) {
			continue
		}
		if !matchesFilter(rec, req.Filter, t.ZoneName) {
			continue
		}
		p := targetProxied
		item := batchResultItem{
			AccountID:     acc.PublicID,
			AccountName:   acc.Name,
			ZoneID:        t.ZoneID,
			ZoneName:      t.ZoneName,
			RecordID:      rec.ID,
			Type:          rec.Type,
			Name:          rec.Name,
			BeforeContent: rec.Content,
			AfterContent:  rec.Content,
			Proxied:       &p,
			TTL:           rec.TTL,
		}
		if rec.Proxied == targetProxied {
			item.Action = "skip"
			item.Status = "skipped"
			item.Message = "Already in target proxy state"
			out = append(out, item)
			continue
		}
		in := cloudflare.DNSRecordInput{
			Type:    rec.Type,
			Name:    rec.Name,
			Content: rec.Content,
			TTL:     rec.TTL,
			Proxied: &p,
		}
		if targetProxied {
			in.TTL = 1
			item.TTL = 1
		}
		item.Action = "update"
		if req.DryRun {
			item.Status = "planned"
			if targetProxied {
				item.Message = "Will enable proxy"
			} else {
				item.Message = "Will set DNS only"
			}
			out = append(out, item)
			continue
		}
		if _, err := s.cfClient().UpdateDNSRecord(ctx, creds, t.ZoneID, rec.ID, in); err != nil {
			item.Status = "error"
			item.Message = err.Error()
		} else {
			item.Status = "ok"
			if targetProxied {
				item.Message = "Proxied enabled"
			} else {
				item.Message = "Set to DNS only"
			}
		}
		out = append(out, item)
	}

	if len(out) == 0 {
		out = append(out, batchResultItem{
			AccountID:   acc.PublicID,
			AccountName: acc.Name,
			ZoneID:      t.ZoneID,
			ZoneName:    t.ZoneName,
			Action:      "skip",
			Status:      "skipped",
			Message:     "No matching proxyable records",
		})
	}
	return out
}

func (s *Server) batchDeleteForZone(
	ctx context.Context,
	acc *store.CloudflareAccount,
	creds cloudflare.Credentials,
	t batchTarget,
	req *batchRequest,
) []batchResultItem {
	existing, err := s.cfClient().ListDNSRecords(ctx, creds, t.ZoneID)
	if err != nil {
		return []batchResultItem{{
			AccountID:   acc.PublicID,
			AccountName: acc.Name,
			ZoneID:      t.ZoneID,
			ZoneName:    t.ZoneName,
			Action:      "error",
			Status:      "error",
			Message:     "list records: " + err.Error(),
		}}
	}

	out := []batchResultItem{}
	for _, rec := range existing {
		if !matchesFilter(rec, req.Filter, t.ZoneName) {
			continue
		}
		item := batchResultItem{
			AccountID:     acc.PublicID,
			AccountName:   acc.Name,
			ZoneID:        t.ZoneID,
			ZoneName:      t.ZoneName,
			Action:        "delete",
			RecordID:      rec.ID,
			Type:          rec.Type,
			Name:          rec.Name,
			BeforeContent: rec.Content,
			TTL:           rec.TTL,
		}
		if req.DryRun {
			item.Status = "planned"
			item.Message = "Will delete record"
			out = append(out, item)
			continue
		}
		if err := s.cfClient().DeleteDNSRecord(ctx, creds, t.ZoneID, rec.ID); err != nil {
			item.Status = "error"
			item.Message = err.Error()
		} else {
			item.Status = "ok"
			item.Message = "Deleted"
		}
		out = append(out, item)
	}

	if len(out) == 0 {
		out = append(out, batchResultItem{
			AccountID:   acc.PublicID,
			AccountName: acc.Name,
			ZoneID:      t.ZoneID,
			ZoneName:    t.ZoneName,
			Action:      "skip",
			Status:      "skipped",
			Message:     "No matching records",
		})
	}
	return out
}

func buildRecordInputForZone(spec batchRecordSpec, zoneName string) cloudflare.DNSRecordInput {
	recType := cloudflare.NormalizeRecordType(spec.Type)
	ttl := spec.TTL
	if ttl == 0 {
		ttl = 1
	}
	var proxied *bool
	if cloudflare.IsProxyableType(recType) {
		p := false
		if spec.Proxied != nil {
			p = *spec.Proxied
		}
		proxied = &p
		if p {
			ttl = 1
		}
	}
	return cloudflare.DNSRecordInput{
		Type:     recType,
		Name:     cloudflare.ExpandRecordName(spec.Name, zoneName),
		Content:  cloudflare.ExpandTemplate(spec.Content, zoneName, recType),
		TTL:      ttl,
		Proxied:  proxied,
		Priority: spec.Priority,
		Comment:  spec.Comment,
	}
}

// findUpsertMatch looks for an existing record to update during upsert.
// Multi-value types (TXT, MX, NS, etc.) match only identical content so sibling records are never clobbered.
func findUpsertMatch(existing []cloudflare.DNSRecord, in cloudflare.DNSRecordInput) *cloudflare.DNSRecord {
	var firstSameName *cloudflare.DNSRecord
	for i := range existing {
		rec := &existing[i]
		if !strings.EqualFold(rec.Type, in.Type) {
			continue
		}
		if !strings.EqualFold(strings.TrimSuffix(rec.Name, "."), strings.TrimSuffix(in.Name, ".")) {
			continue
		}
		if strings.EqualFold(strings.TrimSpace(rec.Content), strings.TrimSpace(in.Content)) {
			return rec
		}
		if firstSameName == nil {
			firstSameName = rec
		}
	}
	if cloudflare.IsProxyableType(in.Type) {
		return firstSameName
	}
	return nil
}

func recordMatchesInput(rec cloudflare.DNSRecord, in cloudflare.DNSRecordInput) bool {
	if !strings.EqualFold(rec.Type, in.Type) {
		return false
	}
	if !strings.EqualFold(strings.TrimSuffix(rec.Name, "."), strings.TrimSuffix(in.Name, ".")) {
		return false
	}
	if strings.TrimSpace(rec.Content) != strings.TrimSpace(in.Content) {
		return false
	}
	if in.Proxied != nil && cloudflare.IsProxyableType(rec.Type) && rec.Proxied != *in.Proxied {
		return false
	}
	wantProxied := rec.Proxied
	if in.Proxied != nil && cloudflare.IsProxyableType(rec.Type) {
		wantProxied = *in.Proxied
	}
	if !wantProxied && in.TTL > 0 && rec.TTL != in.TTL {
		return false
	}
	if in.Priority != nil && (rec.Priority == nil || *rec.Priority != *in.Priority) {
		return false
	}
	if in.Comment != nil && rec.Comment != *in.Comment {
		return false
	}
	return true
}

func matchesFilter(rec cloudflare.DNSRecord, f batchFilter, zoneName string) bool {
	if t := cloudflare.NormalizeRecordType(f.Type); t != "" && !strings.EqualFold(rec.Type, t) {
		return false
	}
	if n := strings.TrimSpace(f.Name); n != "" {
		want := cloudflare.ExpandRecordName(n, zoneName)
		if !strings.EqualFold(strings.TrimSuffix(rec.Name, "."), want) {
			return false
		}
	}
	if c := strings.TrimSpace(f.Content); c != "" {
		want := cloudflare.ExpandTemplate(c, zoneName, rec.Type)
		mode := strings.ToLower(strings.TrimSpace(f.ContentMatch))
		if mode == "contains" {
			if !strings.Contains(strings.ToLower(rec.Content), strings.ToLower(want)) {
				return false
			}
		} else {
			if !strings.EqualFold(strings.TrimSpace(rec.Content), strings.TrimSpace(want)) {
				return false
			}
		}
	}
	return true
}

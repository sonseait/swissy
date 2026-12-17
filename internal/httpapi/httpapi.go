// Package httpapi wires HTTP handlers to the store, hub, and S3 client.
package httpapi

import (
	"encoding/json"
	"net/http"

	"swissy/internal/cloudflare"
	"swissy/internal/hub"
	"swissy/internal/s3"
	"swissy/internal/store"
	"swissy/internal/web"
)

type Server struct {
	Store      *store.Store
	Hub        *hub.Hub
	WebhookHub *hub.WebhookHub
	S3         *s3.Client
	Cloudflare *cloudflare.Client
}

// Handler builds the http.Handler serving both the embedded UI and the JSON API.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(web.FS())))

	mux.HandleFunc("/api/totps", s.handleTOTPs)
	mux.HandleFunc("/api/totps/", s.handleTOTPByID)

	mux.HandleFunc("/api/logins", s.handleLogins)
	mux.HandleFunc("/api/logins/", s.handleLoginsPath)

	mux.HandleFunc("/api/domains", s.handleDomains)
	mux.HandleFunc("/api/domains/", s.handleDomainByID)
	mux.HandleFunc("/api/mailboxes", s.handleMailboxes)
	mux.HandleFunc("/api/mailboxes/", s.handleMailboxesPath)
	mux.HandleFunc("/api/mail/stream", s.handleMailStream)
	mux.HandleFunc("/api/mail/", s.handleMailContent)

	mux.HandleFunc("/api/webhooks", s.handleWebhooks)
	mux.HandleFunc("/api/webhooks/", s.handleWebhooksPath)
	mux.HandleFunc("/hook/", s.handleHookInbound)

	mux.HandleFunc("/api/pastes", s.handlePastes)
	mux.HandleFunc("/api/pastes/", s.handlePastesPath)
	mux.HandleFunc("/p/", s.handlePasteRaw)

	mux.HandleFunc("/api/qr", s.handleQR)

	mux.HandleFunc("/api/cloudflare/accounts", s.handleCloudflareAccounts)
	mux.HandleFunc("/api/cloudflare/accounts/", s.handleCloudflareAccountsPath)
	mux.HandleFunc("/api/cloudflare/zones", s.handleCloudflareZones)
	mux.HandleFunc("/api/cloudflare/batch", s.handleCloudflareBatch)

	return mux
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

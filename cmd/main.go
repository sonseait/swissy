package main

import (
	"log"
	"net/http"
	"time"

	"swissy/internal/cloudflare"
	"swissy/internal/config"
	"swissy/internal/httpapi"
	"swissy/internal/hub"
	"swissy/internal/s3"
	"swissy/internal/smtpsrv"
	"swissy/internal/store"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}

	st, err := store.Open(cfg.DBPath)
	if err != nil {
		log.Fatalf("open db: %v", err)
	}
	defer st.Close()

	s3c, err := s3.New(cfg.S3)
	if err != nil {
		log.Printf("S3 disabled: %v", err)
	}

	h := hub.New()
	wh := hub.NewWebhookHub()

	smtpServer := &smtpsrv.Server{
		Addr:   cfg.SMTPAddr,
		Domain: cfg.SMTPHostname,
		Store:  st,
		S3:     s3c,
		Hub:    h,
	}
	go smtpServer.ListenAndServe()

	// Periodically purge expired pastes.
	go func() {
		t := time.NewTicker(10 * time.Minute)
		defer t.Stop()
		for range t.C {
			if err := st.DeleteExpiredPastes(); err != nil {
				log.Printf("paste gc: %v", err)
			}
		}
	}()

	api := &httpapi.Server{
		Store:      st,
		Hub:        h,
		WebhookHub: wh,
		S3:         s3c,
		Cloudflare: cloudflare.NewClient(),
	}
	log.Printf("http listening on %s", cfg.HTTPAddr)
	log.Fatal(http.ListenAndServe(cfg.HTTPAddr, api.Handler()))
}

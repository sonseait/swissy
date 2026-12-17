package httpapi

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"swissy/internal/otp"
)

func (s *Server) handleTOTPs(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		entries, err := s.Store.ListTOTPs()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, entries)
	case http.MethodPost:
		s.createOrBumpTOTP(w, r)
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handleTOTPByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/totps/")
	if id == "" {
		http.Error(w, "id required", http.StatusBadRequest)
		return
	}

	switch r.Method {
	case http.MethodPatch, http.MethodPut:
		var in struct {
			Name     *string `json:"name"`
			Remember *string `json:"remember"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&in); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if in.Name != nil {
			trimmed := strings.TrimSpace(*in.Name)
			in.Name = &trimmed
		}
		if in.Remember != nil {
			trimmed := strings.TrimSpace(*in.Remember)
			in.Remember = &trimmed
		}
		updated, err := s.Store.UpdateTOTP(id, in.Name, in.Remember)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				http.Error(w, "not found", http.StatusNotFound)
				return
			}
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, updated)
	case http.MethodDelete:
		if err := s.Store.DeleteTOTP(id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) createOrBumpTOTP(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name     string  `json:"name"`
		Remember *string `json:"remember"`
		Secret   string  `json:"secret"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&in); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	name := strings.TrimSpace(in.Name)
	secret, parsedName, err := otp.ParseSecret(in.Secret)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if name == "" {
		name = parsedName
	}
	if in.Remember != nil {
		trimmed := strings.TrimSpace(*in.Remember)
		in.Remember = &trimmed
	}
	if _, err := s.Store.UpsertTOTP(name, in.Remember, secret); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	entries, err := s.Store.ListTOTPs()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, entries)
}

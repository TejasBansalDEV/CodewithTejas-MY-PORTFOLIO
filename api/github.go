// Package handler is a small Go service that runs beside the site on Vercel.
//
//	GET /api/github?user=name        every public repository
//	GET /api/github?repo=name/repo   one repository with its README
package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"time"

	"codewithtejas/pkg/desklock"
	"codewithtejas/pkg/ghsync"
)

// Handler answers the studio. Nobody else gets in.
func Handler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	reply := func(status int, body any) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(body)
	}
	fail := func(status int, why string) { reply(status, map[string]string{"error": why}) }
	if r.Method != http.MethodGet {
		fail(http.StatusMethodNotAllowed, "Only GET works here")
		return
	}
	if !desklock.SignedIn(r) {
		fail(http.StatusUnauthorized, "Please sign in again")
		return
	}
	ctx, stop := context.WithTimeout(r.Context(), 9*time.Second)
	defer stop()
	base := os.Getenv("GITHUB_API_URL") // set only to test against a stand-in
	if base == "" {
		base = "https://api.github.com"
	}
	gh := ghsync.Client{Base: base, Token: os.Getenv("GITHUB_TOKEN"), HTTP: http.DefaultClient}

	var out any
	var err error
	if full := r.URL.Query().Get("repo"); full != "" {
		var repo ghsync.Repo
		var readme string
		repo, readme, err = gh.One(ctx, full)
		out = map[string]any{"repo": repo, "readme": readme}
	} else {
		var repos []ghsync.Repo
		repos, err = gh.All(ctx, r.URL.Query().Get("user"))
		out = map[string]any{"repos": repos}
	}
	switch {
	case errors.Is(err, ghsync.ErrNotFound):
		fail(http.StatusNotFound, err.Error())
	case errors.Is(err, ghsync.ErrLimit):
		fail(http.StatusTooManyRequests, err.Error())
	case err != nil:
		fail(http.StatusBadGateway, err.Error())
	default:
		reply(http.StatusOK, out)
	}
}

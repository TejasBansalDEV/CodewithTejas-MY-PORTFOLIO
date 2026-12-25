package ghsync

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func fake(t *testing.T) *Client {
	mux := http.NewServeMux()
	mux.HandleFunc("/users/me/repos", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `[{"name":"old","full_name":"me/old","language":"C","homepage":"javascript:alert(1)","pushed_at":"2025"},
			{"name":"new","full_name":"me/new","language":"Go","homepage":"https://x.dev","pushed_at":"2026"},
			{"name":"flaky","full_name":"me/flaky","language":"Rust","pushed_at":"2024"},
			{"name":"secret","full_name":"me/secret","private":true,"pushed_at":"2027"}]`)
	})
	mux.HandleFunc("/repos/me/old/languages", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, `{"C":90,"Shell":10}`) })
	mux.HandleFunc("/repos/me/new/languages", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, `{"Go":5}`) })
	mux.HandleFunc("/repos/me/flaky/languages", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(500) })
	mux.HandleFunc("/repos/me/new", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, `{"name":"new","full_name":"me/new"}`) })
	mux.HandleFunc("/repos/me/new/readme", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintf(w, `{"content":%q}`, base64.StdEncoding.EncodeToString([]byte("# Hello"))+"\n")
	})
	mux.HandleFunc("/repos/me/secret", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, `{"name":"secret","private":true}`) })
	mux.HandleFunc("/users/busy/repos", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-RateLimit-Remaining", "0")
		w.WriteHeader(403)
	})
	s := httptest.NewServer(mux)
	t.Cleanup(s.Close)
	return &Client{Base: s.URL, HTTP: s.Client()}
}

func TestAll(t *testing.T) {
	repos, err := fake(t).All(context.Background(), "me")
	if err != nil || len(repos) != 3 {
		t.Fatalf("want 3 public repos, got %d, %v", len(repos), err)
	}
	if repos[0].Name != "new" || repos[1].Languages["Shell"] != 10 {
		t.Errorf("wrong order or languages: %+v", repos)
	}
	if repos[1].Homepage != "" || repos[0].Homepage != "https://x.dev" {
		t.Error("only web addresses may be homepages")
	}
	if repos[2].Languages["Rust"] != 1 {
		t.Error("a failed language request should fall back to the main language")
	}
}

func TestOneAndErrors(t *testing.T) {
	c := fake(t)
	if _, readme, err := c.One(context.Background(), "me/new"); err != nil || !strings.Contains(readme, "Hello") {
		t.Errorf("readme %q, %v", readme, err)
	}
	for _, bad := range []string{"me/secret", "me/none", "../../user", "me/..", "me"} {
		if _, _, err := c.One(context.Background(), bad); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s should not be found, got %v", bad, err)
		}
	}
	if _, err := c.All(context.Background(), "busy"); !errors.Is(err, ErrLimit) {
		t.Errorf("want ErrLimit, got %v", err)
	}
}

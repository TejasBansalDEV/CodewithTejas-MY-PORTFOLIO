// Package desklock checks the studio's login cookie. It derives the same key
// as lib/secret.ts, so one password protects every service.
package desklock

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

func key(env func(string) string) []byte {
	password := env("ADMIN_PASSWORD")
	if password == "" {
		return nil
	}
	for _, name := range []string{"SESSION_SECRET", "DBBYTE_API_KEY", "FIREBASE_SERVICE_ACCOUNT", "DATABASE_URL", "POSTGRES_URL"} {
		if secret := env(name); secret != "" {
			sum := sha256.Sum256([]byte("desk\n" + secret + "\n" + password))
			return sum[:]
		}
	}
	if env("VERCEL") == "" { // on a laptop, before any database is connected
		sum := sha256.Sum256([]byte("desk\nlocal-only\n" + password))
		return sum[:]
	}
	return nil
}

// Valid reports whether token is a live admin token.
func Valid(token string, env func(string) string, now time.Time) bool {
	k := key(env)
	parts := strings.Split(token, ".")
	if k == nil || len(parts) != 3 || parts[0] != "admin" {
		return false
	}
	exp, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil || exp <= now.Unix() {
		return false
	}
	mac := hmac.New(sha256.New, k)
	mac.Write([]byte(parts[0] + "." + parts[1]))
	return hmac.Equal([]byte(hex.EncodeToString(mac.Sum(nil))), []byte(parts[2]))
}

// SignedIn reports whether the request carries a valid studio cookie.
func SignedIn(r *http.Request) bool {
	c, err := r.Cookie("desk_session")
	return err == nil && Valid(c.Value, os.Getenv, time.Now())
}

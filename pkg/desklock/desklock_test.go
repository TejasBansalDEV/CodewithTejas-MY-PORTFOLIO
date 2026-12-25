package desklock

import (
	"testing"
	"time"
)

// This token was made by lib/secret.ts, which keeps the two in step.
const fromTypeScript = "admin.4102444800.50da787d8775d43c194c782c2b45258d3d89afda7696a8fd5ceae2054839cbba"

func TestMatchesTypeScript(t *testing.T) {
	env := func(k string) string {
		return map[string]string{"ADMIN_PASSWORD": "correct horse", "SESSION_SECRET": "battery"}[k]
	}
	now := time.Unix(1_800_000_000, 0)
	if !Valid(fromTypeScript, env, now) {
		t.Fatal("a token from the site should be accepted")
	}
	if Valid(fromTypeScript, env, time.Unix(4_102_444_801, 0)) {
		t.Error("expired tokens must fail")
	}
	if Valid("device"+fromTypeScript[5:], env, now) || Valid("", env, now) || Valid("admin.9.", env, now) {
		t.Error("anything else must fail")
	}
	if Valid(fromTypeScript, func(string) string { return "" }, now) {
		t.Error("no password means no entry")
	}
}

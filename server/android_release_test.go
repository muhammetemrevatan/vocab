package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

func TestAndroidPrivateRelease(t *testing.T) {
	f := newRouteFixture(t)
	release, err := loadAndroidRelease("../android-release")
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"latest", "apk"} {
		path := "/api/wordbox/android/" + name
		requireStatus(t, f.request(t, "GET", path, "", nil), http.StatusUnauthorized)
		r := f.request(t, "GET", path, f.ownerToken, nil)
		requireStatus(t, r, http.StatusOK)
		if r.Header().Get("Cache-Control") != "private, no-store" || r.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Fatal("unsafe download headers")
		}
		if name == "latest" {
			if !bytes.Equal(r.Body.Bytes(), release.manifest) || !json.Valid(r.Body.Bytes()) {
				t.Fatal("incorrect manifest")
			}
		} else if !bytes.Equal(r.Body.Bytes(), release.apk) || r.Header().Get("Content-Type") != androidMIME {
			t.Fatal("incorrect apk")
		}
	}
	f.owner.Set("status", "pending")
	if err := f.app.Save(f.owner); err != nil {
		t.Fatal(err)
	}
	r := f.request(t, "GET", "/api/wordbox/android/apk", f.ownerToken, nil)
	if r.Code != 403 && r.Code != 401 {
		t.Fatalf("unapproved account %d", r.Code)
	}
}

func TestAndroidRejectsModifiedRelease(t *testing.T) {
	dir := t.TempDir()
	if _, err := loadAndroidRelease(dir); err == nil {
		t.Fatal("missing accepted")
	}
	release, err := loadAndroidRelease("../android-release")
	if err != nil {
		t.Fatal(err)
	}
	write := func(name string, b []byte) {
		if err := os.WriteFile(filepath.Join(dir, name), b, 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("Vocab.apk", release.apk)
	var doc map[string][]byte
	for _, field := range []string{"certificate", "payload", "signature"} {
		if err := json.Unmarshal(release.manifest, &doc); err != nil {
			t.Fatal(err)
		}
		doc[field][0] ^= 1
		bad, _ := json.Marshal(doc)
		write("latest.json", bad)
		if _, err := loadAndroidRelease(dir); err == nil {
			t.Fatalf("%s tampering accepted", field)
		}
	}
	write("latest.json", release.manifest)
	release.apk[len(release.apk)-1] ^= 1
	write("Vocab.apk", release.apk)
	if _, err := loadAndroidRelease(dir); err == nil {
		t.Fatal("tampered APK accepted")
	}
}

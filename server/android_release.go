package main

import (
	"bytes"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"

	"github.com/pocketbase/pocketbase/core"
)

const androidCertSHA256 = "9a438c201636f1b0b55c006ef85f7e85d18d30b9d37b1c9383a63d2df077e007"
const androidMIME = "application/vnd.android.package-archive"

type androidRelease struct {
	manifest, apk []byte
	version       string
}

func readReleaseFile(path string, max int64) ([]byte, error) {
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() < 1 || info.Size() > max {
		return nil, errors.New("missing or invalid Android release file")
	}
	return os.ReadFile(path)
}

// Keep an immutable, verified pair so that both routes serve the same build.
// Release files ship outside pb_public and the PocketBase data volume.
func loadAndroidRelease(dir string) (*androidRelease, error) {
	envelope, err := readReleaseFile(filepath.Join(dir, "latest.json"), 16384)
	if err != nil {
		return nil, err
	}
	var signed struct{ Payload, Signature, Certificate []byte }
	if err := json.Unmarshal(envelope, &signed); err != nil {
		return nil, err
	}
	if fmt.Sprintf("%x", sha256.Sum256(signed.Certificate)) != androidCertSHA256 {
		return nil, errors.New("unexpected Android certificate")
	}
	cert, err := x509.ParseCertificate(signed.Certificate)
	if err != nil {
		return nil, err
	}
	key, ok := cert.PublicKey.(*rsa.PublicKey)
	digest := sha256.Sum256(signed.Payload)
	if !ok || rsa.VerifyPKCS1v15(key, crypto.SHA256, digest[:], signed.Signature) != nil {
		return nil, errors.New("invalid Android release signature")
	}
	var meta struct {
		Schema, Code, Bytes  int
		App, Version, SHA256 string
	}
	if err := json.Unmarshal(signed.Payload, &meta); err != nil {
		return nil, err
	}
	if meta.Schema != 1 || meta.App != "com.muhammetemrevatan.vocab" || meta.Code < 1 ||
		!regexp.MustCompile(`^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$`).MatchString(meta.Version) {
		return nil, errors.New("invalid Android release")
	}
	apk, err := readReleaseFile(filepath.Join(dir, "Vocab.apk"), 64<<20)
	if err != nil {
		return nil, err
	}
	hash := sha256.Sum256(apk)
	if meta.Bytes != len(apk) || meta.SHA256 != hex.EncodeToString(hash[:]) {
		return nil, errors.New("Android package does not match signed metadata")
	}
	return &androidRelease{envelope, apk, meta.Version}, nil
}

var currentAndroidRelease = sync.OnceValues(func() (*androidRelease, error) {
	return loadAndroidRelease("../android-release")
})

func serveAndroid(archive bool) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		rel, err := currentAndroidRelease()
		if err != nil {
			return e.NotFoundError("Android release unavailable.", nil)
		}
		h := e.Response.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Cache-Control", "private, no-store")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		if !archive {
			h.Set("Content-Type", "application/json")
			_, err = e.Response.Write(rel.manifest)
			return err
		}
		h.Set("Content-Type", androidMIME)
		h.Set("Content-Disposition", `attachment; filename="Vocab-`+rel.version+`.apk"`)
		http.ServeContent(e.Response, e.Request, "Vocab.apk", time.Time{}, bytes.NewReader(rel.apk))
		return nil
	}
}

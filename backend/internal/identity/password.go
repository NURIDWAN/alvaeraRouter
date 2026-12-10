package identity

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"strings"

	"golang.org/x/crypto/argon2"
)

const (
	argonMemory      = 19 * 1024 // KiB
	argonIterations  = 2
	argonParallelism = 1
	hashPrefix       = "$argon2id$v=19$m=19456,t=2,p=1$"
	saltSize         = 16
	digestSize       = 32
)

var hashEncoding = base64.RawStdEncoding

func hashPassword(password string) string {
	// Salt acak membuat dua password yang sama menghasilkan hash berbeda.
	salt := make([]byte, saltSize)
	rand.Read(salt)
	digest := argon2.IDKey([]byte(password), salt, argonIterations, argonMemory, argonParallelism, digestSize)
	return hashPrefix + hashEncoding.EncodeToString(salt) + "$" + hashEncoding.EncodeToString(digest)
}

func verifyPassword(password, encoded string) bool {
	// Gunakan parameter yang didukung agar hash rusak tidak menentukan beban CPU/memori.
	remainder, ok := strings.CutPrefix(encoded, hashPrefix)
	if !ok {
		return false
	}
	saltText, digestText, ok := strings.Cut(remainder, "$")
	if !ok {
		return false
	}
	salt, saltErr := hashEncoding.DecodeString(saltText)
	digest, digestErr := hashEncoding.DecodeString(digestText)
	if saltErr != nil || digestErr != nil || len(salt) != saltSize || len(digest) != digestSize {
		return false
	}
	actual := argon2.IDKey([]byte(password), salt, argonIterations, argonMemory, argonParallelism, digestSize)
	return subtle.ConstantTimeCompare(actual, digest) == 1
}

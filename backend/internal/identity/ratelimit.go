package identity

import (
	"context"
	"crypto/sha256"
	"encoding/hex"

	"github.com/redis/go-redis/v9"
)

type RateLimiter struct {
	Client *redis.Client
}

// Redis menjalankan increment dan expiry sebagai satu operasi sehingga counter
// selalu punya TTL walaupun aplikasi berhenti di tengah permintaan.
var limitScript = redis.NewScript(`
	local count = redis.call('INCR', KEYS[1])
	if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
	if count <= tonumber(ARGV[1]) then return 0 end
	local ttl = redis.call('TTL', KEYS[1])
	return math.max(ttl, 1)
`)

func (l RateLimiter) RetryAfter(ctx context.Context, scope, identifier string, limit int) (int, error) {
	value := sha256.Sum256([]byte(identifier))
	key := "alvaerarouter:auth:" + scope + ":" + hex.EncodeToString(value[:])
	return limitScript.Run(ctx, l.Client, []string{key}, limit).Int()
}

package httpapi

import (
	"encoding/base64"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

var idPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
var retryKeyPattern = regexp.MustCompile(`^[a-zA-Z0-9._-]{1,128}$`)

func ValidID(value string) bool       { return idPattern.MatchString(value) }
func ValidRetryKey(value string) bool { return retryKeyPattern.MatchString(value) }

func Page(c *gin.Context) (int, time.Time, string, bool) {
	var zero time.Time
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "20"))
	if err != nil || limit < 1 || limit > 100 {
		Error(c, http.StatusBadRequest, "invalid_limit", "Limit harus antara 1 dan 100.")
		return 0, zero, "", false
	}
	value, present := c.GetQuery("cursor")
	if !present {
		return limit, zero, "", true
	}
	if len(value) <= 128 {
		raw, err := base64.RawURLEncoding.DecodeString(value)
		date, id, ok := strings.Cut(string(raw), "|")
		if err == nil && ok && ValidID(id) {
			before, err := time.Parse(time.RFC3339Nano, date)
			if err == nil {
				return limit, before, id, true
			}
		}
	}
	Error(c, http.StatusBadRequest, "invalid_cursor", "Cursor tidak valid.")
	return 0, zero, "", false
}

func Cursor(date time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(date.UTC().Format(time.RFC3339Nano) + "|" + id))
}

func List[T any](c *gin.Context, data []T, limit int, position func(T) (time.Time, string)) {
	var next *string
	if len(data) > limit {
		data = data[:limit]
		date, id := position(data[limit-1])
		value := Cursor(date, id)
		next = &value
	}
	c.JSON(http.StatusOK, gin.H{"data": data, "next_cursor": next})
}

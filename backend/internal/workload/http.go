package workload

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"alvaerarouter/backend/internal/httpapi"
	"alvaerarouter/backend/internal/identity"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type HTTP struct {
	Service Service
	Auth    identity.HTTP
}

func (h HTTP) Mount(r *gin.RouterGroup) {
	read, write := h.Auth.Customer(false), h.Auth.Customer(true)
	limit := h.Auth.LimitActor("container-mutation", 10)
	r.GET("/container-templates", read, h.templates)
	r.GET("/containers", read, h.list)
	r.GET("/containers/:id", read, h.detail)
	r.GET("/container-operations/:id", read, h.operation)
	r.GET("/containers/:id/logs", read, h.Auth.LimitActor("container-logs", 30), h.logs)
	r.POST("/containers", write, limit, h.deploy)
	r.POST("/containers/:id/actions", write, limit, h.change)
	r.DELETE("/containers/:id", write, limit, h.remove)
}

func (h HTTP) templates(c *gin.Context) {
	items := []Template{}
	if h.Service.Enabled {
		c.Header("X-Alvaera-Container-Mode", "stub")
		items = append(items, demoTemplate)
	}
	c.JSON(200, gin.H{"data": items})
}

func (h HTTP) db(c *gin.Context) (*gorm.DB, context.CancelFunc) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 4*time.Second)
	return h.Service.DB.WithContext(ctx), cancel
}

func (h HTTP) list(c *gin.Context) {
	limit, date, id, ok := httpapi.Page(c)
	if !ok {
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	rows := make([]Container, 0)
	query := db.Table("containers").Select(containerFields).Where("user_id=? AND state<>'deleted'", identity.ActorID(c))
	if id != "" {
		query = query.Where("(created_at,id)<(?,?)", date, id)
	}
	if err := query.Order("created_at DESC,id DESC").Limit(limit + 1).Find(&rows).Error; err != nil {
		workloadError(c, err)
		return
	}
	httpapi.List(c, rows, limit, func(row Container) (time.Time, string) { return row.CreatedAt, row.ID })
}

func owned(c *gin.Context, db *gorm.DB, table string, target any) error {
	id := c.Param("id")
	if !httpapi.ValidID(id) {
		return gorm.ErrRecordNotFound
	}
	return db.Table(table).Take(target, "user_id=? AND id=?", identity.ActorID(c), id).Error
}

func (h HTTP) detail(c *gin.Context) {
	db, cancel := h.db(c)
	defer cancel()
	var row Container
	if err := owned(c, db.Select(containerFields), "containers", &row); err != nil {
		workloadError(c, err)
		return
	}
	c.JSON(200, gin.H{"data": row})
}

func (h HTTP) operation(c *gin.Context) {
	db, cancel := h.db(c)
	defer cancel()
	var row Operation
	if err := owned(c, db, "container_operations", &row); err != nil {
		workloadError(c, err)
		return
	}
	c.JSON(200, gin.H{"data": row})
}

func (h HTTP) logs(c *gin.Context) {
	if !h.Service.Enabled {
		httpapi.Error(c, 503, "container_disabled", "Runtime container belum aktif.")
		return
	}
	tail, err := strconv.Atoi(c.DefaultQuery("tail", "100"))
	if err != nil || tail < 1 || tail > 200 {
		httpapi.Error(c, 400, "invalid_tail", "Jumlah baris harus antara 1 dan 200.")
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	var row Container
	if err := owned(c, db, "containers", &row); err != nil {
		workloadError(c, err)
		return
	}
	if row.State != "running" && row.State != "stopped" {
		workloadError(c, errConflict)
		return
	}
	var actions []string
	if err := db.Table("container_operations").Where("container_id=? AND user_id=? AND status='succeeded'", row.ID, identity.ActorID(c)).
		Order("updated_at DESC,id DESC").Limit(tail+1).Pluck("action", &actions).Error; err != nil {
		workloadError(c, err)
		return
	}
	truncated := len(actions) > tail
	if truncated {
		actions = actions[:tail]
	}
	lines := make([]string, 0, len(actions))
	for i := len(actions) - 1; i >= 0; i-- {
		lines = append(lines, "[simulasi] "+actions[i]+" selesai")
	}
	c.JSON(200, gin.H{"data": gin.H{"text": strings.Join(lines, "\n"), "truncated": truncated}})
}

func (h HTTP) deploy(c *gin.Context) {
	var input struct {
		Name       string `json:"name"`
		TemplateID string `json:"template_id"`
	}
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	name := strings.TrimSpace(input.Name)
	if name == "" || utf8.RuneCountInString(name) > 64 || strings.ContainsRune(name, 0) || input.TemplateID != demoTemplate.ID {
		httpapi.Error(c, 422, "invalid_template_or_name", "Pilih template dan isi nama 1–64 karakter.")
		return
	}
	h.submit(c, command{Action: "deploy", Name: name, TemplateID: input.TemplateID})
}

func (h HTTP) change(c *gin.Context) {
	var input struct {
		Action string `json:"action"`
	}
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	switch input.Action {
	case "start", "stop", "restart":
	default:
		httpapi.Error(c, 422, "invalid_action", "Aksi container tidak dikenal.")
		return
	}
	h.submit(c, command{Action: input.Action, ContainerID: c.Param("id")})
}

func (h HTTP) remove(c *gin.Context) {
	h.submit(c, command{Action: "delete", ContainerID: c.Param("id")})
}

func (h HTTP) submit(c *gin.Context, cmd command) {
	if !h.Service.Enabled {
		httpapi.Error(c, 503, "container_disabled", "Runtime container belum aktif.")
		return
	}
	if cmd.Action != "deploy" && !httpapi.ValidID(cmd.ContainerID) {
		workloadError(c, gorm.ErrRecordNotFound)
		return
	}
	key := c.GetHeader("Idempotency-Key")
	if !httpapi.ValidRetryKey(key) {
		httpapi.Error(c, 422, "invalid_idempotency_key", "Sertakan Idempotency-Key yang valid.")
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 4*time.Second)
	defer cancel()
	op, err := h.Service.request(ctx, identity.ActorID(c), key, cmd)
	if err != nil {
		workloadError(c, err)
		return
	}
	status := http.StatusOK
	if op.Status == "queued" || op.Status == "running" {
		status = http.StatusAccepted
	}
	c.Header("Location", "/api/v1/container-operations/"+op.ID)
	c.JSON(status, gin.H{"data": op})
}

func workloadError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, gorm.ErrRecordNotFound):
		httpapi.Error(c, 404, "not_found", "Data tidak ditemukan.")
	case errors.Is(err, errQuota):
		httpapi.Error(c, 409, "container_quota_exceeded", "Kuota container sudah penuh.")
	case errors.Is(err, errConflict):
		httpapi.Error(c, 409, "container_conflict", "Kunci atau status container tidak mengizinkan operasi.")
	default:
		httpapi.Error(c, 503, "container_unavailable", "Layanan container sedang tidak tersedia.")
	}
}

package workload

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Template struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	CPUMillis int    `json:"cpu_millis"`
	MemoryMiB int    `json:"memory_mib"`
	PIDsLimit int    `json:"pids_limit"`
}

var demoTemplate = Template{ID: "demo-logger", Name: "Demo logger (simulasi)", CPUMillis: 250, MemoryMiB: 128, PIDsLimit: 32}

type Container struct {
	ID                string     `json:"id"`
	Name              string     `json:"name"`
	TemplateID        string     `json:"template_id"`
	State             string     `json:"state"`
	ObservedAt        *time.Time `json:"observed_at"`
	ActiveOperationID *string    `json:"active_operation_id"`
	CreatedAt         time.Time  `json:"created_at"`
}

type Operation struct {
	ID                 string    `json:"id"`
	ContainerID        string    `json:"container_id"`
	Action             string    `json:"action"`
	Status             string    `json:"status"`
	ErrorCode          *string   `json:"error_code"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
	RequestFingerprint []byte    `json:"-"`
}

type command struct {
	Action, ContainerID, Name, TemplateID string
}

var errConflict = errors.New("container operation conflict")
var errQuota = errors.New("container quota exceeded")

type Service struct {
	DB      *gorm.DB
	Enabled bool
}

const containerFields = `containers.id,name,template_id,state,observed_at,containers.created_at,
	(SELECT id FROM container_operations WHERE container_id=containers.id
	AND status IN ('queued','running','unknown')) AS active_operation_id`

func (s Service) request(ctx context.Context, owner, key string, cmd command) (Operation, error) {
	body, _ := json.Marshal(cmd)
	fingerprint := sha256.Sum256(body)
	var op Operation
	err := s.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if cmd.Action == "deploy" {
			if err := tx.Exec("SELECT pg_advisory_xact_lock(853427002)").Error; err != nil {
				return err
			}
		}
		var user string
		if err := tx.Raw("SELECT id FROM users WHERE id=? FOR UPDATE", owner).Scan(&user).Error; err != nil {
			return err
		}
		err := tx.Table("container_operations").Take(&op, "user_id=? AND idempotency_key=?", owner, key).Error
		if err == nil {
			if string(op.RequestFingerprint) != string(fingerprint[:]) {
				return errConflict
			}
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		id := cmd.ContainerID
		if cmd.Action == "deploy" {
			var global, personal int64
			if err := tx.Table("containers").Where("state<>'deleted'").Count(&global).Error; err != nil {
				return err
			}
			if err := tx.Table("containers").Where("state<>'deleted' AND user_id=?", owner).Count(&personal).Error; err != nil {
				return err
			}
			if global >= 10 || personal >= 2 {
				return errQuota
			}
			if err := tx.Raw(`INSERT INTO containers (user_id,name,template_id,image_digest,cpu_millis,memory_mib,pids_limit,state)
				VALUES (?,?,?,'simulation:demo-logger:v1',?,?,?,'provisioning') RETURNING id`, owner, cmd.Name, cmd.TemplateID,
				demoTemplate.CPUMillis, demoTemplate.MemoryMiB, demoTemplate.PIDsLimit).Scan(&id).Error; err != nil {
				return err
			}
		} else {
			var row Container
			if err := tx.Table("containers").Clauses(clause.Locking{Strength: "UPDATE"}).Take(&row, "id=? AND user_id=?", id, owner).Error; err != nil {
				return err
			}
			var active bool
			if err := tx.Raw(`SELECT EXISTS(SELECT 1 FROM container_operations WHERE container_id=?
				AND status IN ('queued','running','unknown'))`, id).Scan(&active).Error; err != nil {
				return err
			}
			if active || (row.State == "deleted" && cmd.Action != "delete") ||
				((cmd.Action == "start" || cmd.Action == "stop") && row.State != "running" && row.State != "stopped") ||
				(cmd.Action == "restart" && row.State != "running") {
				return errConflict
			}
		}
		op = Operation{}
		return tx.Raw(`INSERT INTO container_operations (user_id,container_id,action,idempotency_key,request_fingerprint,status)
			VALUES (?,?,?,?,?,'queued') RETURNING *`, owner, id, cmd.Action, key, fingerprint[:]).Scan(&op).Error
	})
	return op, err
}

// Step processes simulated effects and the state change in a single commit.
// A failed transaction requeues the operation by rolling back its claim.
func (s Service) Step(ctx context.Context) (bool, error) {
	var op Operation
	err := s.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Table("container_operations").Clauses(clause.Locking{Strength: "UPDATE", Options: "SKIP LOCKED"}).
			Order("created_at,id").Take(&op, "status = 'queued'").Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil
			}
			return err
		}
		state := "running"
		switch op.Action {
		case "stop":
			state = "stopped"
		case "delete":
			state = "deleted"
		}
		if err := tx.Exec("UPDATE containers SET state=?,observed_at=now() WHERE id=?", state, op.ContainerID).Error; err != nil {
			return err
		}
		return tx.Exec("UPDATE container_operations SET status='succeeded',updated_at=now() WHERE id=?", op.ID).Error
	})
	return op.ID != "" && err == nil, err
}

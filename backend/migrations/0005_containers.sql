CREATE TABLE containers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
    template_id text NOT NULL,
    image_digest text NOT NULL,
    cpu_millis integer NOT NULL CHECK (cpu_millis > 0),
    memory_mib integer NOT NULL CHECK (memory_mib > 0),
    pids_limit integer NOT NULL CHECK (pids_limit > 0),
    state text NOT NULL CHECK (state IN ('provisioning','running','stopped','missing','error','deleted')),
    docker_id text UNIQUE,
    observed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id,id)
);
CREATE INDEX containers_owner_idx ON containers (user_id,created_at DESC,id DESC);

CREATE TABLE container_operations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    container_id uuid NOT NULL,
    action text NOT NULL CHECK (action IN ('deploy','start','stop','restart','delete')),
    idempotency_key text NOT NULL,
    request_fingerprint bytea NOT NULL CHECK (octet_length(request_fingerprint)=32),
    status text NOT NULL CHECK (status IN ('queued','running','succeeded','failed','unknown')),
    error_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id,container_id) REFERENCES containers(user_id,id),
    UNIQUE (user_id,idempotency_key)
);
CREATE UNIQUE INDEX container_operations_active_idx ON container_operations(container_id)
    WHERE status IN ('queued','running','unknown');
CREATE INDEX container_operations_queue_idx ON container_operations(created_at,id) WHERE status='queued';

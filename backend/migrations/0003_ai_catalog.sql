CREATE TABLE audit_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor text NOT NULL,
    action text NOT NULL,
    target_type text NOT NULL,
    target_id uuid NOT NULL,
    reason text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE api_keys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    prefix text NOT NULL UNIQUE,
    secret_digest bytea NOT NULL CHECK (octet_length(secret_digest) = 32),
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    revoked_at timestamptz,
    UNIQUE (user_id, id)
);
CREATE INDEX api_keys_owner_idx ON api_keys (user_id, created_at DESC, id DESC);

CREATE TABLE ai_providers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    adapter text NOT NULL CHECK (adapter = 'sumopod_ai'),
    enabled boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_models (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id uuid NOT NULL REFERENCES ai_providers(id),
    alias text NOT NULL UNIQUE,
    upstream_model text NOT NULL,
    enabled boolean NOT NULL DEFAULT false,
    certification_ref text,
    max_input_tokens integer CHECK (max_input_tokens > 0),
    max_output_tokens integer CHECK (max_output_tokens > 0),
    active_price_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (NOT enabled OR (certification_ref IS NOT NULL AND max_input_tokens IS NOT NULL
        AND max_output_tokens IS NOT NULL AND active_price_id IS NOT NULL))
);
CREATE INDEX ai_models_provider_idx ON ai_models (provider_id);

CREATE TABLE ai_model_prices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    model_id uuid NOT NULL REFERENCES ai_models(id),
    version integer NOT NULL CHECK (version > 0),
    input_microidr_per_million_tokens bigint NOT NULL CHECK (input_microidr_per_million_tokens >= 0),
    output_microidr_per_million_tokens bigint NOT NULL CHECK (output_microidr_per_million_tokens >= 0),
    admin_id uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (input_microidr_per_million_tokens > 0 OR output_microidr_per_million_tokens > 0),
    UNIQUE (model_id, version),
    UNIQUE (model_id, id)
);
ALTER TABLE ai_models ADD FOREIGN KEY (id, active_price_id) REFERENCES ai_model_prices(model_id, id);

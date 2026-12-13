CREATE TABLE ai_usage (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES wallets(user_id),
    api_key_id uuid NOT NULL,
    model_id uuid NOT NULL,
    price_id uuid NOT NULL,
    alias text NOT NULL,
    upstream_model text NOT NULL,
    adapter text NOT NULL,
    input_rate bigint NOT NULL CHECK (input_rate >= 0),
    output_rate bigint NOT NULL CHECK (output_rate >= 0),
    max_input_tokens integer NOT NULL CHECK (max_input_tokens > 0),
    max_output_tokens integer NOT NULL CHECK (max_output_tokens > 0),
    idempotency_key text,
    request_fingerprint bytea,
    status text NOT NULL CHECK (status IN ('reserved','dispatched','succeeded','failed','needs_review')),
    input_tokens integer CHECK (input_tokens >= 0),
    output_tokens integer CHECK (output_tokens >= 0),
    cost_microidr bigint CHECK (cost_microidr >= 0),
    error_code text,
    error_status integer,
    response_ciphertext bytea,
    replay_expires_at timestamptz,
    dispatched_at timestamptz,
    finished_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    FOREIGN KEY (user_id, api_key_id) REFERENCES api_keys(user_id, id),
    FOREIGN KEY (model_id, price_id) REFERENCES ai_model_prices(model_id, id),
    CHECK ((idempotency_key IS NULL AND request_fingerprint IS NULL)
        OR (idempotency_key IS NOT NULL AND request_fingerprint IS NOT NULL AND octet_length(request_fingerprint) = 32))
);
CREATE UNIQUE INDEX ai_usage_idempotency_idx ON ai_usage (api_key_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX ai_usage_owner_idx ON ai_usage (user_id, created_at DESC, id DESC);
CREATE INDEX ai_usage_recovery_idx ON ai_usage (status, created_at);
CREATE INDEX ai_usage_replay_idx ON ai_usage (replay_expires_at) WHERE response_ciphertext IS NOT NULL;

CREATE TABLE wallet_holds (
    usage_id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES wallets(user_id),
    amount_microidr bigint NOT NULL CHECK (amount_microidr > 0),
    state text NOT NULL CHECK (state IN ('active','settled','released')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, usage_id) REFERENCES ai_usage(user_id, id)
);
CREATE INDEX wallet_holds_active_idx ON wallet_holds (user_id) WHERE state = 'active';

ALTER TABLE wallet_entries
    DROP CONSTRAINT wallet_entries_kind_check,
    DROP CONSTRAINT wallet_entries_delta_microidr_check,
    ALTER COLUMN topup_id DROP NOT NULL,
    ADD COLUMN usage_id uuid UNIQUE,
    ADD FOREIGN KEY (user_id, usage_id) REFERENCES ai_usage(user_id, id),
    ADD CHECK (balance_after_microidr >= 0),
    ADD CHECK ((kind = 'topup_credit' AND delta_microidr > 0 AND topup_id IS NOT NULL AND usage_id IS NULL)
        OR (kind = 'ai_debit' AND delta_microidr < 0 AND usage_id IS NOT NULL AND topup_id IS NULL));

CREATE TABLE payment_environment (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    mode text NOT NULL CHECK (mode IN ('stub', 'sandbox'))
);

CREATE TABLE topups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    mode text NOT NULL CHECK (mode IN ('stub', 'sandbox')),
    idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 128),
    amount_idr bigint NOT NULL CHECK (amount_idr > 0 AND amount_idr <= 9223372036854),
    currency text NOT NULL DEFAULT 'IDR' CHECK (currency = 'IDR'),
    status text NOT NULL CHECK (status IN ('creating','create_unknown','pending','completed','failed','expired')),
    provider_payment_id text CHECK (length(provider_payment_id) BETWEEN 1 AND 128),
    checkout_url text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, idempotency_key),
    UNIQUE (user_id, id),
    UNIQUE (mode, provider_payment_id)
);

CREATE INDEX topups_owner_history_idx ON topups (user_id, created_at DESC, id DESC);
CREATE INDEX topups_owner_open_idx ON topups (user_id)
    WHERE status IN ('creating','create_unknown','pending');

CREATE TABLE wallet_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES wallets(user_id) ON DELETE RESTRICT,
    kind text NOT NULL CHECK (kind = 'topup_credit'),
    delta_microidr bigint NOT NULL CHECK (delta_microidr > 0),
    balance_after_microidr bigint NOT NULL CHECK (balance_after_microidr >= delta_microidr),
    topup_id uuid NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, topup_id) REFERENCES topups(user_id, id) ON DELETE RESTRICT
);

CREATE INDEX wallet_entries_owner_history_idx ON wallet_entries (user_id, created_at DESC, id DESC);

CREATE TABLE payment_events (
    mode text NOT NULL CHECK (mode IN ('stub', 'sandbox')),
    message_id text NOT NULL CHECK (length(message_id) BETWEEN 1 AND 128),
    body_digest bytea NOT NULL CHECK (octet_length(body_digest) = 32),
    event_type text NOT NULL,
    order_ref text,
    payment_ref text,
    amount_idr bigint,
    currency text,
    topup_id uuid REFERENCES topups(id) ON DELETE RESTRICT,
    outcome text NOT NULL CHECK (outcome IN ('received','applied','ignored','needs_review')),
    reason_code text NOT NULL DEFAULT '',
    received_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (mode, message_id)
);

CREATE INDEX payment_events_review_idx ON payment_events (received_at) WHERE outcome = 'needs_review';

-- M47: India Monetization & Billing Engine
-- Subscriptions, GST billing profiles, tax invoices, and invoice sequencing.

CREATE TABLE IF NOT EXISTS subscriptions (
    id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace_id            uuid        REFERENCES workspaces (id) ON DELETE CASCADE,
    plan_tier               text        NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro', 'institutional')),
    billing_interval        text        NOT NULL DEFAULT 'monthly' CHECK (billing_interval IN ('monthly', 'yearly')),
    status                  text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'created', 'authenticated', 'past_due', 'paused', 'canceled')),
    razorpay_subscription_id text       UNIQUE,
    razorpay_plan_id        text,
    razorpay_customer_id    text,
    current_period_start    timestamptz NOT NULL DEFAULT now(),
    current_period_end      timestamptz NOT NULL DEFAULT now() + interval '30 days',
    cancel_at_period_end    boolean     NOT NULL DEFAULT false,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS subscriptions_user_id_idx ON subscriptions (user_id);
CREATE INDEX IF NOT EXISTS subscriptions_workspace_id_idx ON subscriptions (workspace_id);
CREATE INDEX IF NOT EXISTS subscriptions_rzp_sub_id_idx ON subscriptions (razorpay_subscription_id);

CREATE TABLE IF NOT EXISTS gst_billing_profiles (
    id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 uuid        NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    business_name           text        NOT NULL,
    gstin                   text        CHECK (gstin IS NULL OR char_length(gstin) = 15),
    pan                     text        CHECK (pan IS NULL OR char_length(pan) = 10),
    billing_address         text        NOT NULL,
    city                    text        NOT NULL,
    state                   text        NOT NULL,
    state_code              text        NOT NULL CHECK (char_length(state_code) = 2),
    pincode                 text        NOT NULL CHECK (char_length(pincode) = 6),
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gst_billing_profiles_user_id_idx ON gst_billing_profiles (user_id);

CREATE TABLE IF NOT EXISTS invoice_sequences (
    financial_year          text        PRIMARY KEY,
    current_seq             integer     NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS invoices (
    id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number          text        NOT NULL UNIQUE,
    user_id                 uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace_id            uuid        REFERENCES workspaces (id) ON DELETE CASCADE,
    subscription_id         uuid        REFERENCES subscriptions (id) ON DELETE SET NULL,
    plan_tier               text        NOT NULL,
    billing_interval        text        NOT NULL,
    hsn_sac                 text        NOT NULL DEFAULT '998314',
    subtotal_paisa          bigint      NOT NULL,
    cgst_paisa              bigint      NOT NULL DEFAULT 0,
    sgst_paisa              bigint      NOT NULL DEFAULT 0,
    igst_paisa              bigint      NOT NULL DEFAULT 0,
    total_paisa             bigint      NOT NULL,
    tax_rate_percent        double precision NOT NULL DEFAULT 18.0,
    currency                text        NOT NULL DEFAULT 'INR',
    seller_gstin            text        NOT NULL DEFAULT '27AALCS9821M1Z5',
    customer_gstin          text,
    customer_business_name  text        NOT NULL,
    customer_state          text        NOT NULL,
    customer_state_code     text        NOT NULL,
    status                  text        NOT NULL DEFAULT 'paid' CHECK (status IN ('draft', 'paid', 'void', 'refunded')),
    razorpay_payment_id     text,
    razorpay_signature      text,
    paid_at                 timestamptz NOT NULL DEFAULT now(),
    created_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invoices_user_id_idx ON invoices (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS invoices_workspace_id_idx ON invoices (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS invoices_invoice_num_idx ON invoices (invoice_number);

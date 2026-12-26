-- Audit Fix #20: Idempotency key support for paper trading orders.

ALTER TABLE paper_orders
    ADD COLUMN IF NOT EXISTS client_order_id text;

CREATE UNIQUE INDEX IF NOT EXISTS paper_orders_ws_client_order_id_uidx
    ON paper_orders (workspace_id, client_order_id)
    WHERE client_order_id IS NOT NULL;

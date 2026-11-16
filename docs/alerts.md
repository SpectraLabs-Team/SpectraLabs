# Alerts and notifications (M27)

The alert engine (`crates/spectra-research/src/alerts.rs`, M39) decides when a condition fires.
M27 delivers what fired: by email and by webhook.

## Delivery queue

A source records what fired with `spectra_db::alerts::enqueue`: one `alert_events` row, and one
`alert_deliveries` row for each channel the alert goes to. The same source event enqueued twice
(a retried job) is one alert: `alert_events` is unique on `(user_id, dedupe_key)`.

A delivery worker claims due deliveries on its channel, sends each, and records the outcome:

| Step    | SQL function                                       | Effect                                                |
|---------|----------------------------------------------------|-------------------------------------------------------|
| Claim   | `alert_delivery_claim(channel, worker, limit)`     | `queued` → `sending`, counts the attempt, SKIP LOCKED |
| Outcome | `alert_delivery_finish(id, worker, error)`         | `sending` → `sent`, or `failed` with the reason       |

A worker that dies mid-send leaves its delivery in `sending`; after five minutes another worker
claims it again (the lost attempt still counts). An outcome recorded by a worker that no longer
holds the claim is ignored, so a delivery is never marked twice.

Email is sent by the dashboard, which owns the mail settings (M27 decision 1):
`web/frontend/lib/server/alerts/delivery.ts`. Webhooks are sent by `spectra-worker` through the M32
outbound client. Both call the same SQL functions, so the queue rules live in one place
(`crates/spectra-db/migrations/20261117000001_alert_delivery.sql`).

`last_error` holds the error code, SMTP status and message, with any address replaced (M31): never
an address, token or message body.

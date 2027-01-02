-- D-036: money and quantity columns must be exact.
--
-- These columns held prices, quantities, fees, cash and P&L as IEEE-754 double
-- precision / real, so values could not be represented exactly (e.g. 0.1) and
-- SQL-side sums of many rows accumulated rounding error. Convert them to NUMERIC,
-- which stores decimal values exactly and aggregates without drift.
--
-- The USING ... ::numeric clause converts each existing value in place, so this is
-- its own backfill; no data is lost. Idempotent: ALTER ... TYPE numeric on a column
-- already numeric is a no-op re-assert, and re-running the migration is prevented by
-- the sqlx migration ledger regardless.
--
-- The application still works in f64 at the Rust boundary (sqlx has no decimal
-- feature enabled here); queries cast these columns to/from float8 at the edge, so
-- storage and SQL aggregation are exact while the in-process representation is
-- unchanged.

ALTER TABLE alert_rules                 ALTER COLUMN baseline_price     TYPE numeric USING baseline_price::numeric;
ALTER TABLE alert_rules                 ALTER COLUMN target_price       TYPE numeric USING target_price::numeric;

ALTER TABLE backtest_paper_gap_reports  ALTER COLUMN total_pnl_gap      TYPE numeric USING total_pnl_gap::numeric;

ALTER TABLE equity_snapshots            ALTER COLUMN cash               TYPE numeric USING cash::numeric;
ALTER TABLE equity_snapshots            ALTER COLUMN equity             TYPE numeric USING equity::numeric;

ALTER TABLE paper_fills                 ALTER COLUMN fee                TYPE numeric USING fee::numeric;
ALTER TABLE paper_fills                 ALTER COLUMN price              TYPE numeric USING price::numeric;
ALTER TABLE paper_fills                 ALTER COLUMN qty                TYPE numeric USING qty::numeric;

ALTER TABLE paper_orders                ALTER COLUMN filled_avg_price   TYPE numeric USING filled_avg_price::numeric;
ALTER TABLE paper_orders                ALTER COLUMN filled_qty         TYPE numeric USING filled_qty::numeric;
ALTER TABLE paper_orders                ALTER COLUMN limit_price        TYPE numeric USING limit_price::numeric;
ALTER TABLE paper_orders                ALTER COLUMN qty                TYPE numeric USING qty::numeric;
ALTER TABLE paper_orders                ALTER COLUMN stop_price         TYPE numeric USING stop_price::numeric;

ALTER TABLE portfolio_balances          ALTER COLUMN cash               TYPE numeric USING cash::numeric;
ALTER TABLE portfolio_balances          ALTER COLUMN daily_start_equity TYPE numeric USING daily_start_equity::numeric;
ALTER TABLE portfolio_balances          ALTER COLUMN equity             TYPE numeric USING equity::numeric;
ALTER TABLE portfolio_balances          ALTER COLUMN peak_equity        TYPE numeric USING peak_equity::numeric;

ALTER TABLE portfolio_positions         ALTER COLUMN price              TYPE numeric USING price::numeric;
ALTER TABLE portfolio_positions         ALTER COLUMN qty                TYPE numeric USING qty::numeric;

ALTER TABLE risk_decisions              ALTER COLUMN approved_qty       TYPE numeric USING approved_qty::numeric;
ALTER TABLE risk_decisions              ALTER COLUMN price              TYPE numeric USING price::numeric;
ALTER TABLE risk_decisions              ALTER COLUMN requested_qty      TYPE numeric USING requested_qty::numeric;

ALTER TABLE user_paper_sandbox          ALTER COLUMN cash               TYPE numeric USING cash::numeric;

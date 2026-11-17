-- M8 Task 11 and M10 Tasks 1-2: alerts for risk limit usage and the backtest-to-paper gap.
--
-- risk_limit_warning: a limit's usage passed 80% (a breach of 100% stays risk_breach).
-- gap_breach: a saved gap report's status is Breach.
-- gap_digest: the daily digest of a workspace's gap warnings.

ALTER TABLE alert_events DROP CONSTRAINT alert_events_kind_check;
ALTER TABLE alert_events ADD CONSTRAINT alert_events_kind_check
    CHECK (kind IN ('risk_breach', 'backtest_finished', 'paper_fill', 'paper_rejection',
                    'paper_run_finished', 'risk_limit_warning', 'gap_breach', 'gap_digest'));

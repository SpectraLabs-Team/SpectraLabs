-- Allow 'json' in reports.format alongside 'pdf' and 'csv' (e.g. Alpha Workbench JSON export).
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_format_check;
ALTER TABLE reports ADD CONSTRAINT reports_format_check CHECK (format IN ('pdf', 'csv', 'json'));

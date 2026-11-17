-- M34 (for M38): each loaded company's name, SIC industry and listing status, from EDGAR's
-- submissions and ticker list, refreshed with its fundamentals.
--
-- One row per workspace and symbol, replaced on each refresh. This is the company as EDGAR
-- describes it now, not point in time: a reclassified industry overwrites the old one.
-- listing_status:
--   listed              in EDGAR's current ticker list, trading on at least one exchange
--   no_exchange         in the ticker list, but EDGAR lists no exchange for it
--   unknown             EDGAR's submissions did not say
--   not_in_ticker_list  a later refresh found the ticker gone from EDGAR's current list
--                       (delisted, acquired or renamed)

CREATE TABLE IF NOT EXISTS company_profiles (
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL CHECK (symbol <> '' AND symbol = upper(btrim(symbol))),
    cik BIGINT NOT NULL CHECK (cik > 0),
    name TEXT NOT NULL CHECK (name <> ''),
    sic TEXT CHECK (sic ~ '^[0-9]{4}$'),
    industry TEXT,
    sector TEXT,
    exchanges TEXT[],
    listing_status TEXT NOT NULL
        CHECK (listing_status IN ('listed', 'no_exchange', 'unknown', 'not_in_ticker_list')),
    -- When the listing status was last checked against EDGAR.
    checked_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (workspace_id, symbol)
);

-- Peer selection reads companies by industry.
CREATE INDEX IF NOT EXISTS idx_company_profiles_sic ON company_profiles(workspace_id, sic);

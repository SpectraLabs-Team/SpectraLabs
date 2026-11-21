-- params: uuid, text[], uuid, timestamptz, timestamptz
-- Fetch dividend corporate actions for a list of symbols in a workspace.
SELECT ca.id, ca.symbol, ca.ex_date, ca.action_kind, ca.split_from, ca.split_to, ca.dividend_amount::text AS dividend_amount, ca.created_at
  FROM corporate_actions ca
 WHERE ca.workspace_id = $1
   AND ca.action_kind = 'dividend'
   AND (cardinality($2::text[]) = 0 OR ca.symbol = ANY($2::text[]))
   AND ($3::uuid IS NULL OR ca.set_id = $3)
   AND ($4::timestamptz IS NULL OR ca.ex_date >= $4)
   AND ($5::timestamptz IS NULL OR ca.ex_date <= $5)
 ORDER BY ca.ex_date ASC, ca.symbol ASC;

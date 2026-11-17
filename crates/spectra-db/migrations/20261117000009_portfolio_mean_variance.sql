-- Mean-variance as a fifth way to build a saved portfolio's weights (M4 Task 3).
-- Decision 9: The stored record holds only the weights, with no new columns.
ALTER TABLE portfolios DROP CONSTRAINT portfolios_method_check;
ALTER TABLE portfolios ADD CONSTRAINT portfolios_method_check
    CHECK (method IN ('fixed', 'equal', 'inverse_volatility', 'risk_parity', 'mean_variance'));

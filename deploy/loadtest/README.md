# Reproducible Load Testing (Audit Fix #69)

Run against a staging or local instance of spectra-api:

`ash
BASE_URL=http://127.0.0.1:8000 k6 run deploy/loadtest/k6_baseline.js
`

Note: Do not run against production without explicit authorization. No benchmark
numbers are committed until measured against target production-like hardware.
# Risk Engine Benchmark Baseline

Measured on Apple Silicon (macOS) from commit `45bce13` (`main`) using:

```bash
cargo run --release -p spectra-cli --bin spectra-risk -- benchmark examples/sample_portfolio.csv --simulations 100000
```

Settings: `simulations = 100,000`, `repetitions = 5`, `warmups = 1`.

| Requested Backend | Effective Backend | Status | Latency p50 (ms) | Latency p95 (ms) | Compute p50 (ms) | Throughput (paths/sec) |
|---|---|---|---:|---:|---:|---:|
| CPU | CPU | available | 4.03 | 4.23 | 4.01 | 24,792,622 |
| Parallel | Parallel | available | 4.08 | 4.20 | 4.05 | 24,533,357 |
| CUDA | Parallel | fallback | 4.02 | 4.07 | 3.98 | 24,895,495 |

Notes:
- **CUDA** is intentionally not ported; requests fall back cleanly to the `Parallel` CPU backend (`status: "fallback"`).
- API/database/serialization overhead is excluded from `compute_ms`.
- Linux/glibc `cargo test --workspace` and k6 staging load-test (`deploy/loadtest`) numbers remain to be recorded from a staging environment.

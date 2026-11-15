# Fuzz targets (M29)

[cargo-fuzz](https://github.com/rust-fuzz/cargo-fuzz) targets for the parsers that take untrusted
files or text, as listed in `docs/security/input-inventory.md`. The property tests in
`crates/spectra-api/tests/m29_property_tests.rs` run the same inputs on every `cargo test`; these
go deeper, guided by coverage, and run in CI (`.github/workflows/fuzz.yml`) every night for 5
minutes per target and for 60 seconds per target on pull requests that touch a parser.

| Target | Input | Checks |
| :--- | :--- | :--- |
| `csv_load` | CSV upload bytes | content check, loader (both bad-row policies), quality report and preview never panic |
| `csv_settings` | settings JSON, a NUL byte, then a CSV file | `parse_settings`, then loading with whatever options it gives, never panic |
| `csv_escape` | any string | `escape_csv_cell` never returns a cell starting with `=` `+` `-` `@` tab or CR, and only ever prefixes `'` |
| `parquet_load` | Parquet upload bytes | magic check, loader, report and preview never panic |
| `formula` | formula text | `parse_formula`, then `evaluate_formula` over 30 bars, never panic or overflow the stack |

`seeds/<target>/` holds starting inputs (committed); `corpus/` and `artifacts/` are local.

## Running locally

cargo-fuzz needs a nightly toolchain (the rest of the repository is pinned to stable by
`rust-toolchain.toml`; this crate is outside the workspace so stable builds never see it):

```sh
rustup toolchain install nightly-2026-11-01 --profile minimal
cargo install cargo-fuzz --version 0.13.2 --locked
cd fuzz
mkdir -p corpus/csv_load
cargo +nightly-2026-11-01 fuzz run csv_load corpus/csv_load seeds/csv_load -- -max_total_time=60
```

A crash is saved under `artifacts/<target>/`; replay it with
`cargo +nightly-2026-11-01 fuzz run <target> artifacts/<target>/<file>`. Once fixed, add the input
to `seeds/<target>/` so every later run starts from it.

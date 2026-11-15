//! Alert and scanner formulas: parse any text, and evaluate what parses over a few bars with the
//! sandbox's step limit. Neither may panic or overflow the stack.
#![no_main]

use libfuzzer_sys::fuzz_target;
use spectra_core::fixed::{Price, Qty};
use spectra_core::Bar;

fuzz_target!(|src: &str| {
    if spectra_research::parse_formula(src).is_err() {
        return;
    }
    let bar = |ts: i64, c: f64| {
        let p = |x: f64| Price::from_f64(x).expect("a finite price");
        Bar::new(ts, 0, p(c), p(c + 1.0), p(c - 1.0), p(c), Qty::from_f64(100.0).expect("a finite volume"))
    };
    let bars: Vec<Bar> = (0..30).map(|i| bar(i64::from(i) * 60, 100.0 + f64::from(i % 7))).collect();
    let _ = spectra_research::evaluate_formula(src, &bars, 10_000);
});

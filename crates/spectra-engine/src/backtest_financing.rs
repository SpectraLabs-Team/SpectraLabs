//! Per-period borrow fee, cash interest, and margin debit helpers for [`crate::backtest`].

use spectra_core::{InstrumentId, Ledger, Money, Result};

/// Fixed-point scale of per-period financing rates (1e-12 resolution).
const RATE_SCALE: i128 = 1_000_000_000_000;

/// An annual rate as a per-period rate scaled by [`RATE_SCALE`].
pub(crate) fn per_period_rate(annual: f64, periods_per_year: f64) -> i128 {
    (annual / periods_per_year * RATE_SCALE as f64).round() as i128
}

/// `amount * rate / RATE_SCALE`, rounded half away from zero.
fn apply_rate(amount: Money, rate: i128) -> Result<Money> {
    let raw = spectra_core::fixed::div_round_half_away(i128::from(amount.raw()) * rate, RATE_SCALE);
    Ok(Money::from_raw(spectra_core::fixed::narrow(raw)?))
}

/// One financing posting.
pub(crate) enum Charge {
    Borrow(InstrumentId, Money),
    Interest(Money),
}

/// One period of financing on the books as they stand (positions at their
/// latest marks, i.e. the previous close): a borrow fee per short position,
/// then interest on the cash left after those fees.
pub(crate) fn financing_charges(ledger: &Ledger, rates: [i128; 3]) -> Result<Vec<Charge>> {
    let [borrow, cash_rate, margin] = rates;
    let mut out = Vec::new();
    let mut cash = ledger.cash();
    if borrow != 0 {
        for (&id, p) in ledger.positions() {
            // No stock is borrowed to short a future.
            if p.qty.raw() >= 0 || ledger.is_marked_to_market(id) {
                continue;
            }
            let fee = apply_rate(ledger.position_value(id)?.checked_abs()?, borrow)?;
            if fee.raw() > 0 {
                cash = cash.checked_sub(fee)?;
                out.push(Charge::Borrow(id, fee));
            }
        }
    }
    let interest = match cash.raw().cmp(&0) {
        std::cmp::Ordering::Greater => apply_rate(cash, cash_rate)?,
        std::cmp::Ordering::Less => apply_rate(cash, margin)?, // negative cash, so negative interest: a charge
        std::cmp::Ordering::Equal => Money::ZERO,
    };
    if !interest.is_zero() {
        out.push(Charge::Interest(interest));
    }
    Ok(out)
}

pub(crate) fn post(ledger: &mut Ledger, c: &Charge, ts: i64) -> Result<()> {
    match *c {
        Charge::Borrow(id, fee) => ledger.charge_borrow_fee(id, fee, ts),
        Charge::Interest(amount) => ledger.apply_interest(amount, ts),
    }
    .map_err(Into::into)
}

/// Sum of the absolute marked position values.
pub(crate) fn gross_of(ledger: &Ledger) -> Result<Money> {
    let mut gross = Money::ZERO;
    for (&id, p) in ledger.positions() {
        if !p.qty.is_zero() {
            gross = gross.checked_add(ledger.position_exposure(id)?.checked_abs()?)?;
        }
    }
    Ok(gross)
}

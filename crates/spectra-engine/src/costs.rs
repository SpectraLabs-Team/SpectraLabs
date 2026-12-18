//! Transaction cost models: commission and slippage.

use spectra_core::fixed::{div_round_half_away, narrow};
use spectra_core::{notional, ArithmeticError, Bps, Money, Price, Qty, Side, SCALE};

const BPS_DIVISOR: i128 = SCALE as i128 * 10_000; // raw bps -> fraction

/// Commission charged on each fill.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct CommissionModel {
    /// Fee per unit of quantity traded.
    pub per_unit: Money,
    /// Fee as basis points of notional.
    pub bps_of_notional: Bps,
    /// Floor applied to the total fee of a fill.
    pub min_fee: Money,
}

/// Commission, slippage, bid-ask spread and volume-based slippage.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct CostModel {
    /// Commission per fill.
    pub commission: CommissionModel,
    /// Adverse price move applied to market orders, in basis points.
    pub slippage: Bps,
    /// Bid-ask spread in basis points (half of this spread is paid as crossing cost on market/stop fills).
    pub spread: Bps,
    /// Volume-based slippage in basis points, scaled by bar volume participation (qty / bar volume).
    pub volume_slippage: Bps,
}

/// `max(min_fee, per_unit * qty + notional * bps / 10,000)`, rounded half away from zero.
///
/// # Errors
/// Overflow.
pub fn commission_fee(
    model: &CommissionModel,
    qty: Qty,
    notional_value: Money,
) -> Result<Money, ArithmeticError> {
    let unit_fee = notional(model.per_unit.cast::<spectra_core::fixed::PriceUnit>(), qty)?;
    let bps_raw = i128::from(notional_value.raw()) * i128::from(model.bps_of_notional.raw());
    let bps_fee = Money::from_raw(narrow(div_round_half_away(bps_raw, BPS_DIVISOR))?);
    Ok(model.min_fee.max(unit_fee.checked_add(bps_fee)?))
}

/// Venue / statutory exchange fee schedule applied per fill in addition to broker commission.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum ExchangeFeeSchedule {
    /// No venue or statutory fees (default; preserves zero-fee parity baselines).
    #[default]
    None,
    /// US equities sell-side SEC + FINRA TAF fee approximation (~0.28 bps on sells).
    UsSecFinra,
    /// NSE cash delivery (STT 10 bps both sides, NSE txn 0.322 bps, SEBI 0.1 bps, stamp 1.5 bps buy, 18% GST on exchange+SEBI).
    NseEquityDelivery,
    /// NSE F&O (STT 6.25 bps sell, NSE txn 5 bps, SEBI 0.1 bps, stamp 0.3 bps buy, 18% GST on exchange+SEBI).
    NseFno,
}

/// Computes venue, regulatory, stamp duty, and GST fees for a fill.
///
/// # Errors
/// Arithmetic overflow.
pub fn exchange_fee(
    schedule: &ExchangeFeeSchedule,
    side: Side,
    notional_value: Money,
) -> Result<Money, ArithmeticError> {
    let bps_total: i64 = match schedule {
        ExchangeFeeSchedule::None => return Ok(Money::ZERO),
        ExchangeFeeSchedule::UsSecFinra => {
            if side == Side::Sell {
                2_800 // 0.28 bps (Bps scale = 10_000)
            } else {
                0
            }
        }
        ExchangeFeeSchedule::NseEquityDelivery => {
            // 10 bps STT + 0.322 bps txn + 0.1 bps SEBI + ~0.076 bps GST + (1.5 bps stamp on buy)
            let base = 104_980;
            if side == Side::Buy {
                base + 15_000
            } else {
                base
            }
        }
        ExchangeFeeSchedule::NseFno => {
            // 5 bps txn + 0.1 bps SEBI + 0.918 bps GST + (6.25 bps STT on sell) + (0.3 bps stamp on buy)
            let base = 60_180;
            if side == Side::Sell {
                base + 62_500
            } else {
                base + 3_000
            }
        }
    };
    let raw = i128::from(notional_value.raw()) * i128::from(bps_total);
    Ok(Money::from_raw(narrow(div_round_half_away(raw, BPS_DIVISOR))?))
}

/// Buys pay more, sells receive less. The result is always at least one raw unit.
///
/// # Errors
/// Overflow.
pub fn slipped_price(px: Price, side: Side, slippage: Bps) -> Result<Price, ArithmeticError> {
    let delta_raw = i128::from(px.raw()) * i128::from(slippage.raw());
    let delta = Price::from_raw(narrow(div_round_half_away(delta_raw, BPS_DIVISOR))?);
    let moved = if side == Side::Buy { px.checked_add(delta)? } else { px.checked_sub(delta)? };
    Ok(moved.max(Price::from_raw(1)))
}

/// Calculates the total slippage and spread basis points for a market or stop fill.
///
/// Combines flat slippage, half the bid-ask spread, participation-based volume slippage
/// (`volume_slippage * min(1.0, qty / bar_volume)`), and any additional market impact basis points.
///
/// # Errors
/// Arithmetic overflow or division by zero when volume slippage is active but bar volume is non-positive.
pub fn effective_slippage_bps(
    model: &CostModel,
    qty: Qty,
    bar_volume: Qty,
    extra_impact_bps: f64,
) -> Result<Bps, ArithmeticError> {
    let mut bps = model.slippage;
    if model.spread.raw() > 0 {
        let half = Bps::from_raw(model.spread.raw() / 2);
        bps = bps.checked_add(half)?;
    }
    if model.volume_slippage.raw() > 0 {
        if bar_volume.raw() <= 0 {
            return Err(ArithmeticError::DivisionByZero);
        }
        let part = (qty.to_f64() / bar_volume.to_f64()).min(1.0);
        let vol_bps = model.volume_slippage.to_f64() * part;
        bps = bps.checked_add(Bps::from_f64(vol_bps)?)?;
    }
    if extra_impact_bps > 0.0 {
        bps = bps.checked_add(Bps::from_f64(extra_impact_bps)?)?;
    }
    Ok(bps)
}

/// Realistic options slippage & liquidity impact model (M46).
///
/// Models wide bid-ask spreads on OTM/illiquid strikes, 0DTE expiry-day gamma widening,
/// and order-size participation against bar volume/open interest.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OptionsSlippageModel {
    /// Base half-spread in basis points for an ATM option (e.g., 15.0 bps = 0.15%).
    pub base_spread_bps: f64,
    /// Additional spread widening per 1% distance from ATM (`|spot - strike| / spot`).
    pub moneyness_penalty_per_pct_bps: f64,
    /// Multiplier applied on expiry day (`days_to_expiry <= 1.0`, e.g., 1.5x).
    pub expiry_day_multiplier: f64,
    /// Liquidity impact in bps at 100% bar volume participation.
    pub liquidity_impact_bps: f64,
}

impl Default for OptionsSlippageModel {
    fn default() -> Self {
        Self {
            base_spread_bps: 15.0,
            moneyness_penalty_per_pct_bps: 8.0,
            expiry_day_multiplier: 1.5,
            liquidity_impact_bps: 40.0,
        }
    }
}

/// Computes realistic options slippage in basis points based on moneyness, DTE, and liquidity.
#[must_use]
pub fn compute_options_slippage_bps(
    model: &OptionsSlippageModel,
    spot: f64,
    strike: f64,
    days_to_expiry: f64,
    qty: f64,
    bar_volume: f64,
) -> f64 {
    let safe_spot = if spot.is_finite() && spot > 0.0 { spot } else { 1.0 };
    let moneyness_pct = ((safe_spot - strike).abs() / safe_spot) * 100.0;
    let mut bps = model.base_spread_bps + moneyness_pct * model.moneyness_penalty_per_pct_bps;

    if days_to_expiry.is_finite() && days_to_expiry <= 1.0 {
        bps *= model.expiry_day_multiplier.max(1.0);
    }

    if model.liquidity_impact_bps > 0.0 && qty.is_finite() && qty > 0.0 {
        let vol = if bar_volume.is_finite() && bar_volume > 0.0 { bar_volume } else { qty };
        let participation = (qty.abs() / vol).clamp(0.0, 1.0);
        bps += model.liquidity_impact_bps * participation;
    }

    bps.clamp(0.0, 5_000.0)
}

/// Applies realistic options slippage to an option premium price.
///
/// # Errors
/// Arithmetic overflow or invalid bps conversion.
pub fn slipped_option_price(
    px: Price,
    side: Side,
    model: &OptionsSlippageModel,
    spot: f64,
    strike: f64,
    days_to_expiry: f64,
    qty: Qty,
    bar_volume: Qty,
) -> Result<Price, ArithmeticError> {
    let total_bps =
        compute_options_slippage_bps(model, spot, strike, days_to_expiry, qty.to_f64(), bar_volume.to_f64());
    let slippage_bps = Bps::from_f64(total_bps)?;
    slipped_price(px, side, slippage_bps)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn m(v: f64) -> Money {
        Money::from_f64(v).unwrap()
    }
    fn p(v: f64) -> Price {
        Price::from_f64(v).unwrap()
    }
    fn q(v: f64) -> Qty {
        Qty::from_f64(v).unwrap()
    }
    fn bps(v: f64) -> Bps {
        Bps::from_f64(v).unwrap()
    }

    #[test]
    fn slippage_moves_price_against_the_trader() {
        assert_eq!(slipped_price(p(100.0), Side::Buy, bps(10.0)).unwrap(), p(100.1));
        assert_eq!(slipped_price(p(100.0), Side::Sell, bps(10.0)).unwrap(), p(99.9));
        assert_eq!(slipped_price(p(100.0), Side::Buy, bps(0.0)).unwrap(), p(100.0));
        assert_eq!(slipped_price(p(100.0), Side::Sell, bps(0.5)).unwrap(), p(99.995));
    }

    #[test]
    fn slippage_never_produces_non_positive_price() {
        assert_eq!(slipped_price(p(100.0), Side::Sell, bps(20_000.0)).unwrap().raw(), 1);
    }

    #[test]
    fn commission_combines_unit_and_bps_fees_and_respects_the_floor() {
        let mut c = CommissionModel { per_unit: m(0.01), bps_of_notional: bps(5.0), min_fee: Money::ZERO };
        assert_eq!(commission_fee(&c, q(100.0), m(10_000.0)).unwrap(), m(6.0));
        c.min_fee = m(2.0);
        assert_eq!(commission_fee(&c, q(1.0), m(100.0)).unwrap(), m(2.0));
        assert_eq!(commission_fee(&c, q(100.0), m(10_000.0)).unwrap(), m(6.0));
        assert!(commission_fee(&CommissionModel::default(), q(100.0), m(10_000.0)).unwrap().is_zero());
    }

    #[test]
    fn exchange_fee_schedules_compute_side_aware_venue_and_statutory_costs() {
        let notional = m(100_000.0);
        assert_eq!(exchange_fee(&ExchangeFeeSchedule::None, Side::Buy, notional).unwrap(), Money::ZERO);
        assert_eq!(exchange_fee(&ExchangeFeeSchedule::UsSecFinra, Side::Buy, notional).unwrap(), Money::ZERO);
        assert!(exchange_fee(&ExchangeFeeSchedule::UsSecFinra, Side::Sell, notional).unwrap() > Money::ZERO);
        assert!(
            exchange_fee(&ExchangeFeeSchedule::NseEquityDelivery, Side::Buy, notional).unwrap()
                > exchange_fee(&ExchangeFeeSchedule::NseEquityDelivery, Side::Sell, notional).unwrap()
        );
        assert!(
            exchange_fee(&ExchangeFeeSchedule::NseFno, Side::Sell, notional).unwrap()
                > exchange_fee(&ExchangeFeeSchedule::NseFno, Side::Buy, notional).unwrap()
        );
    }

    #[test]
    fn effective_slippage_incorporates_spread_and_volume_participation() {
        let model = CostModel {
            commission: CommissionModel::default(),
            slippage: bps(2.0),
            spread: bps(4.0),           // half-spread = 2 bps
            volume_slippage: bps(10.0), // at 50% participation = 5 bps
        };
        // 50% participation: 2 (flat) + 2 (spread) + 5 (vol) = 9 bps
        let eff = effective_slippage_bps(&model, q(50.0), q(100.0), 0.0).unwrap();
        assert_eq!(eff, bps(9.0));

        // With extra 3 bps impact: 9 + 3 = 12 bps
        let with_impact = effective_slippage_bps(&model, q(50.0), q(100.0), 3.0).unwrap();
        assert_eq!(with_impact, bps(12.0));

        // When volume is zero and volume slippage is active, DivisionByZero is returned
        let zero_vol = effective_slippage_bps(&model, q(50.0), q(0.0), 0.0);
        assert_eq!(zero_vol, Err(ArithmeticError::DivisionByZero));
    }

    #[test]
    fn options_slippage_widens_for_otm_and_expiry_day() {
        let model = OptionsSlippageModel::default();
        let atm_bps = compute_options_slippage_bps(&model, 24_000.0, 24_000.0, 5.0, 50.0, 50_000.0);
        let otm_bps = compute_options_slippage_bps(&model, 24_000.0, 25_200.0, 5.0, 50.0, 50_000.0);
        let expiry_bps = compute_options_slippage_bps(&model, 24_000.0, 25_200.0, 0.5, 50.0, 50_000.0);

        assert!(otm_bps > atm_bps, "OTM option slippage must exceed ATM slippage");
        assert!(expiry_bps > otm_bps, "Expiry-day slippage must exceed non-expiry slippage");

        let px = p(120.0);
        let buy_fill =
            slipped_option_price(px, Side::Buy, &model, 24_000.0, 24_000.0, 5.0, q(50.0), q(50_000.0))
                .unwrap();
        let sell_fill =
            slipped_option_price(px, Side::Sell, &model, 24_000.0, 24_000.0, 5.0, q(50.0), q(50_000.0))
                .unwrap();
        assert!(buy_fill > px);
        assert!(sell_fill < px);
    }
}

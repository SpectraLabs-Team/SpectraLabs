//! Cross-market options Greeks and expiry settlement (M24-advanced Task 17, 18).
//!
//! Handles options capability verification across venues (IBKR: Yes, Kite: Yes, Binance USDⓈ-M: No),
//! options Greeks calculation (Delta, Gamma, Vega, Theta, Rho) via Black-Scholes-Merton,
//! and cash-settled vs physical delivery settlement at expiry.

use serde::{Deserialize, Serialize};
use spectra_core::{Error, OptionRight};
use spectra_engine::options::{OptionInputs, OptionValue};

use super::symbols::VenueId;

/// Options capabilities per execution venue.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct VenueOptionsSupport {
    pub venue: VenueId,
    pub supports_options: bool,
    pub settlement_style: SettlementStyle,
    pub supports_greeks: bool,
    pub notes: &'static str,
}

/// Settlement style for expiring options.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SettlementStyle {
    /// Cash-settled against index or reference price (CME index options, European style).
    CashSettled,
    /// Physical delivery / exercise into underlying shares or contracts (US equity options).
    PhysicalDelivery,
    /// Not supported on venue.
    Unsupported,
}

/// Returns the options capability specification for a given venue (Task 17).
#[must_use]
pub fn venue_options_support(venue: VenueId) -> VenueOptionsSupport {
    match venue {
        VenueId::InteractiveBrokers => VenueOptionsSupport {
            venue,
            supports_options: true,
            settlement_style: SettlementStyle::CashSettled, // Index / CME cash-settled; stock options physical
            supports_greeks: true,
            notes: "Full US & European equity and index options supported via Client Portal / TWS API.",
        },
        VenueId::ZerodhaKite => VenueOptionsSupport {
            venue,
            supports_options: true,
            settlement_style: SettlementStyle::CashSettled, // Nifty/BankNifty index options are cash-settled
            supports_greeks: true,
            notes: "NSE European index (NIFTY/BANKNIFTY) and stock options supported via Kite Connect.",
        },
        VenueId::DhanHq => VenueOptionsSupport {
            venue,
            supports_options: true,
            settlement_style: SettlementStyle::CashSettled,
            supports_greeks: true,
            notes:
                "NSE/BSE European index (NIFTY/BANKNIFTY/FINNIFTY/SENSEX) and stock options via DhanHQ v2.",
        },
        VenueId::BinanceUsdm => VenueOptionsSupport {
            venue,
            supports_options: false,
            settlement_style: SettlementStyle::Unsupported,
            supports_greeks: false,
            notes: "Binance USDⓈ-M only supports futures/perpetuals; Binance Options has a distinct API.",
        },
        VenueId::PaperSimulated => VenueOptionsSupport {
            venue,
            supports_options: true,
            settlement_style: SettlementStyle::CashSettled,
            supports_greeks: true,
            notes: "Simulated paper execution engine with Black-Scholes-Merton cash settlement.",
        },
    }
}

/// Computed Greeks and theoretical price for an option position.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct PositionGreeks {
    pub theoretical_price: f64,
    pub delta: f64,
    pub gamma: f64,
    pub vega: f64,
    pub theta: f64,
    pub rho: f64,
    pub position_delta: f64,
    pub position_gamma: f64,
}

/// Computes the Black-Scholes-Merton Greeks and aggregate position exposure (Task 18).
pub fn compute_option_greeks(
    right: OptionRight,
    spot: f64,
    strike: f64,
    years_to_expiry: f64,
    rate: f64,
    dividend_yield: f64,
    volatility: f64,
    contracts: f64,
    multiplier: f64,
) -> Result<PositionGreeks, Error> {
    if years_to_expiry < 0.0 || !years_to_expiry.is_finite() {
        return Err(Error::InvalidArgument("time to expiry must not be negative".into()));
    }
    // Defined value: years == 0.0 represents an expired contract (intrinsic value only).

    if !(volatility.is_finite() && volatility > 0.0) {
        return Err(Error::InvalidArgument("volatility must be positive and finite".into()));
    }

    let inputs =
        OptionInputs { right, spot, strike, years: years_to_expiry, rate, dividend_yield, volatility };

    let value: OptionValue = inputs.value()?;

    // Position delta = delta * contracts * multiplier
    let position_delta = value.delta * contracts * multiplier;
    let position_gamma = value.gamma * contracts * multiplier;

    Ok(PositionGreeks {
        theoretical_price: value.price,
        delta: value.delta,
        gamma: value.gamma,
        vega: value.vega,
        theta: value.theta,
        rho: value.rho,
        position_delta,
        position_gamma,
    })
}

/// Settlement result at option contract expiration.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExpirySettlement {
    pub symbol: String,
    pub is_in_the_money: bool,
    pub intrinsic_per_share: f64,
    pub total_cash_settlement: f64,
    pub delivery_required: bool,
}

/// Evaluates settlement payoff at option expiry.
#[must_use]
pub fn evaluate_expiry_settlement(
    symbol: &str,
    right: OptionRight,
    strike: f64,
    settlement_spot: f64,
    qty: f64,
    multiplier: f64,
    settlement_style: SettlementStyle,
) -> ExpirySettlement {
    let intrinsic = right.intrinsic(settlement_spot, strike);
    let is_itm = intrinsic > 0.0;
    let total_cash_settlement = if is_itm && settlement_style == SettlementStyle::CashSettled {
        qty * intrinsic * multiplier
    } else {
        0.0
    };

    let delivery_required = is_itm && settlement_style == SettlementStyle::PhysicalDelivery;

    ExpirySettlement {
        symbol: symbol.to_string(),
        is_in_the_money: is_itm,
        intrinsic_per_share: intrinsic,
        total_cash_settlement,
        delivery_required,
    }
}

/// Greeks and slippage quote for one strike in an Indian index option chain (M46).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OptionChainStrike {
    pub strike: f64,
    pub call_price: f64,
    pub call_delta: f64,
    pub call_gamma: f64,
    pub call_theta: f64,
    pub call_vega: f64,
    pub put_price: f64,
    pub put_delta: f64,
    pub put_gamma: f64,
    pub put_theta: f64,
    pub put_vega: f64,
    pub slippage_bps: f64,
}

/// Computes an Indian index option chain (NIFTY/BANKNIFTY/FINNIFTY/SENSEX) around ATM spot
/// with Black-Scholes-Merton Greeks and realistic options slippage (M46).
pub fn compute_indian_option_chain(
    underlying: &str,
    spot: f64,
    days_to_expiry: f64,
    rate: f64,
    volatility: f64,
    strikes_each_side: usize,
) -> Result<Vec<OptionChainStrike>, Error> {
    if !spot.is_finite() || spot <= 0.0 {
        return Err(Error::InvalidArgument("spot must be positive and finite".into()));
    }
    let step = match underlying.to_ascii_uppercase().as_str() {
        "BANKNIFTY" | "SENSEX" => 100.0,
        _ => 50.0,
    };
    let atm = (spot / step).round() * step;
    let years = (days_to_expiry.max(0.01)) / 365.0;
    let slippage_model = spectra_engine::costs::OptionsSlippageModel::default();

    let mut rows = Vec::with_capacity(strikes_each_side * 2 + 1);
    let count = strikes_each_side as isize;
    for offset in -count..=count {
        let strike = (atm + (offset as f64) * step).max(step);
        let call = compute_option_greeks(
            OptionRight::Call,
            spot,
            strike,
            years,
            rate,
            0.012, // ~1.2% NIFTY dividend yield
            volatility,
            1.0,
            1.0,
        )?;
        let put =
            compute_option_greeks(OptionRight::Put, spot, strike, years, rate, 0.012, volatility, 1.0, 1.0)?;
        let slippage_bps = spectra_engine::costs::compute_options_slippage_bps(
            &slippage_model,
            spot,
            strike,
            days_to_expiry,
            50.0,
            25_000.0,
        );
        rows.push(OptionChainStrike {
            strike,
            call_price: (call.theoretical_price * 100.0).round() / 100.0,
            call_delta: (call.delta * 10000.0).round() / 10000.0,
            call_gamma: (call.gamma * 10000.0).round() / 10000.0,
            call_theta: (call.theta * 100.0).round() / 100.0,
            call_vega: (call.vega * 100.0).round() / 100.0,
            put_price: (put.theoretical_price * 100.0).round() / 100.0,
            put_delta: (put.delta * 10000.0).round() / 10000.0,
            put_gamma: (put.gamma * 10000.0).round() / 10000.0,
            put_theta: (put.theta * 100.0).round() / 100.0,
            put_vega: (put.vega * 100.0).round() / 100.0,
            slippage_bps: (slippage_bps * 10.0).round() / 10.0,
        });
    }
    Ok(rows)
}

/// Option right for multi-leg payoff evaluation (M46).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LegRight {
    Call,
    Put,
}

impl From<LegRight> for OptionRight {
    fn from(r: LegRight) -> Self {
        match r {
            LegRight::Call => Self::Call,
            LegRight::Put => Self::Put,
        }
    }
}

/// Option leg specification for multi-leg payoff evaluation (M46).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OptionLegSpec {
    pub right: LegRight,
    pub side: super::OrderSide,
    pub strike: f64,
    pub premium: f64,
    pub qty: f64,
}

/// Payoff point at expiry for a multi-leg strategy (M46).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MultiLegPayoffPoint {
    pub spot: f64,
    pub pnl: f64,
}

/// Evaluates multi-leg option payoff across a spot range around center spot.
#[must_use]
pub fn compute_multi_leg_payoff(
    legs: &[OptionLegSpec],
    center_spot: f64,
    range_pct: f64,
    points: usize,
) -> Vec<MultiLegPayoffPoint> {
    let n = points.max(11);
    let min_s = (center_spot * (1.0 - range_pct)).max(1.0);
    let max_s = center_spot * (1.0 + range_pct);
    let step = (max_s - min_s) / ((n - 1) as f64);

    (0..n)
        .map(|i| {
            let s = min_s + (i as f64) * step;
            let pnl: f64 = legs
                .iter()
                .map(|leg| {
                    let intrinsic = OptionRight::from(leg.right).intrinsic(s, leg.strike);
                    let per_unit = match leg.side {
                        super::OrderSide::Buy => intrinsic - leg.premium,
                        super::OrderSide::Sell => leg.premium - intrinsic,
                    };
                    per_unit * leg.qty
                })
                .sum();
            MultiLegPayoffPoint { spot: (s * 100.0).round() / 100.0, pnl: (pnl * 100.0).round() / 100.0 }
        })
        .collect()
}

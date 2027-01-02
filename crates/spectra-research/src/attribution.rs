//! P&L Attribution analysis (Module 11).
//!
//! Decomposes a ledger's realized P&L by:
//! - Instrument: per-symbol gross, fees, net, trade count, win rate, and return share.
//! - Direction: long vs. short gross and net P&L, trade counts and win ratios.
//! - Costs: commissions, borrow fees and financing interest charged, interest income earned,
//!   and dividends and coupons (memo lines; they are part of trade gross). Slippage is an
//!   estimate of what is already in the fill prices, never charged a second time.
//! - Waterfall: a two-stage bridge (M11 Task 3, 6 Nov 2026). Gross P&L of closed trades, less
//!   their fees, gives Trading Net P&L, which equals `total_net_pnl`. Adding what positions still
//!   open have realized so far (net of their fees), less borrow fees and financing interest, plus
//!   interest income, then the mark-to-market of positions still open (unrealized P&L), gives
//!   Net Account P&L, which equals `total_account_pnl`. Both identities are exact: every amount
//!   is summed in fixed point and converted once.
//!
//! `total_net_pnl` is realized closed-trade P&L only; `total_account_pnl` adds the end-of-run
//! mark-to-market so it reconciles with the account's equity change (final equity less net
//! deposits).

use std::collections::BTreeMap;

use spectra_core::{EntryType, Error, InstrumentId, Json, Ledger, Money, Result};

use crate::trades::extract_trades;

/// Instrument-level P&L attribution record (closed trades).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct InstrumentAttribution {
    pub instrument: InstrumentId,
    pub symbol: Option<String>,
    pub gross_pnl: f64,
    pub fees: f64,
    pub net_pnl: f64,
    pub trades_count: usize,
    pub win_trades: usize,
    pub loss_trades: usize,
    pub win_rate: f64,
    pub long_pnl: f64,
    pub short_pnl: f64,
    pub pnl_share: f64,
}

/// Long vs. short directional attribution (closed trades).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct DirectionalAttribution {
    pub long_gross_pnl: f64,
    pub long_fees: f64,
    pub long_net_pnl: f64,
    pub long_trades: usize,
    pub long_wins: usize,
    pub long_win_rate: f64,
    pub short_gross_pnl: f64,
    pub short_fees: f64,
    pub short_net_pnl: f64,
    pub short_trades: usize,
    pub short_wins: usize,
    pub short_win_rate: f64,
}

/// Costs and income from the ledger journal.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct CostDecomposition {
    /// Fees on every fill, closed trades and open positions alike.
    pub commission_fees: f64,
    /// Estimated slippage: total fill notional times the slippage rate. Fill prices already
    /// include it, so it is a memo line: it is not in `total_costs` or the waterfall.
    pub slippage_costs: f64,
    /// Borrow fees charged on short positions (positive).
    pub borrow_fees: f64,
    /// Financing interest paid on margin debit (positive).
    pub financing_interest: f64,
    /// Interest earned on cash (positive).
    pub interest_income: f64,
    /// Dividends received (paid when negative, on shorts). A memo line: part of trade gross.
    pub dividends: f64,
    /// Bond coupons received (paid when negative, on shorts). A memo line: part of trade gross.
    pub coupons: f64,
    /// Costs charged: commissions, borrow fees and financing interest.
    pub total_costs: f64,
}

/// A single step in the waterfall bridge.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct WaterfallStep {
    pub name: String,
    /// The step's change; for a subtotal, the subtotal itself.
    pub amount: f64,
    pub running_total: f64,
    /// `true` for a level drawn from zero (the starting gross and the two subtotals), `false`
    /// for a change from the previous running total.
    pub subtotal: bool,
}

/// Full strategy P&L attribution result.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct PnlAttribution {
    /// Gross P&L of closed trades (price P&L plus dividends and coupons while held).
    pub total_gross_pnl: f64,
    /// Fees on every fill (the same as `costs.commission_fees`).
    pub total_fees: f64,
    /// Net P&L of closed trades: their gross less their fees.
    pub total_net_pnl: f64,
    /// Realized P&L so far on positions still open, net of their fees.
    pub open_position_pnl: f64,
    /// Net account P&L: `total_net_pnl` + `open_position_pnl` - borrow fees - financing
    /// interest + interest income + `unrealized_pnl`. Reconciles with the account's equity
    /// change (final equity less net deposits).
    pub total_account_pnl: f64,
    /// Mark-to-market P&L of positions still open at the end of the run (marked notional
    /// less cost), using the ledger's latest marks. Zero for positions never marked.
    pub unrealized_pnl: f64,
    pub total_trades: usize,
    pub overall_win_rate: f64,
    pub costs: CostDecomposition,
    pub direction: DirectionalAttribution,
    pub instruments: Vec<InstrumentAttribution>,
    pub waterfall: Vec<WaterfallStep>,
}

fn num(v: f64) -> Json {
    Json::number(v).unwrap_or(Json::Null)
}

impl PnlAttribution {
    /// Serializes the attribution report into standard JSON.
    pub fn to_json(&self) -> Json {
        let mut inst_arr = Vec::new();
        for inst in &self.instruments {
            let symbol_val = inst.symbol.as_ref().map_or(Json::Null, |s| Json::string(s.clone()));
            inst_arr.push(
                Json::object()
                    .with("instrument", Json::integer(i64::from(inst.instrument)))
                    .with("symbol", symbol_val)
                    .with("gross_pnl", num(inst.gross_pnl))
                    .with("fees", num(inst.fees))
                    .with("net_pnl", num(inst.net_pnl))
                    .with("trades_count", Json::integer(inst.trades_count as i64))
                    .with("win_trades", Json::integer(inst.win_trades as i64))
                    .with("loss_trades", Json::integer(inst.loss_trades as i64))
                    .with("win_rate", num(inst.win_rate))
                    .with("long_pnl", num(inst.long_pnl))
                    .with("short_pnl", num(inst.short_pnl))
                    .with("pnl_share", num(inst.pnl_share)),
            );
        }

        let direction_obj = Json::object()
            .with("long_gross_pnl", num(self.direction.long_gross_pnl))
            .with("long_fees", num(self.direction.long_fees))
            .with("long_net_pnl", num(self.direction.long_net_pnl))
            .with("long_trades", Json::integer(self.direction.long_trades as i64))
            .with("long_wins", Json::integer(self.direction.long_wins as i64))
            .with("long_win_rate", num(self.direction.long_win_rate))
            .with("short_gross_pnl", num(self.direction.short_gross_pnl))
            .with("short_fees", num(self.direction.short_fees))
            .with("short_net_pnl", num(self.direction.short_net_pnl))
            .with("short_trades", Json::integer(self.direction.short_trades as i64))
            .with("short_wins", Json::integer(self.direction.short_wins as i64))
            .with("short_win_rate", num(self.direction.short_win_rate));

        let costs_obj = Json::object()
            .with("commission_fees", num(self.costs.commission_fees))
            .with("slippage_costs", num(self.costs.slippage_costs))
            .with("slippage_included_in_fill_prices", Json::Bool(true))
            .with("borrow_fees", num(self.costs.borrow_fees))
            .with("financing_interest", num(self.costs.financing_interest))
            .with("interest_income", num(self.costs.interest_income))
            .with("dividends", num(self.costs.dividends))
            .with("coupons", num(self.costs.coupons))
            .with("total_costs", num(self.costs.total_costs));

        let mut waterfall_arr = Vec::new();
        for step in &self.waterfall {
            waterfall_arr.push(
                Json::object()
                    .with("name", Json::string(&step.name))
                    .with("amount", num(step.amount))
                    .with("running_total", num(step.running_total))
                    .with("subtotal", Json::Bool(step.subtotal)),
            );
        }

        Json::object()
            .with("total_gross_pnl", num(self.total_gross_pnl))
            .with("total_fees", num(self.total_fees))
            .with("total_net_pnl", num(self.total_net_pnl))
            .with("open_position_pnl", num(self.open_position_pnl))
            .with("total_account_pnl", num(self.total_account_pnl))
            .with("unrealized_pnl", num(self.unrealized_pnl))
            .with("total_trades", Json::integer(self.total_trades as i64))
            .with("overall_win_rate", num(self.overall_win_rate))
            .with("direction", direction_obj)
            .with("costs", costs_obj)
            .with("instruments", Json::Array(inst_arr))
            .with("waterfall", Json::Array(waterfall_arr))
    }
}

/// Pushes a change step onto the waterfall, unless it is zero.
fn push_change(steps: &mut Vec<WaterfallStep>, running: &mut Money, name: &str, amount: Money) -> Result<()> {
    if !amount.is_zero() {
        *running = running.checked_add(amount)?;
        steps.push(WaterfallStep {
            name: name.into(),
            amount: amount.to_f64(),
            running_total: running.to_f64(),
            subtotal: false,
        });
    }
    Ok(())
}

/// A level step: the start or a subtotal, drawn from zero.
fn level(name: &str, total: Money) -> WaterfallStep {
    WaterfallStep { name: name.into(), amount: total.to_f64(), running_total: total.to_f64(), subtotal: true }
}

/// Builds the waterfall: closed-trade gross, less their fees, to Trading Net P&L; then open
/// positions' realized P&L, borrow fees, financing interest and interest income, to Net Account
/// P&L. Returns the steps and the two subtotals. Zero changes are left out; the start and both
/// subtotals are always there. `borrow` and `financing` are amounts paid (positive).
fn waterfall(
    gross: Money,
    closed_fees: Money,
    open_pnl: Money,
    borrow: Money,
    financing: Money,
    income: Money,
    unrealized: Money,
) -> Result<(Vec<WaterfallStep>, Money, Money)> {
    let mut steps = vec![level("Gross Trading P&L", gross)];
    let mut running = gross;
    push_change(&mut steps, &mut running, "Fees on Closed Trades", closed_fees.checked_neg()?)?;
    let trading_net = running;
    steps.push(level("Trading Net P&L", trading_net));
    push_change(&mut steps, &mut running, "Open Positions (Realized So Far)", open_pnl)?;
    push_change(&mut steps, &mut running, "Borrow Fees", borrow.checked_neg()?)?;
    push_change(&mut steps, &mut running, "Financing Interest", financing.checked_neg()?)?;
    push_change(&mut steps, &mut running, "Interest Income", income)?;
    // End-of-run mark-to-market of positions still open, so Net Account P&L matches the
    // account's equity change rather than realized flows alone (D-014). Zero for unmarked
    // positions, so the step is omitted for realized-only ledgers.
    push_change(&mut steps, &mut running, "Unrealized P&L (Open Positions)", unrealized)?;
    let account = running;
    steps.push(level("Net Account P&L", account));
    Ok((steps, trading_net, account))
}

/// Computes comprehensive P&L attribution from a ledger's journal and closed trade lifecycle.
///
/// # Arguments
/// - `ledger`: executed ledger containing journal and positions.
/// - `symbols`: optional symbol lookup slice matching instrument IDs by index.
/// - `slippage_bps`: slippage rate in basis points for the slippage estimate (e.g. 5.0). Required
///   when the ledger has fills.
///
/// # Errors
/// Missing slippage with fills, or numeric overflow.
pub fn compute_pnl_attribution(
    ledger: &Ledger,
    symbols: Option<&[String]>,
    slippage_bps: Option<f64>,
) -> Result<PnlAttribution> {
    let extraction = extract_trades(ledger)?;
    let trades = &extraction.trades;

    // 1. Costs and income from the journal.
    let mut commission_fees = Money::ZERO;
    let mut borrow_fees = Money::ZERO;
    let mut financing_interest = Money::ZERO; // negative entries, summed as signed
    let mut interest_income = Money::ZERO;
    let mut dividends = Money::ZERO;
    let mut coupons = Money::ZERO;
    let mut total_notional = 0.0f64;

    let mut first_fill = None;
    for e in ledger.journal() {
        match e.kind {
            EntryType::Fill => {
                if first_fill.is_none() {
                    first_fill = Some(e);
                }
                commission_fees = commission_fees.checked_add(e.fill.fee)?;
                let n = ledger.notional_of(e.fill.instrument, e.fill.price, e.fill.qty)?.to_f64();
                total_notional += n;
            }
            EntryType::BorrowFee => {
                borrow_fees = borrow_fees.checked_add(e.amount)?;
            }
            EntryType::Interest => {
                if e.amount.raw() < 0 {
                    financing_interest = financing_interest.checked_add(e.amount)?;
                } else if e.amount.raw() > 0 {
                    interest_income = interest_income.checked_add(e.amount)?;
                }
            }
            EntryType::Dividend => {
                dividends = dividends.checked_add(e.amount)?;
            }
            EntryType::Coupon => {
                coupons = coupons.checked_add(e.amount)?;
            }
            _ => {}
        }
    }

    let bps = if let Some(bps) = slippage_bps {
        bps.max(0.0)
    } else {
        if let Some(entry) = first_fill {
            let sym = symbols.and_then(|s| s.get(entry.fill.instrument as usize)).map_or("", String::as_str);
            let sym_str = if sym.is_empty() { entry.fill.instrument.to_string() } else { sym.to_string() };
            return Err(Error::InvalidArgument(format!(
                "attribution requires slippage for each fill; missing for {sym_str} at {}",
                entry.ts_ns
            )));
        }
        0.0
    };
    let slippage_cost_f64 = total_notional * (bps / 10_000.0);

    // 2. Instrument and direction aggregation over closed trades. Money sums stay exact, so the
    //    instruments' net adds up to `total_net_pnl` exactly in fixed point.
    #[derive(Default)]
    struct InstAgg {
        gross: Money,
        fees: Money,
        net: Money,
        trades: usize,
        wins: usize,
        losses: usize,
        long_pnl: Money,
        short_pnl: Money,
    }

    let mut inst_map: BTreeMap<InstrumentId, InstAgg> = BTreeMap::new();
    let mut direction = DirectionalAttribution::default();
    let mut gross_m = Money::ZERO;
    let mut closed_fees_m = Money::ZERO;
    let mut total_wins = 0usize;

    for t in trades {
        gross_m = gross_m.checked_add(t.gross)?;
        closed_fees_m = closed_fees_m.checked_add(t.fees)?;
        let (gross, fees, net) = (t.gross.to_f64(), t.fees.to_f64(), t.net.to_f64());
        let won = t.net.raw() > 0;
        if won {
            total_wins += 1;
        }

        let is_long = t.side > 0;
        if is_long {
            direction.long_gross_pnl += gross;
            direction.long_fees += fees;
            direction.long_net_pnl += net;
            direction.long_trades += 1;
            if won {
                direction.long_wins += 1;
            }
        } else {
            direction.short_gross_pnl += gross;
            direction.short_fees += fees;
            direction.short_net_pnl += net;
            direction.short_trades += 1;
            if won {
                direction.short_wins += 1;
            }
        }

        let entry = inst_map.entry(t.instrument).or_default();
        entry.gross = entry.gross.checked_add(t.gross)?;
        entry.fees = entry.fees.checked_add(t.fees)?;
        entry.net = entry.net.checked_add(t.net)?;
        entry.trades += 1;
        if won {
            entry.wins += 1;
        } else if t.net.raw() < 0 {
            entry.losses += 1;
        }
        if is_long {
            entry.long_pnl = entry.long_pnl.checked_add(t.net)?;
        } else {
            entry.short_pnl = entry.short_pnl.checked_add(t.net)?;
        }
    }

    if direction.long_trades > 0 {
        direction.long_win_rate = direction.long_wins as f64 / direction.long_trades as f64;
    }
    if direction.short_trades > 0 {
        direction.short_win_rate = direction.short_wins as f64 / direction.short_trades as f64;
    }

    let total_trades = trades.len();
    let overall_win_rate = if total_trades > 0 { total_wins as f64 / total_trades as f64 } else { 0.0 };

    let total_abs_net = inst_map.values().map(|v| v.net.to_f64().abs()).sum::<f64>();

    let mut instruments = Vec::new();
    for (inst_id, agg) in inst_map {
        let sym = symbols.and_then(|s| s.get(inst_id as usize)).cloned();
        let wr = if agg.trades > 0 { agg.wins as f64 / agg.trades as f64 } else { 0.0 };
        let net = agg.net.to_f64();
        let pnl_share = if total_abs_net > 0.0 { net / total_abs_net } else { 0.0 };

        instruments.push(InstrumentAttribution {
            instrument: inst_id,
            symbol: sym,
            gross_pnl: agg.gross.to_f64(),
            fees: agg.fees.to_f64(),
            net_pnl: net,
            trades_count: agg.trades,
            win_trades: agg.wins,
            loss_trades: agg.losses,
            win_rate: wr,
            long_pnl: agg.long_pnl.to_f64(),
            short_pnl: agg.short_pnl.to_f64(),
            pnl_share,
        });
    }

    // 3. Costs. Slippage is a memo line (already in fill prices); dividends and coupons are memo
    //    lines (already in trade gross).
    let financing_paid = financing_interest.checked_neg()?;
    let charged = commission_fees.checked_add(borrow_fees)?.checked_add(financing_paid)?;
    let costs = CostDecomposition {
        commission_fees: commission_fees.to_f64(),
        slippage_costs: slippage_cost_f64,
        borrow_fees: borrow_fees.to_f64(),
        financing_interest: financing_paid.to_f64(),
        interest_income: interest_income.to_f64(),
        dividends: dividends.to_f64(),
        coupons: coupons.to_f64(),
        total_costs: charged.to_f64(),
    };

    // 4. Waterfall bridge.
    let open_pnl = extraction.open_gross.checked_sub(extraction.open_fees)?;
    // Mark-to-market of positions still open, from the ledger's latest marks (zero for any
    // position never marked), so Net Account P&L reconciles with the equity change (D-014).
    let unrealized = ledger.unrealized_pnl()?;
    let (waterfall, trading_net, account) = waterfall(
        gross_m,
        closed_fees_m,
        open_pnl,
        borrow_fees,
        financing_paid,
        interest_income,
        unrealized,
    )?;

    Ok(PnlAttribution {
        total_gross_pnl: gross_m.to_f64(),
        total_fees: commission_fees.to_f64(),
        total_net_pnl: trading_net.to_f64(),
        open_position_pnl: open_pnl.to_f64(),
        total_account_pnl: account.to_f64(),
        unrealized_pnl: unrealized.to_f64(),
        total_trades,
        overall_win_rate,
        costs,
        direction,
        instruments,
        waterfall,
    })
}

/// Waterfall steps in display order, with whether each is a subtotal (a level drawn from zero).
const WATERFALL_ORDER: [(&str, bool); 9] = [
    ("Gross Trading P&L", true),
    ("Fees on Closed Trades", false),
    ("Trading Net P&L", true),
    ("Open Positions (Realized So Far)", false),
    ("Borrow Fees", false),
    ("Financing Interest", false),
    ("Interest Income", false),
    ("Unrealized P&L (Open Positions)", false),
    ("Net Account P&L", true),
];

/// Combines per-account attributions into one portfolio view (M11 Task 7).
///
/// This is a pure sum, not a re-run of the engine: every total, cost, direction and waterfall
/// amount is the sum of the inputs. Instruments merge by symbol (or by instrument id when no
/// symbol is known); a merged instrument's `instrument` is the first input's id, since ids are
/// per ledger. Win rates and `pnl_share` are recomputed from the merged counts and net P&L. The
/// waterfall keeps its order and subtotal flags, and its running totals are rebuilt from the
/// summed amounts, so the identities of each input carry over to the combined result.
///
/// Empty input returns `PnlAttribution::default()`.
pub fn combine_attributions(parts: &[PnlAttribution]) -> PnlAttribution {
    if parts.is_empty() {
        return PnlAttribution::default();
    }

    let sum = |f: fn(&PnlAttribution) -> f64| parts.iter().map(f).sum::<f64>();
    let sum_dir = |f: fn(&DirectionalAttribution) -> f64| parts.iter().map(|p| f(&p.direction)).sum::<f64>();
    let sum_dir_n = |f: fn(&DirectionalAttribution) -> usize| -> usize {
        parts.iter().map(|p| f(&p.direction)).sum::<usize>()
    };

    // Directional totals, with win rates recomputed from the merged counts.
    let mut direction = DirectionalAttribution {
        long_gross_pnl: sum_dir(|d| d.long_gross_pnl),
        long_fees: sum_dir(|d| d.long_fees),
        long_net_pnl: sum_dir(|d| d.long_net_pnl),
        long_trades: sum_dir_n(|d| d.long_trades),
        long_wins: sum_dir_n(|d| d.long_wins),
        short_gross_pnl: sum_dir(|d| d.short_gross_pnl),
        short_fees: sum_dir(|d| d.short_fees),
        short_net_pnl: sum_dir(|d| d.short_net_pnl),
        short_trades: sum_dir_n(|d| d.short_trades),
        short_wins: sum_dir_n(|d| d.short_wins),
        ..DirectionalAttribution::default()
    };
    if direction.long_trades > 0 {
        direction.long_win_rate = direction.long_wins as f64 / direction.long_trades as f64;
    }
    if direction.short_trades > 0 {
        direction.short_win_rate = direction.short_wins as f64 / direction.short_trades as f64;
    }

    let total_trades: usize = parts.iter().map(|p| p.total_trades).sum();
    let total_wins = direction.long_wins + direction.short_wins;
    let overall_win_rate = if total_trades > 0 { total_wins as f64 / total_trades as f64 } else { 0.0 };

    let costs = CostDecomposition {
        commission_fees: parts.iter().map(|p| p.costs.commission_fees).sum(),
        slippage_costs: parts.iter().map(|p| p.costs.slippage_costs).sum(),
        borrow_fees: parts.iter().map(|p| p.costs.borrow_fees).sum(),
        financing_interest: parts.iter().map(|p| p.costs.financing_interest).sum(),
        interest_income: parts.iter().map(|p| p.costs.interest_income).sum(),
        dividends: parts.iter().map(|p| p.costs.dividends).sum(),
        coupons: parts.iter().map(|p| p.costs.coupons).sum(),
        total_costs: parts.iter().map(|p| p.costs.total_costs).sum(),
    };

    // Instruments: merge by symbol, falling back to the instrument id when no symbol is known.
    let mut merged: BTreeMap<String, InstrumentAttribution> = BTreeMap::new();
    for part in parts {
        for inst in &part.instruments {
            let key = inst.symbol.clone().unwrap_or_else(|| format!("#{}", inst.instrument));
            let entry = merged.entry(key).or_insert_with(|| InstrumentAttribution {
                instrument: inst.instrument,
                symbol: inst.symbol.clone(),
                ..InstrumentAttribution::default()
            });
            entry.gross_pnl += inst.gross_pnl;
            entry.fees += inst.fees;
            entry.net_pnl += inst.net_pnl;
            entry.trades_count += inst.trades_count;
            entry.win_trades += inst.win_trades;
            entry.loss_trades += inst.loss_trades;
            entry.long_pnl += inst.long_pnl;
            entry.short_pnl += inst.short_pnl;
        }
    }
    let total_abs_net: f64 = merged.values().map(|i| i.net_pnl.abs()).sum();
    let mut instruments: Vec<InstrumentAttribution> = merged.into_values().collect();
    for inst in &mut instruments {
        inst.win_rate =
            if inst.trades_count > 0 { inst.win_trades as f64 / inst.trades_count as f64 } else { 0.0 };
        inst.pnl_share = if total_abs_net > 0.0 { inst.net_pnl / total_abs_net } else { 0.0 };
    }

    // Waterfall: sum each step by name, keep the canonical order and subtotal flags, and rebuild
    // running totals. A change step appears when any input has it; levels always appear.
    let mut waterfall = Vec::new();
    let mut running = 0.0f64;
    for (name, is_subtotal) in WATERFALL_ORDER {
        let present = parts.iter().any(|p| p.waterfall.iter().any(|s| s.name == name));
        if !is_subtotal && !present {
            continue;
        }
        let amount: f64 =
            parts.iter().flat_map(|p| p.waterfall.iter()).filter(|s| s.name == name).map(|s| s.amount).sum();
        running = if is_subtotal { amount } else { running + amount };
        waterfall.push(WaterfallStep {
            name: name.into(),
            amount,
            running_total: running,
            subtotal: is_subtotal,
        });
    }

    PnlAttribution {
        total_gross_pnl: sum(|p| p.total_gross_pnl),
        total_fees: sum(|p| p.total_fees),
        total_net_pnl: sum(|p| p.total_net_pnl),
        open_position_pnl: sum(|p| p.open_position_pnl),
        total_account_pnl: sum(|p| p.total_account_pnl),
        unrealized_pnl: sum(|p| p.unrealized_pnl),
        total_trades,
        overall_win_rate,
        costs,
        direction,
        instruments,
        waterfall,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use spectra_core::{Fill, LedgerConfig, Price, Qty, Side};

    fn make_test_ledger() -> Ledger {
        let mut l = Ledger::new(LedgerConfig {
            allow_short: true,
            allow_negative_cash: true,
            ..LedgerConfig::default()
        });
        l.deposit(Money::from_f64(100_000.0).unwrap(), 0).unwrap();

        // Trade 1: Long AAPL (inst 0), buy 100 @ 150, sell 100 @ 160 -> +$1,000 gross
        l.apply_fill(&Fill {
            instrument: 0,
            side: Side::Buy,
            price: Price::from_f64(150.0).unwrap(),
            qty: Qty::from_f64(100.0).unwrap(),
            fee: Money::from_f64(5.0).unwrap(),
            ts_ns: 1_000,
        })
        .unwrap();
        l.apply_fill(&Fill {
            instrument: 0,
            side: Side::Sell,
            price: Price::from_f64(160.0).unwrap(),
            qty: Qty::from_f64(100.0).unwrap(),
            fee: Money::from_f64(5.0).unwrap(),
            ts_ns: 2_000,
        })
        .unwrap();

        // Trade 2: Short MSFT (inst 1), sell 50 @ 300, buy 50 @ 310 -> -$500 gross
        l.apply_fill(&Fill {
            instrument: 1,
            side: Side::Sell,
            price: Price::from_f64(300.0).unwrap(),
            qty: Qty::from_f64(50.0).unwrap(),
            fee: Money::from_f64(3.0).unwrap(),
            ts_ns: 3_000,
        })
        .unwrap();
        l.apply_fill(&Fill {
            instrument: 1,
            side: Side::Buy,
            price: Price::from_f64(310.0).unwrap(),
            qty: Qty::from_f64(50.0).unwrap(),
            fee: Money::from_f64(3.0).unwrap(),
            ts_ns: 4_000,
        })
        .unwrap();

        l
    }

    #[test]
    fn pnl_attribution_decomposes_instruments_and_direction() {
        let ledger = make_test_ledger();
        let symbols = vec!["AAPL".to_string(), "MSFT".to_string()];
        let attr = compute_pnl_attribution(&ledger, Some(&symbols), Some(5.0)).unwrap();

        assert_eq!(attr.total_trades, 2);
        assert!((attr.total_gross_pnl - 500.0).abs() < 1e-4);
        assert!((attr.total_fees - 16.0).abs() < 1e-4);
        assert!((attr.overall_win_rate - 0.5).abs() < 1e-4);

        // Directional attribution
        assert_eq!(attr.direction.long_trades, 1);
        assert_eq!(attr.direction.long_wins, 1);
        assert!((attr.direction.long_gross_pnl - 1000.0).abs() < 1e-4);
        assert!((attr.direction.long_net_pnl - 990.0).abs() < 1e-4);

        assert_eq!(attr.direction.short_trades, 1);
        assert_eq!(attr.direction.short_wins, 0);
        assert!((attr.direction.short_gross_pnl - (-500.0)).abs() < 1e-4);
        assert!((attr.direction.short_net_pnl - (-506.0)).abs() < 1e-4);

        // Instruments attribution
        assert_eq!(attr.instruments.len(), 2);
        let aapl = &attr.instruments[0];
        assert_eq!(aapl.symbol.as_deref(), Some("AAPL"));
        assert!((aapl.net_pnl - 990.0).abs() < 1e-4);

        let msft = &attr.instruments[1];
        assert_eq!(msft.symbol.as_deref(), Some("MSFT"));
        assert!((msft.net_pnl - (-506.0)).abs() < 1e-4);

        // Waterfall
        assert!(!attr.waterfall.is_empty());
        assert_eq!(attr.waterfall[0].name, "Gross Trading P&L");
        assert!((attr.waterfall[0].amount - 500.0).abs() < 1e-4);

        let json = attr.to_json();
        assert!(json.dump().contains("waterfall"));
        assert!(json.dump().contains("direction"));
    }

    fn approx(a: f64, b: f64) -> bool {
        (a - b).abs() < 1e-6
    }

    /// Ledger with one open long AAPL position (no closed trade), so open P&L is non-zero.
    fn make_open_ledger() -> Ledger {
        let mut l = Ledger::new(LedgerConfig {
            allow_short: true,
            allow_negative_cash: true,
            ..LedgerConfig::default()
        });
        l.deposit(Money::from_f64(100_000.0).unwrap(), 0).unwrap();
        l.apply_fill(&Fill {
            instrument: 0,
            side: Side::Buy,
            price: Price::from_f64(100.0).unwrap(),
            qty: Qty::from_f64(10.0).unwrap(),
            fee: Money::from_f64(1.0).unwrap(),
            ts_ns: 1_000,
        })
        .unwrap();
        l
    }

    fn attr_of(ledger: &Ledger, symbols: &[String]) -> PnlAttribution {
        compute_pnl_attribution(ledger, Some(symbols), Some(5.0)).unwrap()
    }

    #[test]
    fn combine_empty_returns_default() {
        assert_eq!(combine_attributions(&[]), PnlAttribution::default());
    }

    #[test]
    fn open_position_marked_to_market_reconciles_account_pnl_with_equity() {
        // Buy 10 @ 100 (fee 1), then the mark rises to 130: the position has not been
        // closed, so realized/trading P&L is ~0, but the account is up ~300 on paper.
        let mut l = make_open_ledger();
        l.mark(0, Price::from_f64(130.0).unwrap()).unwrap();

        let symbols = vec!["AAPL".to_string()];
        let a = compute_pnl_attribution(&l, Some(&symbols), Some(5.0)).unwrap();

        // Net Account P&L must equal what the account actually made: equity less deposits.
        let made = (l.equity().unwrap().checked_sub(l.net_deposits()).unwrap()).to_f64();
        assert!(approx(a.total_account_pnl, made), "account {} vs equity change {made}", a.total_account_pnl);

        // The gain is the unrealized mark-to-market (10 * (130 - 100) = 300), and the
        // realized closed-trade P&L is still zero.
        assert!(approx(a.unrealized_pnl, 300.0), "unrealized {}", a.unrealized_pnl);
        assert!(approx(a.total_net_pnl, 0.0), "closed-trade net {}", a.total_net_pnl);

        // The waterfall now carries the mark-to-market step and ends at the account total.
        let step = a
            .waterfall
            .iter()
            .find(|s| s.name == "Unrealized P&L (Open Positions)")
            .expect("unrealized step present when marked");
        assert!(approx(step.amount, 300.0));
        let last = a.waterfall.last().unwrap();
        assert_eq!(last.name, "Net Account P&L");
        assert!(approx(last.running_total, a.total_account_pnl));
    }

    #[test]
    fn combine_sums_totals_and_keeps_identities() {
        let syms = vec!["AAPL".to_string(), "MSFT".to_string()];
        let a = attr_of(&make_test_ledger(), &syms);
        let b = attr_of(&make_open_ledger(), &syms);
        let c = combine_attributions(&[a.clone(), b.clone()]);

        assert!(approx(c.total_gross_pnl, a.total_gross_pnl + b.total_gross_pnl));
        assert!(approx(c.total_fees, a.total_fees + b.total_fees));
        assert!(approx(c.total_net_pnl, a.total_net_pnl + b.total_net_pnl));
        assert!(approx(c.open_position_pnl, a.open_position_pnl + b.open_position_pnl));
        assert!(approx(c.total_account_pnl, a.total_account_pnl + b.total_account_pnl));
        assert_eq!(c.total_trades, a.total_trades + b.total_trades);

        // Identities on the combined result.
        // Trading Net = Gross less closed-trade fees (total_fees also covers open positions).
        let closed_fees =
            c.waterfall.iter().find(|s| s.name == "Fees on Closed Trades").map_or(0.0, |s| s.amount);
        assert!(approx(c.total_net_pnl, c.total_gross_pnl + closed_fees));
        let account =
            c.total_net_pnl + c.open_position_pnl - c.costs.borrow_fees - c.costs.financing_interest
                + c.costs.interest_income
                + c.unrealized_pnl;
        assert!(approx(c.total_account_pnl, account));
        assert!(approx(c.unrealized_pnl, a.unrealized_pnl + b.unrealized_pnl));

        // Waterfall: subtotal flags and running totals hold.
        let names: Vec<&str> = c.waterfall.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names.first(), Some(&"Gross Trading P&L"));
        assert_eq!(names.last(), Some(&"Net Account P&L"));
        let last = c.waterfall.last().unwrap();
        assert!(last.subtotal);
        assert!(approx(last.running_total, c.total_account_pnl));
        let trading = c.waterfall.iter().find(|s| s.name == "Trading Net P&L").unwrap();
        assert!(trading.subtotal);
        assert!(approx(trading.running_total, c.total_net_pnl));
    }

    #[test]
    fn combine_merges_instruments_and_recomputes_shares() {
        let syms = vec!["AAPL".to_string(), "MSFT".to_string()];
        let a = attr_of(&make_test_ledger(), &syms);
        let c = combine_attributions(&[a.clone(), a.clone()]);

        assert_eq!(c.instruments.len(), 2);
        let aapl = c.instruments.iter().find(|i| i.symbol.as_deref() == Some("AAPL")).unwrap();
        let msft = c.instruments.iter().find(|i| i.symbol.as_deref() == Some("MSFT")).unwrap();
        assert!(approx(aapl.net_pnl, 2.0 * 990.0));
        assert!(approx(msft.net_pnl, 2.0 * -506.0));
        assert_eq!(aapl.trades_count, 2);
        assert_eq!(aapl.win_trades, 2);
        assert!(approx(aapl.win_rate, 1.0));
        assert!(approx(msft.win_rate, 0.0));

        // Shares use the merged absolute net, so they sum to |net| / total |net| per instrument.
        let total_abs = 2.0 * 990.0 + 2.0 * 506.0;
        assert!(approx(aapl.pnl_share, 1980.0 / total_abs));
        assert!(approx(msft.pnl_share, -1012.0 / total_abs));
        let share_sum: f64 = c.instruments.iter().map(|i| i.pnl_share.abs()).sum();
        assert!(approx(share_sum, 1.0));
    }
}

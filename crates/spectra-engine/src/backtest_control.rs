//! Execution limits, cancellation, progress reporting, and control errors for backtest runs.

use std::fmt;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use spectra_core::Error;

/// Size and time limits for one run. `None` means unlimited.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct RunLimits {
    /// Maximum number of bars (all instruments together).
    pub max_bars: Option<usize>,
    /// Maximum number of distinct instruments.
    pub max_instruments: Option<usize>,
    /// Maximum wall-clock time for the run, checked every few timestamps.
    pub max_wall_time: Option<Duration>,
}

/// How far a run has got.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Progress {
    /// Bars processed so far (all instruments).
    pub bars_done: usize,
    /// Bars in the dataset.
    pub bars_total: usize,
    /// Timestamps processed so far.
    pub timestamps_done: usize,
}

impl Progress {
    /// Share of bars processed, in `[0, 1]`.
    pub fn fraction(&self) -> f64 {
        if self.bars_total == 0 {
            1.0
        } else {
            self.bars_done as f64 / self.bars_total as f64
        }
    }
}

/// Optional controls for [`crate::backtest::run_backtest_controlled`]: limits, a cancel flag
/// and a progress callback. None of them changes the simulation, so a run that
/// completes has the same fingerprints as [`crate::backtest::run_backtest`].
#[derive(Default)]
pub struct RunControl<'a> {
    /// Size and time limits.
    pub limits: RunLimits,
    /// Checked before every timestamp; when set the run stops with
    /// [`RunError::Cancelled`].
    pub cancel: Option<&'a AtomicBool>,
    /// Called every `progress_every` timestamps and once at the end.
    pub progress: Option<&'a mut dyn FnMut(Progress)>,
    /// Timestamps between progress calls (0 is treated as 1).
    pub progress_every: usize,
}

impl fmt::Debug for RunControl<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("RunControl")
            .field("limits", &self.limits)
            .field("cancel", &self.cancel.map(|c| c.load(Ordering::Relaxed)))
            .field("progress", &self.progress.is_some())
            .field("progress_every", &self.progress_every)
            .finish()
    }
}

/// Why a controlled run stopped without a result.
#[derive(Debug, Clone, PartialEq)]
pub enum RunError {
    /// The cancel flag was set.
    Cancelled(Progress),
    /// The run took longer than [`RunLimits::max_wall_time`].
    TimedOut(Progress),
    /// The dataset is larger than [`RunLimits`] allow; nothing was simulated.
    TooLarge(String),
    /// The engine refused the input or failed (same errors as [`crate::backtest::run_backtest`]).
    Engine(Error),
}

impl fmt::Display for RunError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Cancelled(p) => write!(f, "run cancelled after {} of {} bars", p.bars_done, p.bars_total),
            Self::TimedOut(p) => {
                write!(f, "run exceeded its time limit after {} of {} bars", p.bars_done, p.bars_total)
            }
            Self::TooLarge(s) => f.write_str(s),
            Self::Engine(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for RunError {}

impl From<Error> for RunError {
    fn from(e: Error) -> Self {
        Self::Engine(e)
    }
}

impl From<spectra_core::ArithmeticError> for RunError {
    fn from(e: spectra_core::ArithmeticError) -> Self {
        Self::Engine(e.into())
    }
}

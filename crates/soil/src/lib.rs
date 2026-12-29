//! One-dimensional Richards equation in a vertical soil column.
//!
//! Mixed form solved implicitly with the modified Picard iteration of Celia, Bouloutas and Zarba
//! (Water Resources Research 26, 1990), which conserves water to the tolerance of the iteration.
//! Depth grows downward; lengths are metres, time days, fluxes metres of water per day,
//! positive downward.

mod hydraulic;

pub use hydraulic::{Curve, Texture};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error {
    Invalid(&'static str),
    /// The iteration did not converge even with the smallest time step.
    NoConvergence,
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::Invalid(why) => f.write_str(why),
            Error::NoConvergence => f.write_str("the soil water solution did not converge"),
        }
    }
}

impl std::error::Error for Error {}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Bottom {
    /// Water leaves under gravity alone.
    FreeDrainage,
    /// Fixed head at the lower face: zero is a water table, from which water can rise.
    Head(f64),
    Closed,
}

/// Water uptake by roots, reduced by the piecewise linear stress function of Feddes et al.
/// (1978): none wetter than `wet_stop`, full between `wet_full` and `dry_full`, none drier than
/// `dry_stop` (heads in metres, decreasing).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Roots {
    pub depth_m: f64,
    pub wet_stop: f64,
    pub wet_full: f64,
    pub dry_full: f64,
    pub dry_stop: f64,
}

impl Roots {
    fn stress(&self, h: f64) -> f64 {
        if h >= self.wet_stop || h <= self.dry_stop {
            0.0
        } else if h > self.wet_full {
            (self.wet_stop - h) / (self.wet_stop - self.wet_full)
        } else if h >= self.dry_full {
            1.0
        } else {
            (h - self.dry_stop) / (self.dry_full - self.dry_stop)
        }
    }
}

/// What happens at the surface and in the root zone during a period.
#[derive(Clone, Copy, Debug)]
pub struct Weather {
    /// Rain plus irrigation minus potential soil evaporation, m/day (positive enters).
    pub surface_flux: f64,
    /// Potential transpiration, m/day.
    pub transpiration: f64,
}

/// Where the water went, in metres of water.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Totals {
    /// Entered through the surface (negative: net evaporation).
    pub surface: f64,
    /// Offered at the surface that the soil could not take.
    pub runoff: f64,
    /// Left through the bottom (negative: capillary rise).
    pub drainage: f64,
    /// Taken up by roots.
    pub uptake: f64,
}

/// Head below which evaporation stops drawing water from the surface, metres.
const DRIEST_SURFACE: f64 = -150.0;
const TOLERANCE: f64 = 1e-9;
const MAX_ITERATIONS: usize = 30;
const SMALLEST_STEP: f64 = 1e-9;

#[derive(Clone, Debug)]
pub struct Column {
    curve: Curve,
    dz: f64,
    head: Vec<f64>,
    bottom: Bottom,
    totals: Totals,
    step: f64,
}

#[derive(Clone, Copy, PartialEq)]
enum Top {
    Flux(f64),
    Head(f64),
}

struct Solved {
    head: Vec<f64>,
    inflow: f64,
    outflow: f64,
    uptake: f64,
    iterations: usize,
}

impl Column {
    /// `cells` equal cells covering `depth_m`, all at head `head_m`.
    pub fn new(
        curve: Curve,
        depth_m: f64,
        cells: usize,
        head_m: f64,
        bottom: Bottom,
    ) -> Result<Self, Error> {
        if cells < 2 || !(depth_m > 0.0 && depth_m.is_finite()) || !head_m.is_finite() {
            return Err(Error::Invalid("column needs a depth, two cells and a head"));
        }
        Ok(Self {
            curve,
            dz: depth_m / cells as f64,
            head: vec![head_m; cells],
            bottom,
            totals: Totals::default(),
            step: 1e-4,
        })
    }

    /// Depth of the centre of cell `i`.
    pub fn depth_m(&self, i: usize) -> f64 {
        (i as f64 + 0.5) * self.dz
    }

    pub fn head_m(&self) -> &[f64] {
        &self.head
    }

    pub fn set_head(&mut self, head: impl Fn(f64) -> f64) {
        for i in 0..self.head.len() {
            self.head[i] = head(self.depth_m(i));
        }
    }

    pub fn content(&self) -> Vec<f64> {
        self.head.iter().map(|&h| self.curve.content(h)).collect()
    }

    /// Water held in the column, metres.
    pub fn water_m(&self) -> f64 {
        self.head
            .iter()
            .map(|&h| self.curve.content(h))
            .sum::<f64>()
            * self.dz
    }

    pub fn totals(&self) -> Totals {
        self.totals
    }

    /// Advance `days` under constant weather, choosing time steps by how hard each one is.
    pub fn advance(
        &mut self,
        weather: Weather,
        roots: Option<Roots>,
        days: f64,
        max_step: f64,
    ) -> Result<(), Error> {
        if !(days >= 0.0 && max_step > 0.0 && weather.surface_flux.is_finite())
            || !(weather.transpiration >= 0.0 && weather.transpiration.is_finite())
        {
            return Err(Error::Invalid("weather and duration must be finite"));
        }
        let mut left = days;
        while left > 1e-12 {
            let dt = self.step.min(max_step).min(left);
            match self.solve(weather, roots, dt) {
                Some(solved) => {
                    self.head = solved.head;
                    let entered = solved.inflow * dt;
                    self.totals.surface += entered;
                    if weather.surface_flux > 0.0 {
                        self.totals.runoff += (weather.surface_flux * dt - entered).max(0.0);
                    }
                    self.totals.drainage += solved.outflow * dt;
                    self.totals.uptake += solved.uptake * dt;
                    left -= dt;
                    if solved.iterations <= 7 {
                        self.step = (dt * 1.5).max(self.step);
                    } else if solved.iterations >= 15 {
                        self.step = dt * 0.6;
                    }
                }
                None => {
                    self.step = dt * 0.25;
                    if self.step < SMALLEST_STEP {
                        return Err(Error::NoConvergence);
                    }
                }
            }
        }
        Ok(())
    }

    /// One implicit step: a prescribed surface flux, unless that would pond water or dry the
    /// surface past what evaporation can, in which case the surface head is prescribed instead.
    fn solve(&self, weather: Weather, roots: Option<Roots>, dt: f64) -> Option<Solved> {
        let flux = weather.surface_flux;
        let limit = if flux >= 0.0 { 0.0 } else { DRIEST_SURFACE };
        let by_flux = self.picard(Top::Flux(flux), weather, roots, dt);
        if let Some(solved) = &by_flux {
            // Head at the surface face implied by the flux.
            let h = solved.head[0];
            let k = self.curve.conductivity(h);
            let surface = h + 0.5 * self.dz * (flux / k - 1.0);
            let within = if flux >= 0.0 {
                surface <= limit
            } else {
                surface >= limit
            };
            if within {
                return by_flux;
            }
        }
        let held = self.picard(Top::Head(limit), weather, roots, dt)?;
        // The held head may not move more water than was offered.
        let exceeds = if flux >= 0.0 {
            held.inflow > flux
        } else {
            held.inflow < flux
        };
        if exceeds { by_flux } else { Some(held) }
    }

    fn picard(&self, top: Top, weather: Weather, roots: Option<Roots>, dt: f64) -> Option<Solved> {
        let n = self.head.len();
        let dz = self.dz;
        let old: Vec<f64> = self.head.iter().map(|&h| self.curve.content(h)).collect();
        // Uptake is taken from the state at the start of the step.
        let sink: Vec<f64> = match roots {
            Some(r) => {
                // Root density falling linearly to zero at the rooting depth.
                let weight: Vec<f64> = (0..n)
                    .map(|i| (1.0 - self.depth_m(i) / r.depth_m).max(0.0))
                    .collect();
                let total: f64 = weight.iter().sum::<f64>() * dz;
                if total > 0.0 {
                    (0..n)
                        .map(|i| weather.transpiration * weight[i] / total * r.stress(self.head[i]))
                        .collect()
                } else {
                    vec![0.0; n]
                }
            }
            None => vec![0.0; n],
        };
        let mut head = self.head.clone();
        let (mut diag, mut lower, mut upper, mut rhs) =
            (vec![0.0; n], vec![0.0; n], vec![0.0; n], vec![0.0; n]);
        for iteration in 1..=MAX_ITERATIONS {
            let k: Vec<f64> = head.iter().map(|&h| self.curve.conductivity(h)).collect();
            // Face conductivities: arithmetic mean of the neighbours.
            let face: Vec<f64> = (0..n - 1).map(|i| 0.5 * (k[i] + k[i + 1])).collect();
            let top_k = match top {
                Top::Head(h) => 0.5 * (self.curve.conductivity(h) + k[0]),
                Top::Flux(_) => 0.0,
            };
            // Downward flux through the face above cell i, at the current iterate.
            let above = |i: usize, head: &[f64]| -> f64 {
                if i == 0 {
                    match top {
                        Top::Flux(q) => q,
                        Top::Head(h) => top_k * (1.0 - (head[0] - h) / (0.5 * dz)),
                    }
                } else {
                    face[i - 1] * (1.0 - (head[i] - head[i - 1]) / dz)
                }
            };
            let bottom_k = match self.bottom {
                Bottom::Head(h) => 0.5 * (self.curve.conductivity(h) + k[n - 1]),
                _ => k[n - 1],
            };
            let below_last = |head: &[f64]| -> f64 {
                match self.bottom {
                    Bottom::FreeDrainage => bottom_k,
                    Bottom::Head(h) => bottom_k * (1.0 - (h - head[n - 1]) / (0.5 * dz)),
                    Bottom::Closed => 0.0,
                }
            };
            for i in 0..n {
                let store = self.curve.capacity(head[i]) * dz / dt;
                let up = if i > 0 {
                    face[i - 1] / dz
                } else if matches!(top, Top::Head(_)) {
                    top_k / (0.5 * dz)
                } else {
                    0.0
                };
                let down = if i + 1 < n {
                    face[i] / dz
                } else if matches!(self.bottom, Bottom::Head(_)) {
                    bottom_k / (0.5 * dz)
                } else {
                    0.0
                };
                let out = if i + 1 < n {
                    above(i + 1, &head)
                } else {
                    below_last(&head)
                };
                diag[i] = store + up + down;
                lower[i] = if i > 0 { -up } else { 0.0 };
                upper[i] = if i + 1 < n { -down } else { 0.0 };
                // Residual of the water balance of the cell; the unknown is the head correction.
                rhs[i] = above(i, &head)
                    - out
                    - sink[i] * dz
                    - (self.curve.content(head[i]) - old[i]) * dz / dt;
            }
            for i in 1..n {
                let factor = lower[i] / diag[i - 1];
                diag[i] -= factor * upper[i - 1];
                rhs[i] -= factor * rhs[i - 1];
            }
            let mut next = 0.0;
            let mut change: f64 = 0.0;
            for i in (0..n).rev() {
                next = (rhs[i] - upper[i] * next) / diag[i];
                // A bounded correction keeps very dry, steep curves from overshooting.
                let bounded = next.clamp(-10.0, 10.0);
                let before = self.curve.content(head[i]);
                head[i] += bounded;
                change = change
                    .max((self.curve.content(head[i]) - before).abs())
                    .max(1e-4 * bounded.abs());
                if !head[i].is_finite() {
                    return None;
                }
            }
            if change < TOLERANCE {
                // Fluxes and storage of the accepted state balance to the tolerance.
                let gained: f64 = (0..n)
                    .map(|i| (self.curve.content(head[i]) - old[i]) * dz / dt)
                    .sum();
                let uptake: f64 = sink.iter().sum::<f64>() * dz;
                let outflow = below_last(&head);
                let inflow = match top {
                    Top::Flux(q) => q,
                    Top::Head(_) => gained + outflow + uptake,
                };
                return Some(Solved {
                    head,
                    inflow,
                    outflow,
                    uptake,
                    iterations: iteration,
                });
            }
        }
        None
    }
}

//! Water retention and conductivity curves. Heads are in metres (negative when unsaturated),
//! conductivity in metres per day.

/// Smallest slope of the retention curve used by the solver, 1/m: saturated cells store a
/// little water elastically, which keeps the linear system regular.
const STORAGE: f64 = 1e-9;
/// Air entry head of the van Genuchten curves, m. Without it the conductivity of fine soils
/// (`n` < 2) has an unbounded slope at saturation and the iteration cannot settle (Vogel et al.
/// 2001; Ippisch et al., Advances in Water Resources 29, 2006).
const AIR_ENTRY: f64 = -0.02;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Curve {
    /// van Genuchten (1980) retention with Mualem (1976) conductivity; `alpha` in 1/m.
    VanGenuchten {
        residual: f64,
        saturated: f64,
        alpha: f64,
        n: f64,
        conductivity: f64,
    },
    /// Gardner (1958) exponential soil, for which exact solutions exist.
    Gardner {
        residual: f64,
        saturated: f64,
        alpha: f64,
        conductivity: f64,
    },
}

impl Curve {
    /// Volumetric water content at head `h`.
    pub fn content(&self, h: f64) -> f64 {
        match *self {
            Curve::VanGenuchten {
                residual,
                saturated,
                alpha,
                n,
                ..
            } => {
                if h >= AIR_ENTRY {
                    saturated
                } else {
                    let m = 1.0 - 1.0 / n;
                    let entry = (1.0 + (alpha * -AIR_ENTRY).powf(n)).powf(-m);
                    let se = (1.0 + (alpha * -h).powf(n)).powf(-m) / entry;
                    residual + (saturated - residual) * se
                }
            }
            Curve::Gardner {
                residual,
                saturated,
                alpha,
                ..
            } => residual + (saturated - residual) * (alpha * h.min(0.0)).exp(),
        }
    }

    /// Slope of the content with respect to the head, 1/m.
    pub fn capacity(&self, h: f64) -> f64 {
        let slope = match *self {
            Curve::VanGenuchten {
                residual,
                saturated,
                alpha,
                n,
                ..
            } => {
                if h >= AIR_ENTRY {
                    0.0
                } else {
                    let m = 1.0 - 1.0 / n;
                    let entry = (1.0 + (alpha * -AIR_ENTRY).powf(n)).powf(-m);
                    let x = (alpha * -h).powf(n);
                    (saturated - residual) / entry * m * n * x / -h * (1.0 + x).powf(-m - 1.0)
                }
            }
            Curve::Gardner {
                residual,
                saturated,
                alpha,
                ..
            } => {
                if h >= 0.0 {
                    0.0
                } else {
                    (saturated - residual) * alpha * (alpha * h).exp()
                }
            }
        };
        slope + STORAGE
    }

    /// Hydraulic conductivity at head `h`, m/day.
    pub fn conductivity(&self, h: f64) -> f64 {
        match *self {
            Curve::VanGenuchten {
                alpha,
                n,
                conductivity,
                ..
            } => {
                if h >= AIR_ENTRY {
                    conductivity
                } else {
                    let m = 1.0 - 1.0 / n;
                    // 1 - (1 - S^(1/m))^m at x = (alpha |h|)^n, where S^(1/m) = 1 / (1 + x),
                    // written so that dry soil does not cancel to zero.
                    let mualem = |x: f64| -(m * (-1.0 / (1.0 + x)).ln_1p()).exp_m1();
                    let x = (alpha * -h).powf(n);
                    let x_entry = (alpha * -AIR_ENTRY).powf(n);
                    let se = (1.0 + x).powf(-m) / (1.0 + x_entry).powf(-m);
                    let ratio = mualem(x) / mualem(x_entry);
                    conductivity * se.sqrt() * ratio * ratio
                }
            }
            Curve::Gardner {
                alpha,
                conductivity,
                ..
            } => conductivity * (alpha * h.min(0.0)).exp(),
        }
    }

    /// Average values by texture class from Carsel and Parrish, Water Resources Research 24
    /// (1988). A class average, not a measurement of any field.
    pub fn texture(name: Texture) -> Curve {
        let (residual, saturated, alpha, n, conductivity) = match name {
            Texture::Sand => (0.045, 0.43, 14.5, 2.68, 7.128),
            Texture::LoamySand => (0.057, 0.41, 12.4, 2.28, 3.502),
            Texture::SandyLoam => (0.065, 0.41, 7.5, 1.89, 1.061),
            Texture::Loam => (0.078, 0.43, 3.6, 1.56, 0.2496),
            Texture::SiltLoam => (0.067, 0.45, 2.0, 1.41, 0.108),
            Texture::ClayLoam => (0.095, 0.41, 1.9, 1.31, 0.0624),
            Texture::Clay => (0.068, 0.38, 0.8, 1.09, 0.048),
        };
        Curve::VanGenuchten {
            residual,
            saturated,
            alpha,
            n,
            conductivity,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Texture {
    Sand,
    LoamySand,
    SandyLoam,
    Loam,
    SiltLoam,
    ClayLoam,
    Clay,
}

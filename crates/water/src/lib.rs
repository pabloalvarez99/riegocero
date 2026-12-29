//! Crop water demand, after FAO Irrigation and Drainage Paper 56.
//!
//! Every result is a [`Range`], and every assumption made on the way is listed
//! in [`Plan::missing`]. The range covers missing inputs and how well the
//! irrigation system delivers water. It does not cover the error of the FAO-56
//! method or of its tabulated crop coefficients.

mod crop;
mod et0;
mod plan;

pub use crop::{CROPS, Crop};
pub use et0::{Day, Et0, et0};
pub use plan::{ERROR_PCT, Flow, Plan, Request, Soil, Stage, System, plan};

/// A low, central and high value of the same quantity.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Range {
    pub low: f64,
    pub mid: f64,
    pub high: f64,
}

/// Something the caller did not provide, so an assumption or a range stands in.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Missing {
    Humidity,
    Wind,
    Solar,
    System,
    Flow,
    Soil,
}

impl Missing {
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            Self::Humidity => "humidity",
            Self::Wind => "wind",
            Self::Solar => "solar",
            Self::System => "system",
            Self::Flow => "flow",
            Self::Soil => "soil",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error {
    /// A number is not finite or lies outside what is physically possible.
    Invalid(&'static str),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let Self::Invalid(field) = self;
        write!(f, "invalid value for {field}")
    }
}

impl std::error::Error for Error {}

fn check(field: &'static str, value: f64, low: f64, high: f64) -> Result<(), Error> {
    if value >= low && value <= high {
        Ok(())
    } else {
        Err(Error::Invalid(field))
    }
}

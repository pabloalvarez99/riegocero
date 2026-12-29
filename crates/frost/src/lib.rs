//! Radiative cooling and cold air pooling.

pub mod conduction;
pub mod drainage;
pub mod night;
pub mod surface;
mod terrain;

pub use night::{Hour, Night, Snapshot, physics};
pub use terrain::Terrain;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error {
    /// The input cannot be used; the text says why.
    Invalid(&'static str),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::Invalid(why) => f.write_str(why),
        }
    }
}

impl std::error::Error for Error {}

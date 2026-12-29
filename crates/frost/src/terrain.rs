//! Elevation grid, rows ordered north to south.

use crate::Error;

/// Regular grid of ground elevations in metres with square cells.
#[derive(Clone, Debug, PartialEq)]
pub struct Terrain {
    nx: usize,
    ny: usize,
    cell_m: f64,
    elevation_m: Vec<f32>,
}

impl Terrain {
    /// `elevation_m` holds `nx * ny` finite values, west to east within north to south rows.
    pub fn new(nx: usize, ny: usize, cell_m: f64, elevation_m: Vec<f32>) -> Result<Self, Error> {
        if nx == 0 || ny == 0 || nx.checked_mul(ny) != Some(elevation_m.len()) {
            return Err(Error::Invalid(
                "grid size does not match the elevation values",
            ));
        }
        if !(cell_m.is_finite() && cell_m > 0.0) {
            return Err(Error::Invalid("cell size must be positive"));
        }
        if elevation_m.iter().any(|z| !z.is_finite()) {
            return Err(Error::Invalid("elevation has missing values"));
        }
        Ok(Self {
            nx,
            ny,
            cell_m,
            elevation_m,
        })
    }

    pub fn nx(&self) -> usize {
        self.nx
    }

    pub fn ny(&self) -> usize {
        self.ny
    }

    pub fn cell_m(&self) -> f64 {
        self.cell_m
    }

    pub fn elevation_m(&self) -> &[f32] {
        &self.elevation_m
    }

    pub fn index(&self, col: usize, row: usize) -> Option<usize> {
        (col < self.nx && row < self.ny).then(|| row * self.nx + col)
    }
}

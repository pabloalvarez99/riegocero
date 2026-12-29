//! Field vigour from Sentinel-2 Level-2A, reading only the pixels of the field.
//!
//! [`read`] takes three cloud-optimized GeoTIFFs (red, near infrared and the
//! scene classification) and a parcel outline, fetches the tiles that cover it
//! and returns NDVI statistics over the pixels the classification calls clear.
//! It reports how much of the field it could see, and refuses to describe a
//! field it mostly could not.

mod field;

pub use field::{Band, Outline, Scaling, Vigour, vigour};

use terreno_cog::{Cog, RangeSource};
use terreno_height::Utm;

#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    /// The outline is not a polygon, or is too large to be a parcel.
    Outline,
    /// The images are not the three bands of one UTM Sentinel-2 tile, or the
    /// field falls outside them.
    Image(&'static str),
    Read(terreno_cog::Error),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Outline => write!(f, "the outline is not a usable parcel"),
            Self::Image(why) => write!(f, "unusable image: {why}"),
            Self::Read(e) => e.fmt(f),
        }
    }
}

impl std::error::Error for Error {}

impl From<terreno_cog::Error> for Error {
    fn from(e: terreno_cog::Error) -> Self {
        Self::Read(e)
    }
}

/// The window of the image that covers the box, at full resolution.
fn window<S: RangeSource>(
    cog: &Cog<S>,
    [west, south, east, north]: [f64; 4],
) -> Result<Band, Error> {
    let level = cog.levels().first().ok_or(Error::Image("no pixels"))?;
    let t = level.transform;
    let col = ((west - t.x0) / t.dx).floor();
    let row = ((t.y0 - north) / t.dy).floor();
    let end_col = ((east - t.x0) / t.dx).ceil();
    let end_row = ((t.y0 - south) / t.dy).ceil();
    if col < 0.0 || row < 0.0 || end_col > level.width as f64 || end_row > level.height as f64 {
        return Err(Error::Image("the field leaves the tile"));
    }
    let (col, row) = (col as usize, row as usize);
    let width = end_col as usize - col;
    let height = end_row as usize - row;
    Ok(Band {
        west: t.x0 + col as f64 * t.dx,
        north: t.y0 - row as f64 * t.dy,
        pixel_m: t.dx,
        width,
        values: cog.read(0, col, row, width, height)?,
    })
}

/// Vigour of the field inside `outline` (longitude and latitude, degrees).
///
/// `scaling` turns digital numbers into reflectance and comes from the STAC
/// item of the scene: it changed with processing baseline 04.00.
pub fn read<S: RangeSource>(
    red: &Cog<S>,
    nir: &Cog<S>,
    classes: &Cog<S>,
    outline: &[(f64, f64)],
    scaling: Scaling,
) -> Result<Vigour, Error> {
    let epsg = red.epsg().ok_or(Error::Image("no coordinate system"))?;
    if nir.epsg() != Some(epsg) || classes.epsg() != Some(epsg) {
        return Err(Error::Image("bands in different coordinate systems"));
    }
    let utm = Utm::from_epsg(
        u32::from(epsg)
            .try_into()
            .map_err(|_| Error::Image("not UTM"))?,
    )
    .ok_or(Error::Image("not UTM"))?;
    let outline = Outline::new(
        outline
            .iter()
            .map(|&(lon, lat)| utm.forward(lon, lat))
            .collect(),
    )?;
    let bounds = outline.bounds();
    Ok(vigour(
        &window(red, bounds)?,
        &window(nir, bounds)?,
        &window(classes, bounds)?,
        &outline,
        scaling,
    ))
}

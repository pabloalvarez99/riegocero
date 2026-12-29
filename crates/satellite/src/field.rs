//! Statistics of the pixels inside a field. No file formats here.

use crate::Error;

/// Longest side of the box around a parcel, metres.
const MAX_SIDE_M: f64 = 5_000.0;
/// Fewer clear pixels than this (0.1 ha) describe nothing.
const MIN_PIXELS: usize = 10;
/// Share of the field that must be clear.
const MIN_CLEAR: f64 = 0.7;

/// A parcel in the metres of the image.
#[derive(Clone, Debug, PartialEq)]
pub struct Outline(Vec<(f64, f64)>);

impl Outline {
    pub fn new(corners: Vec<(f64, f64)>) -> Result<Self, Error> {
        let finite = corners.iter().all(|(x, y)| x.is_finite() && y.is_finite());
        let outline = Self(corners);
        if outline.0.len() < 3 || !finite {
            return Err(Error::Outline);
        }
        let [west, south, east, north] = outline.bounds();
        if east - west > MAX_SIDE_M || north - south > MAX_SIDE_M || east <= west || north <= south
        {
            return Err(Error::Outline);
        }
        Ok(outline)
    }

    /// West, south, east, north.
    #[must_use]
    pub fn bounds(&self) -> [f64; 4] {
        let start = [
            f64::INFINITY,
            f64::INFINITY,
            f64::NEG_INFINITY,
            f64::NEG_INFINITY,
        ];
        self.0.iter().fold(start, |[w, s, e, n], &(x, y)| {
            [w.min(x), s.min(y), e.max(x), n.max(y)]
        })
    }

    /// Even-odd rule.
    #[must_use]
    pub fn contains(&self, x: f64, y: f64) -> bool {
        let previous = self.0.iter().cycle().skip(self.0.len() - 1);
        self.0
            .iter()
            .zip(previous)
            .filter(|&(&(ax, ay), &(bx, by))| {
                (ay > y) != (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)
            })
            .count()
            % 2
            == 1
    }
}

/// A rectangle of one band, rows north to south.
#[derive(Clone, Debug)]
pub struct Band {
    /// Upper left corner of the first pixel.
    pub west: f64,
    pub north: f64,
    pub pixel_m: f64,
    pub width: usize,
    pub values: Vec<f32>,
}

impl Band {
    fn at(&self, x: f64, y: f64) -> Option<f32> {
        let col = ((x - self.west) / self.pixel_m).floor();
        let row = ((self.north - y) / self.pixel_m).floor();
        if col < 0.0 || row < 0.0 || col >= self.width as f64 {
            return None;
        }
        self.values
            .get(row as usize * self.width + col as usize)
            .copied()
    }
}

/// Reflectance is `digital number * scale + offset`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Scaling {
    pub scale: f64,
    pub offset: f64,
}

/// NDVI of a field on one date.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Vigour {
    /// 10 m pixels whose centre is inside the outline.
    pub pixels: usize,
    /// Share of them that could be seen (0 to 1).
    pub clear: f64,
    /// 10th, 50th and 90th percentile over the clear pixels. `None` when too
    /// little of the field was visible to say anything about it.
    pub ndvi: Option<[f64; 3]>,
}

/// Scene classification values that show the ground: vegetation, not vegetated
/// and unclassified. Shadows, clouds, cirrus, water, snow, dark and defective
/// pixels do not.
fn is_ground(class: f32) -> bool {
    class == 4.0 || class == 5.0 || class == 7.0
}

/// NDVI over the pixels of `red` whose centre lies inside the outline.
/// `classes` may be coarser (20 m).
#[must_use]
pub fn vigour(
    red: &Band,
    nir: &Band,
    classes: &Band,
    outline: &Outline,
    scaling: Scaling,
) -> Vigour {
    let mut pixels = 0;
    let mut values = Vec::new();
    for (i, &digital_red) in red.values.iter().enumerate() {
        let x = red.west + ((i % red.width) as f64 + 0.5) * red.pixel_m;
        let y = red.north - ((i / red.width) as f64 + 0.5) * red.pixel_m;
        if !outline.contains(x, y) {
            continue;
        }
        pixels += 1;
        if !classes.at(x, y).is_some_and(is_ground) {
            continue;
        }
        let Some(digital_nir) = nir.at(x, y) else {
            continue;
        };
        // Zero is "no data"; the reader may already have made it NaN.
        if !(digital_red > 0.0 && digital_nir > 0.0) {
            continue;
        }
        let r = (f64::from(digital_red) * scaling.scale + scaling.offset).max(0.0);
        let n = (f64::from(digital_nir) * scaling.scale + scaling.offset).max(0.0);
        if r + n > 0.0 {
            values.push((n - r) / (n + r));
        }
    }
    values.sort_by(f64::total_cmp);
    let clear = if pixels == 0 {
        0.0
    } else {
        values.len() as f64 / pixels as f64
    };
    let usable = values.len() >= MIN_PIXELS && clear >= MIN_CLEAR;
    let ndvi = usable
        .then(|| [0.1, 0.5, 0.9].map(|q| values[((values.len() - 1) as f64 * q).round() as usize]));
    Vigour {
        pixels,
        clear,
        ndvi,
    }
}

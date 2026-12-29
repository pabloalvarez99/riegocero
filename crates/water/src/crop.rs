//! Crop parameters, copied from FAO-56.
//!
//! `kc` and `height_m` come from table 12 (chapter 6); `root_m` and
//! `depletion` from table 22 (chapter 8). `root_m` is the smaller value of the
//! published range, which the table recommends for irrigation scheduling. Where
//! table 12 gives no initial value for a single crop, its group value is used.

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Crop {
    pub id: &'static str,
    /// The row of table 12 the values were read from.
    pub table_row: &'static str,
    /// Initial, mid-season and end-of-season crop coefficients.
    pub kc: [f64; 3],
    pub height_m: f64,
    pub root_m: f64,
    /// Fraction of the available soil water that can be used before stress.
    pub depletion: f64,
}

const fn crop(
    id: &'static str,
    table_row: &'static str,
    kc: [f64; 3],
    height_m: f64,
    root_m: f64,
    depletion: f64,
) -> Crop {
    Crop {
        id,
        table_row,
        kc,
        height_m,
        root_m,
        depletion,
    }
}

pub const CROPS: &[Crop] = &[
    crop(
        "table_grape",
        "Grapes, table or raisin",
        [0.30, 0.85, 0.45],
        2.0,
        1.0,
        0.35,
    ),
    crop(
        "wine_grape",
        "Grapes, wine",
        [0.30, 0.70, 0.45],
        1.75,
        1.0,
        0.45,
    ),
    crop(
        "avocado",
        "Avocado, no ground cover",
        [0.60, 0.85, 0.75],
        3.0,
        0.5,
        0.70,
    ),
    crop(
        "citrus",
        "Citrus, no ground cover, 50% canopy",
        [0.65, 0.60, 0.65],
        3.0,
        1.1,
        0.50,
    ),
    crop(
        "olive",
        "Olives, 40 to 60% canopy",
        [0.65, 0.70, 0.70],
        4.0,
        1.2,
        0.65,
    ),
    crop(
        "walnut",
        "Walnut orchard",
        [0.50, 1.10, 0.65],
        4.5,
        1.7,
        0.50,
    ),
    crop(
        "almond",
        "Almonds, no ground cover",
        [0.40, 0.90, 0.65],
        5.0,
        1.0,
        0.40,
    ),
    crop(
        "cherry",
        "Cherries, no ground cover, killing frost",
        [0.45, 0.95, 0.70],
        4.0,
        1.0,
        0.50,
    ),
    crop(
        "peach",
        "Stone fruit, no ground cover, killing frost",
        [0.45, 0.90, 0.65],
        3.0,
        1.0,
        0.50,
    ),
    crop(
        "alfalfa",
        "Alfalfa hay, averaged cutting effects",
        [0.40, 0.95, 0.90],
        0.7,
        1.0,
        0.55,
    ),
    crop("potato", "Potato", [0.50, 1.15, 0.75], 0.6, 0.4, 0.35),
    crop("tomato", "Tomato", [0.60, 1.15, 0.80], 0.6, 0.7, 0.40),
    crop("lettuce", "Lettuce", [0.70, 1.00, 0.95], 0.3, 0.3, 0.30),
];

impl Crop {
    #[must_use]
    pub fn from_id(id: &str) -> Option<&'static Self> {
        CROPS.iter().find(|c| c.id == id)
    }
}

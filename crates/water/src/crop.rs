//! Crop parameters from FAO-56, with the mid-season coefficient brought to what
//! is used in Chile.
//!
//! `kc` and `height_m` come from table 12 (chapter 6); `root_m` and
//! `depletion` from table 22 (chapter 8). `root_m` is the smaller value of the
//! published range, which the table recommends for irrigation scheduling. Where
//! table 12 gives no initial value for a single crop, its group value is used.
//!
//! In Chile two things override the mid-season value. Avocado uses the figures
//! INIA gives for adult orchards (Ferreyra and Sellés, Serie Actas INIA 41).
//! Every other crop the Comisión Nacional de Riego lists is kept within the
//! range it accepts for irrigation designs (Ley 18.450).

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
    /// The range of mid-season values accepted in Chile, when there is one.
    pub chile_mid: Option<[f64; 2]>,
    /// Measured in Chile: not corrected for the wind and dryness of the day.
    pub local: bool,
}

impl Crop {
    const fn within(mut self, low: f64, high: f64) -> Self {
        self.chile_mid = Some([low, high]);
        self
    }

    const fn measured(mut self) -> Self {
        self.local = true;
        self
    }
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
        chile_mid: None,
        local: false,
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
    )
    .within(1.00, 1.30),
    crop(
        "wine_grape",
        "Grapes, wine",
        [0.30, 0.70, 0.45],
        1.75,
        1.0,
        0.45,
    )
    .within(0.50, 0.60),
    crop(
        "avocado",
        "Avocado, INIA for adult orchards",
        [0.65, 0.75, 0.75],
        3.0,
        0.5,
        0.70,
    )
    .measured(),
    crop(
        "citrus",
        "Citrus, no ground cover, 50% canopy",
        [0.65, 0.60, 0.65],
        3.0,
        1.1,
        0.50,
    )
    .within(0.65, 0.90),
    crop(
        "lemon",
        "Citrus, no ground cover, 50% canopy",
        [0.65, 0.60, 0.65],
        3.0,
        1.1,
        0.50,
    )
    .within(0.60, 0.80),
    crop(
        "olive",
        "Olives, 40 to 60% canopy",
        [0.65, 0.70, 0.70],
        4.0,
        1.2,
        0.65,
    )
    .within(0.50, 0.80),
    crop(
        "walnut",
        "Walnut orchard",
        [0.50, 1.10, 0.65],
        4.5,
        1.7,
        0.50,
    )
    .within(0.90, 1.10),
    crop(
        "almond",
        "Almonds, no ground cover",
        [0.40, 0.90, 0.65],
        5.0,
        1.0,
        0.40,
    )
    .within(0.95, 1.05),
    crop(
        "cherry",
        "Apples, cherries, pears, no ground cover, killing frost",
        [0.45, 0.95, 0.70],
        4.0,
        1.0,
        0.50,
    )
    .within(1.00, 1.25),
    crop(
        "apple",
        "Apples, cherries, pears, no ground cover, killing frost",
        [0.45, 0.95, 0.70],
        4.0,
        1.0,
        0.50,
    )
    .within(1.05, 1.25),
    crop(
        "pear",
        "Apples, cherries, pears, no ground cover, killing frost",
        [0.45, 0.95, 0.70],
        4.0,
        1.0,
        0.50,
    )
    .within(1.00, 1.15),
    crop(
        "peach",
        "Stone fruit, no ground cover, killing frost",
        [0.45, 0.90, 0.65],
        3.0,
        1.0,
        0.50,
    )
    .within(1.00, 1.15),
    crop(
        "plum",
        "Stone fruit, no ground cover, killing frost",
        [0.45, 0.90, 0.65],
        3.0,
        1.0,
        0.50,
    )
    .within(0.90, 1.15),
    crop(
        "apricot",
        "Stone fruit, no ground cover, killing frost",
        [0.45, 0.90, 0.65],
        3.0,
        1.0,
        0.50,
    )
    .within(0.80, 1.15),
    crop("kiwi", "Kiwi", [0.40, 1.05, 1.05], 3.0, 0.7, 0.35).within(1.10, 1.20),
    crop(
        "blueberry",
        "Berries (bushes)",
        [0.30, 1.05, 0.50],
        1.5,
        0.6,
        0.50,
    )
    .within(0.60, 1.00),
    crop(
        "alfalfa",
        "Alfalfa hay, averaged cutting effects",
        [0.40, 0.95, 0.90],
        0.7,
        1.0,
        0.55,
    )
    .within(0.85, 1.00),
    crop("potato", "Potato", [0.50, 1.15, 0.75], 0.6, 0.4, 0.35).within(1.00, 1.10),
    crop("tomato", "Tomato", [0.60, 1.15, 0.80], 0.6, 0.7, 0.40).within(1.00, 1.10),
    crop("lettuce", "Lettuce", [0.70, 1.00, 0.95], 0.3, 0.3, 0.30),
    // Common on small irrigated farms (docs/crop-candidates.md has the counts). Table 12, pp. 110
    // and 111; table 22, pp. 163 and 164.
    crop(
        "maize",
        "Maize, Field (grain)",
        [0.30, 1.20, 0.35],
        2.0,
        1.0,
        0.55,
    )
    .within(1.00, 1.10),
    crop(
        "sweet_corn",
        "Maize, Sweet",
        [0.30, 1.15, 1.05],
        1.5,
        0.8,
        0.50,
    )
    .within(1.00, 1.10),
    crop(
        "dry_bean",
        "Beans, dry and Pulses",
        [0.40, 1.15, 0.35],
        0.4,
        0.6,
        0.45,
    ),
    crop(
        "green_bean",
        "Beans, green",
        [0.50, 1.05, 0.90],
        0.4,
        0.5,
        0.45,
    ),
    crop("onion", "Onions, dry", [0.70, 1.05, 0.75], 0.4, 0.3, 0.30),
    crop(
        "squash",
        "Pumpkin, Winter Squash",
        [0.50, 1.00, 0.80],
        0.4,
        1.0,
        0.35,
    ),
    crop(
        "zucchini",
        "Squash, Zucchini",
        [0.50, 0.95, 0.75],
        0.3,
        0.6,
        0.50,
    ),
];

impl Crop {
    #[must_use]
    pub fn from_id(id: &str) -> Option<&'static Self> {
        CROPS.iter().find(|c| c.id == id)
    }
}

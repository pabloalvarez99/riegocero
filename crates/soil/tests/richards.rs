use riegocero_soil::{Bottom, Column, Curve, Roots, Texture, Weather};

const DRY: Weather = Weather {
    surface_flux: 0.0,
    transpiration: 0.0,
};

/// Srivastava and Yeh (1991): transient flow over a water table in a Gardner soil after the
/// surface flux changes from `qa` to `qb`. Returns K/Ks at height `z` above the water table.
/// `z`, `length` in units of 1/alpha; `t` in units of (saturated - residual) / (alpha Ks).
fn exact(z: f64, t: f64, length: f64, qa: f64, qb: f64) -> f64 {
    let pi = std::f64::consts::PI;
    let mut sum = 0.0;
    for n in 1..200 {
        // Root of tan(x L) + 2 x = 0 in ((2n-1) pi / 2L, n pi / L).
        let (mut lo, mut hi) = (
            (f64::from(n) - 0.5) * pi / length + 1e-12,
            f64::from(n) * pi / length,
        );
        for _ in 0..80 {
            let mid = 0.5 * (lo + hi);
            if (mid * length).tan() + 2.0 * mid < 0.0 {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        let x = 0.5 * (lo + hi);
        sum += (x * z).sin() * (x * length).sin() * (-x * x * t).exp()
            / (1.0 + length / 2.0 + 2.0 * x * x * length);
    }
    qb - (qb - 1.0) * (-z).exp()
        - 4.0 * (qb - qa) * ((length - z) / 2.0).exp() * (-t / 4.0).exp() * sum
}

fn gardner_error(cells: usize, max_step: f64) -> f64 {
    let (ks, alpha, residual, saturated) = (1.0, 2.0, 0.06, 0.40);
    let curve = Curve::Gardner {
        residual,
        saturated,
        alpha,
        conductivity: ks,
    };
    let depth = 2.0;
    let (qa, qb) = (0.1, 0.7);
    let length = alpha * depth;
    let mut column = Column::new(curve, depth, cells, 0.0, Bottom::Head(0.0)).unwrap();
    // Start from the exact steady state under qa.
    column.set_head(|d| {
        let z: f64 = alpha * (depth - d);
        (qa - (qa - 1.0) * (-z).exp()).ln() / alpha
    });
    let t = 0.3;
    column
        .advance(
            Weather {
                surface_flux: qb * ks,
                transpiration: 0.0,
            },
            None,
            t,
            max_step,
        )
        .unwrap();
    let dimensionless = alpha * ks * t / (saturated - residual);
    column
        .head_m()
        .iter()
        .enumerate()
        .map(|(i, &h)| {
            let z = alpha * (depth - column.depth_m(i));
            let want = exact(z, dimensionless, length, qa, qb);
            (curve.conductivity(h) / ks - want).abs()
        })
        .fold(0.0, f64::max)
}

#[test]
fn matches_the_exact_transient_solution_and_converges() {
    let errors = [
        gardner_error(20, 0.02),
        gardner_error(40, 0.005),
        gardner_error(80, 0.00125),
    ];
    println!("{errors:?}");
    // Halving the cells with a quarter of the time step: once the steps are small enough to be
    // the ones asked for, the error falls close to fourfold.
    assert!(
        errors[1] < errors[0] / 1.5 && errors[2] < errors[1] / 3.0,
        "{errors:?}"
    );
    assert!(errors[2] < 0.001, "{errors:?}");
}

/// Saturated water content of the Carsel and Parrish classes, copied here by hand.
const SATURATED: (f64, f64) = (0.43, 0.38); // loam, clay
const LOAM_KS_M_DAY: f64 = 0.2496;
/// Clay at a head of -1 m, worked apart from the code: van Genuchten with the 2 cm air entry,
/// Se = (1 + 0.8^1.09)^-m / (1 + 0.016^1.09)^-m, m = 1 - 1/1.09, theta = 0.068 + 0.312 Se.
const CLAY_AT_ONE_METRE: f64 = 0.365_707;

fn column(texture: Texture, head: f64, bottom: Bottom) -> Column {
    Column::new(Curve::texture(texture), 1.0, 50, head, bottom).unwrap()
}

fn rain(surface_flux: f64) -> Weather {
    Weather {
        surface_flux,
        transpiration: 0.0,
    }
}

/// Saturated soil over free drainage under ponding passes exactly its saturated conductivity:
/// Darcy with a unit gradient.
#[test]
fn ponded_saturated_soil_passes_its_conductivity() {
    let mut loam = column(Texture::Loam, 0.0, Bottom::FreeDrainage);
    loam.advance(rain(0.5), None, 2.0, 0.1).unwrap();
    let t = loam.totals();
    let through = 2.0 * LOAM_KS_M_DAY;
    assert!((t.surface - through).abs() < 1e-6, "{t:?}");
    assert!((t.drainage - through).abs() < 1e-6, "{t:?}");
    assert!((t.runoff - (1.0 - through)).abs() < 1e-6, "{t:?}");
    assert!((loam.water_m() - SATURATED.0).abs() < 1e-6);
}

/// Rain weaker than the soil takes, over a closed bottom: every millimetre stays in.
#[test]
fn gentle_rain_on_a_closed_column_all_stays() {
    let mut loam = column(Texture::Loam, -3.0, Bottom::Closed);
    let before = loam.water_m();
    loam.advance(rain(0.01), None, 2.0, 0.1).unwrap();
    assert!((loam.water_m() - before - 0.02).abs() < 1e-6);
    assert!(loam.totals().runoff < 1e-9, "{:?}", loam.totals());
}

/// A closed column under a long storm fills: it takes what was empty and the rest runs off.
#[test]
fn a_closed_column_fills_to_saturation_and_the_rest_runs_off() {
    let mut clay = column(Texture::Clay, -1.0, Bottom::Closed);
    assert!((clay.water_m() - CLAY_AT_ONE_METRE).abs() < 1e-6);
    clay.advance(rain(0.5), None, 4.0, 0.05).unwrap();
    let (t, room) = (clay.totals(), SATURATED.1 - CLAY_AT_ONE_METRE);
    assert!(
        (clay.water_m() - SATURATED.1).abs() < 1e-5,
        "{}",
        clay.water_m()
    );
    assert!((t.surface - room).abs() < 1e-5, "{t:?}");
    assert!((t.runoff - (2.0 - room)).abs() < 1e-5, "{t:?}");
}

/// Roots in soil of comfortable moisture take exactly the transpiration asked.
#[test]
fn unstressed_roots_take_what_is_asked() {
    let roots = Roots {
        depth_m: 0.8,
        wet_stop: -0.1,
        wet_full: -0.25,
        dry_full: -4.0,
        dry_stop: -80.0,
    };
    let mut loam = column(Texture::Loam, -1.0, Bottom::Closed);
    let before = loam.water_m();
    let weather = Weather {
        surface_flux: 0.0,
        transpiration: 0.005,
    };
    loam.advance(weather, Some(roots), 3.0, 0.1).unwrap();
    assert!(
        (loam.totals().uptake - 0.015).abs() < 1e-9,
        "{:?}",
        loam.totals()
    );
    assert!((before - loam.water_m() - 0.015).abs() < 1e-6);
}

#[test]
fn a_water_table_feeds_evaporation() {
    let mut loam = column(Texture::Loam, -0.5, Bottom::Head(0.0));
    loam.advance(rain(-0.002), None, 60.0, 0.5).unwrap();
    assert!(loam.totals().drainage < -0.01, "{:?}", loam.totals());
}

#[test]
fn hydrostatic_water_does_not_move() {
    let curve = Curve::texture(Texture::SandyLoam);
    let mut column = Column::new(curve, 2.0, 40, 0.0, Bottom::Head(0.0)).unwrap();
    column.set_head(|d| d - 2.0);
    let before = column.head_m().to_vec();
    column.advance(DRY, None, 20.0, 1.0).unwrap();
    for (a, b) in before.iter().zip(column.head_m()) {
        assert!((a - b).abs() < 1e-6, "{a} {b}");
    }
}

fn balance(column: &Column, before: f64) -> f64 {
    let t = column.totals();
    column.water_m() - before - (t.surface - t.drainage - t.uptake)
}

#[test]
fn water_is_conserved_through_rain_drought_roots_and_drainage() {
    let roots = Roots {
        depth_m: 0.8,
        wet_stop: -0.1,
        wet_full: -0.25,
        dry_full: -4.0,
        dry_stop: -80.0,
    };
    for texture in [Texture::Sand, Texture::Loam, Texture::Clay] {
        let mut column =
            Column::new(Curve::texture(texture), 1.5, 60, -3.0, Bottom::FreeDrainage).unwrap();
        let before = column.water_m();
        for day in 0..30 {
            let weather = Weather {
                surface_flux: if day % 10 == 0 { 0.03 } else { -0.001 },
                transpiration: 0.005,
            };
            column.advance(weather, Some(roots), 1.0, 0.1).unwrap();
        }
        let error = balance(&column, before);
        assert!(error.abs() < 1e-6, "{texture:?}: {error}");
        assert!(column.totals().uptake > 0.02, "{texture:?}");
    }
}

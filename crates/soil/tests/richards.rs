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

#[test]
fn heavy_rain_on_clay_runs_off_and_a_water_table_feeds_evaporation() {
    let mut clay = Column::new(
        Curve::texture(Texture::Clay),
        1.0,
        50,
        -1.0,
        Bottom::FreeDrainage,
    )
    .unwrap();
    let before = clay.water_m();
    let storm = Weather {
        surface_flux: 0.5,
        transpiration: 0.0,
    };
    clay.advance(storm, None, 0.5, 0.05).unwrap();
    let t = clay.totals();
    assert!(t.runoff > 0.1, "{t:?}");
    assert!((t.surface + t.runoff - 0.25).abs() < 1e-9, "{t:?}");
    assert!(balance(&clay, before).abs() < 1e-6);

    let mut loam = Column::new(
        Curve::texture(Texture::Loam),
        1.0,
        50,
        -0.5,
        Bottom::Head(0.0),
    )
    .unwrap();
    let evaporation = Weather {
        surface_flux: -0.002,
        transpiration: 0.0,
    };
    loam.advance(evaporation, None, 60.0, 0.5).unwrap();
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

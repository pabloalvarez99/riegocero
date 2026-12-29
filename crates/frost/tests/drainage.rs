//! Exact solutions and invariants for the cold air layer.

use riegocero_frost::Terrain;
use riegocero_frost::drainage::{Boundary, Forcing, Layer};

const G: f64 = 0.15;

fn still(g: f64) -> Forcing {
    Forcing {
        reduced_gravity: g,
        production: 0.0,
        drag: 0.0,
        mixing: 0.0,
    }
}

fn bumpy(nx: usize, ny: usize) -> Terrain {
    let z = (0..nx * ny)
        .map(|i| {
            let (x, y) = ((i % nx) as f32, (i / nx) as f32);
            40.0 * (x * 0.37).sin() * (y * 0.23).cos() + 0.8 * x
        })
        .collect();
    Terrain::new(nx, ny, 50.0, z).unwrap()
}

#[test]
fn pool_at_rest_stays_at_rest() {
    let terrain = bumpy(40, 30);
    let mut layer = Layer::new(&terrain, Boundary::Wall);
    let level = 25.0;
    let depth: Vec<f64> = terrain
        .elevation_m()
        .iter()
        .map(|&z| (level - f64::from(z)).max(0.0))
        .collect();
    assert!(depth.contains(&0.0), "the case needs dry shores");
    layer.set_depth(|i| depth[i]);
    layer.advance(&still(G), 3600.0);
    for (i, &d) in depth.iter().enumerate() {
        assert!((layer.depth_m()[i] - d).abs() < 1e-9, "cell {i}");
        let (u, v) = layer.velocity(i);
        assert!(u.abs() < 1e-9 && v.abs() < 1e-9, "cell {i}: {u} {v}");
    }
}

/// Ritter (1892): dam break onto a dry flat bed.
fn ritter(x: f64, t: f64, h0: f64) -> f64 {
    let c = (G * h0).sqrt();
    let xi = x / t;
    if xi <= -c {
        h0
    } else if xi >= 2.0 * c {
        0.0
    } else {
        (2.0 * c - xi).powi(2) / (9.0 * G)
    }
}

/// Stoker (1957): dam break onto a wet flat bed. Returns depth at `x`.
fn stoker(x: f64, t: f64, hl: f64, hr: f64) -> f64 {
    let (cl, cr) = ((G * hl).sqrt(), (G * hr).sqrt());
    // Middle depth from matching the rarefaction and the shock, by bisection.
    let gap = |hm: f64| {
        2.0 * (cl - (G * hm).sqrt()) - (hm - hr) * (0.5 * G * (hm + hr) / (hm * hr)).sqrt()
    };
    let (mut lo, mut hi) = (hr, hl);
    for _ in 0..80 {
        let mid = 0.5 * (lo + hi);
        if gap(mid) > 0.0 { lo = mid } else { hi = mid }
    }
    let hm = lo;
    let um = 2.0 * (cl - (G * hm).sqrt());
    let shock = hm * um / (hm - hr);
    let xi = x / t;
    assert!(shock > cr);
    if xi <= -cl {
        hl
    } else if xi <= um - (G * hm).sqrt() {
        (2.0 * cl - xi).powi(2) / (9.0 * G)
    } else if xi <= shock {
        hm
    } else {
        hr
    }
}

/// Mean absolute error of a dam break along x or y, with `n` cells over 2 km.
fn dam_error(n: usize, hr: f64, along_x: bool) -> f64 {
    let dx = 2000.0 / n as f64;
    let (nx, ny) = if along_x { (n, 1) } else { (1, n) };
    let terrain = Terrain::new(nx, ny, dx, vec![0.0; n]).unwrap();
    let mut layer = Layer::new(&terrain, Boundary::Wall);
    let hl = 20.0;
    layer.set_depth(|i| if i < n / 2 { hl } else { hr });
    let t = 200.0;
    layer.advance(&still(G), t);
    (0..n)
        .map(|i| {
            let x = (i as f64 + 0.5) * dx - 1000.0;
            let exact = if hr == 0.0 {
                ritter(x, t, hl)
            } else {
                stoker(x, t, hl, hr)
            };
            (layer.depth_m()[i] - exact).abs()
        })
        .sum::<f64>()
        / n as f64
}

#[test]
fn dam_breaks_converge_to_the_exact_solutions() {
    for hr in [0.0, 5.0] {
        let errors: Vec<f64> = [100, 200, 400, 800]
            .iter()
            .map(|&n| dam_error(n, hr, true))
            .collect();
        println!("hr={hr}: {errors:?}");
        for pair in errors.windows(2) {
            // First order scheme with discontinuities: at least h^0.6.
            assert!(pair[1] < pair[0] / 1.5, "hr={hr}: {errors:?}");
        }
        assert!(errors[3] < 0.2, "hr={hr}: {errors:?}");
    }
}

#[test]
fn both_directions_give_the_same_dam_break() {
    for hr in [0.0, 5.0] {
        let (x, y) = (dam_error(200, hr, true), dam_error(200, hr, false));
        assert!((x - y).abs() < 1e-12, "{x} {y}");
    }
}

#[test]
fn volume_is_what_was_produced_minus_what_left() {
    let terrain = bumpy(30, 20);
    let forcing = Forcing {
        production: 0.004,
        drag: 0.02,
        ..still(G)
    };
    let area = 30.0 * 20.0 * 50.0 * 50.0;
    for boundary in [Boundary::Wall, Boundary::Open] {
        let mut layer = Layer::new(&terrain, boundary);
        layer.advance(&forcing, 7200.0);
        let produced = 0.004 * 7200.0 * area;
        let balance = layer.volume_m3() + layer.outflow_m3() - produced;
        assert!(balance.abs() < 1e-9 * produced, "{boundary:?}: {balance}");
        assert!(layer.depth_m().iter().all(|&h| h >= 0.0));
        match boundary {
            Boundary::Wall => assert_eq!(layer.outflow_m3(), 0.0),
            Boundary::Open => assert!(layer.outflow_m3() > 0.1 * produced),
        }
    }
}

#[test]
fn cold_air_ends_up_in_the_hollow() {
    let n = 41;
    let z = (0..n * n)
        .map(|i| {
            let (x, y) = ((i % n) as f32 - 20.0, (i / n) as f32 - 20.0);
            0.5 * (x * x + y * y)
        })
        .collect();
    let terrain = Terrain::new(n, n, 50.0, z).unwrap();
    let mut layer = Layer::new(&terrain, Boundary::Wall);
    let forcing = Forcing {
        production: 0.002,
        drag: 0.02,
        ..still(G)
    };
    layer.advance(&forcing, 6.0 * 3600.0);
    let h = layer.depth_m();
    let centre = h[20 * n + 20];
    // Exact pool in a paraboloid z = r²/2 (r in cells): a flat surface holding volume V reaches
    // depth sqrt(V / pi) at the centre, V in cell areas times metres.
    let volume = 0.002 * 6.0 * 3600.0 * (n * n) as f64;
    let exact = (volume / std::f64::consts::PI).sqrt();
    assert!((centre / exact - 1.0).abs() < 0.02, "{centre} vs {exact}");
    assert!(h[0] < 1.0, "rim {}", h[0]);
    // A bowl is symmetric, so the pool must be too.
    for d in 1..20 {
        let (e, w) = (h[20 * n + 20 + d], h[20 * n + 20 - d]);
        let (s, t) = (h[(20 + d) * n + 20], h[(20 - d) * n + 20]);
        assert!((e - w).abs() < 1e-6 && (e - s).abs() < 1e-6 && (s - t).abs() < 1e-6);
    }
}

/// A uniform layer on an inclined plane reaches the speed where drag balances gravity:
/// `sqrt(g' h S / Cd)`. Returns computed over exact speed, mid slope.
fn plane_speed_ratio(slope: f64, h: f64, dx: f64) -> f64 {
    let n = 600;
    let drag = 0.02;
    let z = (0..n)
        .map(|i| (slope * dx * (n - i) as f64) as f32)
        .collect();
    let terrain = Terrain::new(n, 1, dx, z).unwrap();
    let mut layer = Layer::new(&terrain, Boundary::Open);
    layer.set_depth(|_| h);
    let forcing = Forcing { drag, ..still(G) };
    let exact = (G * h * slope / drag).sqrt();
    // Long enough to reach terminal speed, short enough that nothing from the ends arrives.
    let time = (6.0 * h / (2.0 * drag * exact)).min(0.25 * n as f64 * dx / exact);
    layer.advance(&forcing, time);
    let at = 2 * n / 3;
    assert!((layer.depth_m()[at] / h - 1.0).abs() < 0.01);
    layer.velocity(at).0 / exact
}

#[test]
fn thin_air_on_a_slope_keeps_most_of_its_speed() {
    // Columns: slope, depth, cell size, smallest acceptable ratio.
    for (slope, h, dx, floor) in [
        (0.05, 10.0, 60.0, 0.85),
        (0.2, 10.0, 60.0, 0.7),
        (0.2, 3.0, 60.0, 0.85),
        (0.2, 3.0, 200.0, 0.8),
        (0.2, 3.0, 5.0, 0.85),
    ] {
        let ratio = plane_speed_ratio(slope, h, dx);
        println!("slope {slope} h {h} dx {dx}: {ratio:.3}");
        assert!(
            ratio > floor && ratio < 1.05,
            "slope {slope} h {h} dx {dx}: {ratio}"
        );
    }
}

#[test]
#[should_panic(expected = "duration must be finite")]
fn an_endless_duration_is_refused() {
    let terrain = bumpy(4, 3);
    Layer::new(&terrain, Boundary::Wall).advance(&still(G), f64::INFINITY);
}

#[test]
#[should_panic(expected = "forcing must be finite")]
fn an_endless_forcing_is_refused() {
    let terrain = bumpy(4, 3);
    let forcing = Forcing {
        production: f64::INFINITY,
        ..still(G)
    };
    Layer::new(&terrain, Boundary::Wall).advance(&forcing, 60.0);
}

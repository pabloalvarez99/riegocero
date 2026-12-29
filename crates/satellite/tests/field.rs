use riegocero_satellite::{Band, Outline, Scaling, vigour};

const SCALING: Scaling = Scaling {
    scale: 0.0001,
    offset: -0.1,
};

fn band(pixel_m: f64, width: usize, values: Vec<f32>) -> Band {
    Band {
        west: 0.0,
        north: 100.0,
        pixel_m,
        width,
        values,
    }
}

/// A square of 100 m: 10 by 10 pixels of 10 m, or 5 by 5 classes of 20 m.
fn square(side: f64) -> Outline {
    Outline::new(vec![
        (0.0, 100.0 - side),
        (side, 100.0 - side),
        (side, 100.0),
        (0.0, 100.0),
    ])
    .unwrap()
}

fn flat(value: f32) -> Band {
    band(10.0, 10, vec![value; 100])
}

fn classes(value: f32) -> Band {
    band(20.0, 5, vec![value; 25])
}

#[test]
fn ndvi_of_known_reflectance() {
    // Red 0.05 and near infrared 0.45 give (0.45 - 0.05) / 0.50 = 0.8.
    let v = vigour(
        &flat(1500.0),
        &flat(5500.0),
        &classes(4.0),
        &square(100.0),
        SCALING,
    );
    assert_eq!(v.pixels, 100);
    assert_eq!(v.clear, 1.0);
    for q in v.ndvi.unwrap() {
        assert!((q - 0.8).abs() < 1e-9, "{q}");
    }
    // Without the offset the same numbers would read 0.57: the baseline matters.
    let wrong = Scaling {
        offset: 0.0,
        ..SCALING
    };
    let v = vigour(
        &flat(1500.0),
        &flat(5500.0),
        &classes(4.0),
        &square(100.0),
        wrong,
    );
    assert!((v.ndvi.unwrap()[1] - 4000.0 / 7000.0).abs() < 1e-9);
}

#[test]
fn only_pixels_inside_count() {
    let v = vigour(
        &flat(1500.0),
        &flat(5500.0),
        &classes(4.0),
        &square(50.0),
        SCALING,
    );
    assert_eq!(v.pixels, 25);
}

#[test]
fn a_clouded_field_is_not_described() {
    // Cloud (9) over the eastern 40 m of a 100 m field.
    let mut mask = vec![4.0; 25];
    for row in 0..5 {
        mask[row * 5 + 3] = 9.0;
        mask[row * 5 + 4] = 9.0;
    }
    let v = vigour(
        &flat(1500.0),
        &flat(5500.0),
        &band(20.0, 5, mask),
        &square(100.0),
        SCALING,
    );
    assert!((v.clear - 0.6).abs() < 1e-9);
    assert_eq!(v.ndvi, None);
}

#[test]
fn missing_data_and_specks_say_nothing() {
    let none = vigour(
        &flat(f32::NAN),
        &flat(5500.0),
        &classes(4.0),
        &square(100.0),
        SCALING,
    );
    assert_eq!((none.clear, none.ndvi), (0.0, None));
    let tiny = vigour(
        &flat(1500.0),
        &flat(5500.0),
        &classes(4.0),
        &square(30.0),
        SCALING,
    );
    assert_eq!((tiny.pixels, tiny.ndvi), (9, None));
}

#[test]
fn outlines_that_are_not_parcels_are_refused() {
    assert!(Outline::new(vec![(0.0, 0.0), (1.0, 1.0)]).is_err());
    assert!(Outline::new(vec![(0.0, 0.0), (9000.0, 0.0), (0.0, 10.0)]).is_err());
    assert!(Outline::new(vec![(0.0, 0.0), (f64::NAN, 0.0), (0.0, 10.0)]).is_err());
}

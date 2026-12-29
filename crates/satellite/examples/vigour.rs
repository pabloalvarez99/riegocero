//! Vigour of a square field from a Sentinel-2 scene, read over HTTP.
//!
//! ```text
//! cargo run --release -p riegocero-satellite --example vigour -- \
//!   <scene directory URL> <lon> <lat> <side in metres> <cache directory>
//! ```
//!
//! The URL is the folder of an item of the `sentinel-2-c1-l2a` collection of
//! Earth Search, whose scale and offset are fixed below.

use std::error::Error;
use std::path::Path;

use riegocero_satellite::{Scaling, read};
use terreno_cog::{Cached, Cog, HttpSource};

fn main() -> Result<(), Box<dyn Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [url, lon, lat, side, cache] = args.as_slice() else {
        return Err("give: url lon lat side cache".into());
    };
    let (lon, lat, side): (f64, f64, f64) = (lon.parse()?, lat.parse()?, side.parse()?);
    let dy = side / 2.0 / 111_320.0;
    let dx = dy / lat.to_radians().cos();
    let outline = [
        (lon - dx, lat - dy),
        (lon + dx, lat - dy),
        (lon + dx, lat + dy),
        (lon - dx, lat + dy),
    ];
    let scene = url
        .trim_end_matches('/')
        .rsplit('/')
        .next()
        .unwrap_or("scene");
    let open = |band: &str| -> Result<_, Box<dyn Error>> {
        let dir = Path::new(cache).join(scene).join(band);
        let source = HttpSource::new(format!("{url}/{band}.tif"))?;
        Ok(Cog::open(Cached::new(source, dir))?)
    };
    let scaling = Scaling {
        scale: 0.0001,
        offset: -0.1,
    };
    let v = read(
        &open("B04")?,
        &open("B08")?,
        &open("SCL")?,
        &outline,
        scaling,
    )?;
    println!(
        "pixels {}  clear {:.3}  ndvi {:?}",
        v.pixels, v.clear, v.ndvi
    );
    Ok(())
}

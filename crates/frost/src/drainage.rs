//! Cold air draining over terrain, as a single layer of reduced-gravity shallow water.
//!
//! The layer has depth `h` and momentum `(hu, hv)`, is pulled by the buoyancy `g'` (gravity times
//! the relative density excess of the cold air) over the ground elevation, is slowed by quadratic
//! drag, and is fed by surface cooling. The scheme is first order finite volume with hydrostatic
//! reconstruction (Audusse et al. 2004, in the form of Chen and Noelle 2017) and HLL fluxes: air at
//! rest in a basin stays exactly at rest and the depth never becomes negative. Edges are either
//! walls or open. On steep ground with layers thinner than the step between cells the flow is still
//! somewhat slow (see the sloping plane test).

use crate::Terrain;

/// Depth below which a cell is treated as empty, to keep `hu / h` bounded.
const DRY_M: f64 = 1e-6;
/// Courant number, per unsplit two-dimensional step.
const CFL: f64 = 0.45;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Boundary {
    /// Nothing crosses the edge of the grid.
    Wall,
    /// Cold air leaves freely; none enters.
    Open,
}

#[derive(Clone, Copy, Debug)]
pub struct Forcing {
    /// Reduced gravity, m/s². Must be positive.
    pub reduced_gravity: f64,
    /// Depth of cold air produced per second, m/s.
    pub production: f64,
    /// Quadratic drag coefficient (dimensionless).
    pub drag: f64,
    /// Depth removed per second by mixing with the air above, as a rate 1/s.
    pub mixing: f64,
}

/// State of the cold layer over a terrain.
#[derive(Clone, Debug)]
pub struct Layer {
    nx: usize,
    ny: usize,
    cell: f64,
    boundary: Boundary,
    bed: Vec<f64>,
    h: Vec<f64>,
    hu: Vec<f64>,
    hv: Vec<f64>,
    u: Vec<f64>,
    v: Vec<f64>,
    dh: Vec<f64>,
    dhu: Vec<f64>,
    dhv: Vec<f64>,
    outflow_m3: f64,
}

/// Flux through a face, normal direction first: mass, normal momentum on each side, tangential.
struct Face {
    mass: f64,
    left: f64,
    right: f64,
    tangential: f64,
}

#[derive(Clone, Copy)]
struct Side {
    h: f64,
    normal: f64,
    tangential: f64,
    bed: f64,
}

fn face(g: f64, l: Side, r: Side) -> (Face, f64) {
    // Reconstruction of Chen and Noelle (SIAM J. Numer. Anal. 55, 2017): the face bed never
    // rises above the lower free surface, so thin air on a steep slope keeps its full weight.
    let bed = l.bed.max(r.bed).min((l.h + l.bed).min(r.h + r.bed));
    let hl = (l.h + l.bed - bed).max(0.0).min(l.h);
    let hr = (r.h + r.bed - bed).max(0.0).min(r.h);
    let (ul, ur) = (l.normal, r.normal);
    let cl = (g * hl).sqrt();
    let cr = (g * hr).sqrt();
    // Wave speed estimates, including the dry-front speeds u ± 2c.
    let (sl, sr) = if hl <= 0.0 {
        (ur - 2.0 * cr, ur + cr)
    } else if hr <= 0.0 {
        (ul - cl, ul + 2.0 * cl)
    } else {
        ((ul - cl).min(ur - cr), (ul + cl).max(ur + cr))
    };
    let fl = (hl * ul, hl * ul * ul + 0.5 * g * hl * hl);
    let fr = (hr * ur, hr * ur * ur + 0.5 * g * hr * hr);
    let (mass, momentum) = if hl <= 0.0 && hr <= 0.0 {
        (0.0, 0.0)
    } else if sl >= 0.0 {
        fl
    } else if sr <= 0.0 {
        fr
    } else {
        let inv = 1.0 / (sr - sl);
        (
            (sr * fl.0 - sl * fr.0 + sl * sr * (hr - hl)) * inv,
            (sr * fl.1 - sl * fr.1 + sl * sr * (hr * ur - hl * ul)) * inv,
        )
    };
    let tangential = mass
        * if mass >= 0.0 {
            l.tangential
        } else {
            r.tangential
        };
    let flux = Face {
        mass,
        // Pressure correction that balances the bed step.
        left: momentum + 0.5 * g * (l.h + hl) * (bed - l.bed),
        right: momentum + 0.5 * g * (r.h + hr) * (bed - r.bed),
        tangential,
    };
    let speed = if hl <= 0.0 && hr <= 0.0 {
        0.0
    } else {
        sl.abs().max(sr.abs())
    };
    (flux, speed)
}

impl Layer {
    pub fn new(terrain: &Terrain, boundary: Boundary) -> Self {
        let n = terrain.nx() * terrain.ny();
        Self {
            nx: terrain.nx(),
            ny: terrain.ny(),
            cell: terrain.cell_m(),
            boundary,
            bed: terrain
                .elevation_m()
                .iter()
                .map(|&z| f64::from(z))
                .collect(),
            h: vec![0.0; n],
            hu: vec![0.0; n],
            hv: vec![0.0; n],
            u: vec![0.0; n],
            v: vec![0.0; n],
            dh: vec![0.0; n],
            dhu: vec![0.0; n],
            dhv: vec![0.0; n],
            outflow_m3: 0.0,
        }
    }

    /// Cold air depth per cell, metres.
    pub fn depth_m(&self) -> &[f64] {
        &self.h
    }

    /// Velocity (eastward, southward) of a cell in m/s.
    pub fn velocity(&self, i: usize) -> (f64, f64) {
        if self.h[i] > DRY_M {
            (self.hu[i] / self.h[i], self.hv[i] / self.h[i])
        } else {
            (0.0, 0.0)
        }
    }

    /// Replace the depth field, at rest. Negative values are clamped to zero.
    pub fn set_depth(&mut self, depth_m: impl Fn(usize) -> f64) {
        for i in 0..self.h.len() {
            self.h[i] = depth_m(i).max(0.0);
            self.hu[i] = 0.0;
            self.hv[i] = 0.0;
        }
    }

    pub fn volume_m3(&self) -> f64 {
        self.h.iter().sum::<f64>() * self.cell * self.cell
    }

    /// Volume that has left through open edges since the start.
    pub fn outflow_m3(&self) -> f64 {
        self.outflow_m3
    }

    #[inline]
    fn side(&self, i: usize, along_x: bool) -> Side {
        let (u, v) = (self.u[i], self.v[i]);
        let (normal, tangential) = if along_x { (u, v) } else { (v, u) };
        Side {
            h: self.h[i],
            normal,
            tangential,
            bed: self.bed[i],
        }
    }

    /// Ghost state beyond an edge for the cell inside it; `inward_high` is true on the low side.
    fn ghost(&self, inner: Side, low_edge: bool) -> Side {
        let normal = match self.boundary {
            Boundary::Wall => -inner.normal,
            Boundary::Open => {
                if low_edge {
                    inner.normal.min(0.0)
                } else {
                    inner.normal.max(0.0)
                }
            }
        };
        Side { normal, ..inner }
    }

    /// Add the face flux to the cell before it (`sign` -1) or after it (+1).
    #[inline]
    fn apply(&mut self, i: usize, sign: f64, mass: f64, normal: f64, tangential: f64, x: bool) {
        let (dn, dt) = if x {
            (&mut self.dhu, &mut self.dhv)
        } else {
            (&mut self.dhv, &mut self.dhu)
        };
        self.dh[i] += sign * mass;
        dn[i] += sign * normal;
        dt[i] += sign * tangential;
    }

    /// Fluxes across every face normal to x or y. Returns the fastest wave and the depth flux
    /// leaving through open edges (m²/s summed over boundary faces).
    fn sweep(&mut self, g: f64, along_x: bool) -> (f64, f64) {
        let (lines, len) = if along_x {
            (self.ny, self.nx)
        } else {
            (self.nx, self.ny)
        };
        let stride = if along_x { 1 } else { self.nx };
        let mut max_speed: f64 = 0.0;
        let mut leaving = 0.0;
        for line in 0..lines {
            let start = if along_x { line * self.nx } else { line };
            // Low edge.
            let inner = self.side(start, along_x);
            let (flux, speed) = face(g, self.ghost(inner, true), inner);
            max_speed = max_speed.max(speed);
            let mass = match self.boundary {
                Boundary::Wall => 0.0,
                Boundary::Open => flux.mass.min(0.0),
            };
            leaving -= mass;
            self.apply(start, 1.0, mass, flux.right, flux.tangential, along_x);
            // Interior faces.
            let mut a = start;
            let mut left = inner;
            for _ in 1..len {
                let b = a + stride;
                let right = self.side(b, along_x);
                if left.h > 0.0 || right.h > 0.0 {
                    let (flux, speed) = face(g, left, right);
                    max_speed = max_speed.max(speed);
                    self.apply(a, -1.0, flux.mass, flux.left, flux.tangential, along_x);
                    self.apply(b, 1.0, flux.mass, flux.right, flux.tangential, along_x);
                }
                a = b;
                left = right;
            }
            // High edge.
            let (flux, speed) = face(g, left, self.ghost(left, false));
            max_speed = max_speed.max(speed);
            let mass = match self.boundary {
                Boundary::Wall => 0.0,
                Boundary::Open => flux.mass.max(0.0),
            };
            leaving += mass;
            self.apply(a, -1.0, mass, flux.left, flux.tangential, along_x);
        }
        (max_speed, leaving)
    }

    /// Advance by one stable time step no longer than `max_dt` seconds and return its length.
    pub fn step(&mut self, forcing: &Forcing, max_dt: f64) -> f64 {
        let g = forcing.reduced_gravity;
        self.dh.fill(0.0);
        self.dhu.fill(0.0);
        self.dhv.fill(0.0);
        for i in 0..self.h.len() {
            (self.u[i], self.v[i]) = self.velocity(i);
        }
        let (sx, out_x) = self.sweep(g, true);
        let (sy, out_y) = self.sweep(g, false);
        let speed = sx + sy;
        let mut dt = if speed > 0.0 {
            (CFL * self.cell / speed).min(max_dt)
        } else {
            max_dt
        };
        // A dry grid has no waves yet: also bound the step by the waves of the air it produces.
        if forcing.production > 0.0 {
            let produced = libm::pow(
                CFL * self.cell / (2.0 * (g * forcing.production).sqrt()),
                2.0 / 3.0,
            );
            dt = dt.min(produced);
        }
        let ratio = dt / self.cell;
        self.outflow_m3 += (out_x + out_y) * dt * self.cell;
        for i in 0..self.h.len() {
            let h = (self.h[i] + ratio * self.dh[i] + dt * forcing.production).max(0.0);
            let h = h / (1.0 + dt * forcing.mixing);
            let (mut hu, mut hv) = (
                self.hu[i] + ratio * self.dhu[i],
                self.hv[i] + ratio * self.dhv[i],
            );
            if h > DRY_M {
                // Drag taken implicitly so thin layers cannot reverse.
                let speed = (hu * hu + hv * hv).sqrt() / h;
                let damp = 1.0 / (1.0 + dt * forcing.drag * speed / h);
                hu *= damp;
                hv *= damp;
            } else {
                hu = 0.0;
                hv = 0.0;
            }
            self.h[i] = h;
            self.hu[i] = hu;
            self.hv[i] = hv;
        }
        dt
    }

    /// Advance exactly `duration` seconds.
    ///
    /// # Panics
    ///
    /// If `duration` or the forcing is not finite: the time left would never run out (an
    /// endless duration, or steps of zero length).
    pub fn advance(&mut self, forcing: &Forcing, duration: f64) {
        assert!(duration.is_finite(), "duration must be finite");
        let f = forcing;
        assert!(
            [f.reduced_gravity, f.production, f.drag, f.mixing]
                .iter()
                .all(|v| v.is_finite()),
            "forcing must be finite"
        );
        let mut left = duration;
        while left > 1e-9 {
            left -= self.step(forcing, left);
        }
    }
}

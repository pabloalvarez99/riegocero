//! Heat conduction into the soil: one dimension, finite volume, backward Euler.

/// A soil column whose top face receives a heat flux. The bottom face is insulated.
#[derive(Clone, Debug)]
pub struct Column {
    dz: Vec<f64>,
    temperature: Vec<f64>,
    conductivity: f64,
    heat_capacity: f64,
}

impl Column {
    /// Layers grow geometrically from `first_m` by `growth` until `depth_m` is covered.
    /// `conductivity` in W/(m K), `heat_capacity` in J/(m³ K), both positive.
    pub fn new(
        first_m: f64,
        growth: f64,
        depth_m: f64,
        temperature: f64,
        conductivity: f64,
        heat_capacity: f64,
    ) -> Self {
        let mut dz = vec![first_m];
        let mut total = first_m;
        while total < depth_m {
            let next = dz[dz.len() - 1] * growth;
            dz.push(next);
            total += next;
        }
        let temperature = vec![temperature; dz.len()];
        Self {
            dz,
            temperature,
            conductivity,
            heat_capacity,
        }
    }

    /// Temperature of the top layer.
    pub fn top(&self) -> f64 {
        self.temperature[0]
    }

    /// Temperature at `depth_m`, linear between layer centres.
    pub fn at_depth(&self, depth_m: f64) -> f64 {
        let mut centre = 0.5 * self.dz[0];
        if depth_m <= centre {
            return self.temperature[0];
        }
        for i in 1..self.dz.len() {
            let next = centre + 0.5 * (self.dz[i - 1] + self.dz[i]);
            if depth_m <= next {
                let w = (depth_m - centre) / (next - centre);
                return self.temperature[i - 1] * (1.0 - w) + self.temperature[i] * w;
            }
            centre = next;
        }
        self.temperature[self.dz.len() - 1]
    }

    /// Half thickness of the top layer: the distance from the surface to its centre.
    pub fn top_half_m(&self) -> f64 {
        0.5 * self.dz[0]
    }

    pub fn conductivity(&self) -> f64 {
        self.conductivity
    }

    /// Stored heat relative to 0 °C, J/m².
    pub fn heat(&self) -> f64 {
        self.dz
            .iter()
            .zip(&self.temperature)
            .map(|(d, t)| d * t * self.heat_capacity)
            .sum()
    }

    /// The top temperature after `dt` seconds is `a + b * flux` for a flux (W/m², into the soil)
    /// held over the step. Returns `(a, b)` without changing the column.
    pub fn response(&self, dt: f64) -> (f64, f64) {
        // Eliminate from the bottom up, keeping the top equation last.
        let n = self.dz.len();
        let mut diag = 0.0;
        let mut rhs = 0.0;
        for i in (0..n).rev() {
            let store = self.heat_capacity * self.dz[i] / dt;
            let below = if i + 1 < n { self.link(i) } else { 0.0 };
            // Temperature below written as (rhs + below * T_i) / diag_below.
            let (carry_diag, carry_rhs) = if i + 1 < n {
                (below - below * below / diag, below * rhs / diag)
            } else {
                (0.0, 0.0)
            };
            let above = if i > 0 { self.link(i - 1) } else { 0.0 };
            diag = store + above + carry_diag;
            rhs = store * self.temperature[i] + carry_rhs;
        }
        (rhs / diag, 1.0 / diag)
    }

    /// Advance `dt` seconds with `flux` W/m² entering the top.
    pub fn step(&mut self, flux: f64, dt: f64) {
        let n = self.dz.len();
        let mut diag = vec![0.0; n];
        let mut rhs = vec![0.0; n];
        // Thomas algorithm: eliminate top to bottom, substitute bottom to top.
        for i in 0..n {
            let store = self.heat_capacity * self.dz[i] / dt;
            let above = if i > 0 { self.link(i - 1) } else { 0.0 };
            let below = if i + 1 < n { self.link(i) } else { 0.0 };
            diag[i] = store + above + below;
            rhs[i] = store * self.temperature[i] + if i == 0 { flux } else { 0.0 };
            if i > 0 {
                let factor = above / diag[i - 1];
                diag[i] -= factor * above;
                rhs[i] += factor * rhs[i - 1];
            }
        }
        let mut next = 0.0;
        for i in (0..n).rev() {
            let below = if i + 1 < n { self.link(i) } else { 0.0 };
            self.temperature[i] = (rhs[i] + below * next) / diag[i];
            next = self.temperature[i];
        }
    }

    /// Conductance between layer `i` and the one below, W/(m² K).
    fn link(&self, i: usize) -> f64 {
        2.0 * self.conductivity / (self.dz[i] + self.dz[i + 1])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Carslaw and Jaeger §2.9: constant flux into a semi-infinite solid warms its surface by
    /// `2 q / k * sqrt(alpha t / pi)`.
    #[test]
    fn surface_warming_matches_the_exact_solution() {
        let (k, c, q, t) = (1.0, 2.0e6, -40.0, 12.0 * 3600.0);
        let exact = 2.0 * q / k * (k / c * t / std::f64::consts::PI).sqrt();
        let mut errors = Vec::new();
        for (dz, dt) in [(0.02, 600.0), (0.01, 150.0), (0.005, 37.5)] {
            let mut column = Column::new(dz, 1.0, 2.0, 10.0, k, c);
            for _ in 0..(t / dt) as usize {
                column.step(q, dt);
            }
            // Extrapolate from the top cell centre to the surface.
            let surface = column.top() + q * column.top_half_m() / k;
            errors.push((surface - 10.0 - exact).abs());
        }
        assert!(
            errors[1] < errors[0] / 2.0 && errors[2] < errors[1] / 2.0,
            "{errors:?}"
        );
        assert!(errors[2] < 0.01, "{errors:?} of {exact}");
    }

    #[test]
    fn heat_is_conserved_and_response_predicts_the_step() {
        let mut column = Column::new(0.01, 1.4, 1.0, 12.0, 1.2, 2.2e6);
        let before = column.heat();
        for i in 0..200 {
            let flux = -60.0 + f64::from(i % 7) * 5.0;
            let (a, b) = column.response(300.0);
            column.step(flux, 300.0);
            assert!((column.top() - (a + b * flux)).abs() < 1e-9);
        }
        let added: f64 = (0..200)
            .map(|i| (-60.0 + f64::from(i % 7) * 5.0) * 300.0)
            .sum();
        assert!((column.heat() - before - added).abs() < 1e-6 * added.abs());
    }

    /// Carslaw and Jaeger §2.6: under a flux `q cos(w t)` the surface of a semi-infinite solid
    /// swings by `q / sqrt(w k c)`, an eighth of a period late. This is what makes a few days of
    /// past weather enough to know the heat in the ground at dusk.
    #[test]
    fn a_daily_cycle_of_heat_matches_the_exact_solution() {
        let (k, c, q) = (1.0, 2.0e6, 200.0);
        let day = 86_400.0;
        let omega = std::f64::consts::TAU / day;
        let mut column = Column::new(0.005, 1.1, 1.0, 0.0, k, c);
        let dt = 60.0;
        let (mut high, mut at_high) = (f64::MIN, 0.0);
        for n in 0..(6.0 * day / dt) as usize {
            // Backward Euler takes the flux at the end of the step.
            let t = (n + 1) as f64 * dt;
            let flux = q * (omega * t).cos();
            column.step(flux, dt);
            let surface = column.top() + flux * column.top_half_m() / k;
            if t > 5.0 * day && surface > high {
                (high, at_high) = (surface, t % day);
            }
        }
        let exact = q / (omega * k * c).sqrt();
        assert!((high - exact).abs() < 0.02 * exact, "{high} {exact}");
        assert!((at_high - day / 8.0).abs() < 900.0, "{at_high}");
    }
}

//! Cover art in the manner of a two-colour school print shop: a few flat inks
//! on paper, halftone dots, and plates that never quite line up. The same seed
//! always prints the same picture.

const PAPER: [f32; 3] = [0.973, 0.937, 0.867];
const INKS: [[f32; 3]; 5] = [
    [0.141, 0.251, 0.784], // ballpoint blue
    [0.953, 0.694, 0.235], // lamp amber
    [0.894, 0.341, 0.239], // mug coral
    [0.310, 0.498, 0.290], // leaf
    [0.137, 0.149, 0.184], // graphite
];
/// Pairs that overprint well.
const PAIRS: [(usize, usize); 7] = [(0, 1), (0, 2), (2, 1), (0, 3), (4, 1), (4, 2), (3, 1)];

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        (self.0 >> 8) as f32 / 16_777_216.0
    }
    fn pick(&mut self, n: usize) -> usize {
        ((self.next() * n as f32) as usize).min(n - 1)
    }
}

fn hash(x: i32, y: i32, s: u32) -> f32 {
    let mut h = (x as u32).wrapping_mul(0x9E37_79B1) ^ (y as u32).wrapping_mul(0x85EB_CA77) ^ s.wrapping_mul(0xC2B2_AE3D);
    h = (h ^ (h >> 15)).wrapping_mul(0x2C1B_3C6D);
    h = (h ^ (h >> 12)).wrapping_mul(0x297A_2D39);
    ((h ^ (h >> 15)) >> 8) as f32 / 16_777_216.0
}

/// Soft edge: 1 inside, 0 outside, about a pixel wide.
fn edge(d: f32, px: f32) -> f32 {
    (0.5 - d / px).clamp(0.0, 1.0)
}

/// Halftone: turns a grey level into dots on a 45° screen.
fn dots(x: f32, y: f32, level: f32, pitch: f32, px: f32) -> f32 {
    let (u, v) = ((x + y) * 0.7071 / pitch, (x - y) * 0.7071 / pitch);
    let (du, dv) = (u - u.floor() - 0.5, v - v.floor() - 0.5);
    let r = (level.clamp(0.0, 1.0) / std::f32::consts::PI).sqrt() * 1.12;
    edge((du * du + dv * dv).sqrt() - r, px / pitch)
}

pub fn cover(seed: u32, w: usize, h: usize, out: &mut [u8]) {
    let mut r = Rng(seed | 1);
    for _ in 0..8 {
        r.next();
    }
    let pair = PAIRS[r.pick(PAIRS.len())];
    let (a, b) = if r.next() < 0.5 { pair } else { (pair.1, pair.0) };
    let layout = r.pick(8);
    let (slip_x, slip_y) = ((r.next() - 0.5) * 0.012, (r.next() - 0.5) * 0.012);
    let (p1, p2, p3, p4) = (r.next(), r.next(), r.next(), r.next());
    let asp = w as f32 / h as f32;
    let px = 1.0 / h as f32;

    for j in 0..h {
        for i in 0..w {
            let (x, y) = ((i as f32 + 0.5) * px, (j as f32 + 0.5) * px);
            let one = plate(layout, 0, x, y, asp, px, seed, [p1, p2, p3, p4]);
            let two = plate(layout, 1, x + slip_x, y + slip_y, asp, px, seed, [p1, p2, p3, p4]);
            let grain = hash(i as i32, j as i32, seed);
            let mut c = PAPER;
            for (amount, ink) in [(two, INKS[b]), (one, INKS[a])] {
                // Real ink skips the odd fibre and lets the paper through.
                let k = amount * (0.95 - 0.1 * grain * grain);
                for n in 0..3 {
                    c[n] *= 1.0 - k * (1.0 - ink[n]);
                }
            }
            let o = (j * w + i) * 4;
            for n in 0..3 {
                out[o + n] = ((c[n] + (grain - 0.5) * 0.018).clamp(0.0, 1.0) * 255.0) as u8;
            }
            out[o + 3] = 255;
        }
    }
}

/// How much ink one plate lays down at a point. Heights run 0 to 1.
fn plate(layout: usize, which: usize, x: f32, y: f32, asp: f32, px: f32, seed: u32, p: [f32; 4]) -> f32 {
    let pitch = 0.017;
    match layout {
        // A low sun behind layered hills.
        0 => {
            let (cx, cy, rad) = (asp * (0.25 + 0.5 * p[0]), 0.36 + 0.12 * p[1], 0.2 + 0.08 * p[2]);
            if which == 1 {
                let d = ((x - cx).powi(2) + (y - cy).powi(2)).sqrt() - rad;
                return edge(d, px).max(dots(x, y, 0.34 * (y * 1.2 - 0.1), pitch, px));
            }
            let mut ink: f32 = 0.0;
            for k in 0..3 {
                let kf = k as f32;
                let top = 0.5 + kf * 0.15 + 0.07 * (x * (2.4 + kf) + p[3] * 9.0 + kf * 2.1).sin() + 0.03 * (x * 6.3 + kf * 4.0 + p[1] * 7.0).sin();
                let inside = edge(top - y, px);
                ink = ink * (1.0 - inside) + inside * if k == 2 { 1.0 } else { dots(x, y, 0.3 + 0.28 * kf, pitch, px) };
            }
            ink
        }
        // Quarter-circle tiles.
        1 => {
            let n = 3.0 + (p[0] * 2.99).floor();
            let (u, v) = (x * n, y * n);
            let (cx, cy) = (u.floor(), v.floor());
            let (mut fx, mut fy) = (u - cx, v - cy);
            let t = hash(cx as i32, cy as i32, seed);
            if t < 0.5 { fx = 1.0 - fx; }
            if (t * 4.0).fract() < 0.5 { fy = 1.0 - fy; }
            let d = (fx * fx + fy * fy).sqrt();
            let e = px * n;
            let kind = (t * 37.0).fract();
            if which == 0 {
                if kind < 0.45 { edge(d - 0.98, e) } else if kind < 0.75 { edge((d - 0.5).abs() - 0.17, e) } else { 0.0 }
            } else if kind >= 0.75 {
                dots(x, y, 0.5, pitch, px)
            } else if kind < 0.2 {
                1.0 - edge(d - 0.98, e)
            } else {
                edge(d - 0.32, e)
            }
        }
        // Contour rings that drift off centre.
        2 => {
            let (cx, cy) = (asp * (0.3 + 0.4 * p[0]), 0.3 + 0.4 * p[1]);
            let (dx, dy) = (x - cx, y - cy);
            let ang = dy.atan2(dx);
            let d = (dx * dx + dy * dy).sqrt() * (1.0 + 0.12 * (ang * 3.0 + p[2] * 6.28).sin() + 0.05 * (ang * 5.0 + p[3] * 6.28).cos());
            if which == 0 {
                let band = 0.085;
                let f = (d / band).fract();
                let fat = 0.2 + 0.5 * (1.0 - d).max(0.0);
                edge(((f - 0.5).abs() - fat * 0.5) * band, px)
            } else {
                edge(d - 0.16 - 0.12 * p[2], px).max(dots(x, y, 0.55 - d * 0.6, pitch, px))
            }
        }
        // A row of sound-wave bars with round ends.
        4 => {
            let n = 13.0 + (p[0] * 5.99).floor();
            let cw = asp / n;
            let col = (x / cw).floor();
            let t = (col + 0.5) / n;
            let tall = 0.1 + 0.3 * ((t * (5.0 + p[1] * 5.0) + p[2] * 6.28).sin() * (t * 3.1 + p[3] * 3.0).cos()).abs() + 0.07 * hash(col as i32, 5, seed);
            let (fx, half) = ((x - (col + 0.5) * cw).abs(), cw * 0.31);
            let bar = |mid: f32, tall: f32| edge((fx * fx + ((y - mid).abs() - tall).max(0.0).powi(2)).sqrt() - half, px);
            if which == 0 { bar(0.5, tall) } else { bar(0.5 + 0.1 * (p[1] - 0.5), tall * 0.45).max(dots(x, y, 0.42 * (1.0 - (y - 0.5).abs() * 2.4), pitch, px)) }
        }
        // Three plain shapes, stacked like building toys.
        5 => {
            let (cx, cy) = (asp * (0.36 + 0.28 * p[0]), 0.5);
            let rad = 0.27 + 0.06 * p[1];
            let circle = ((x - cx).powi(2) + (y - cy + 0.05).powi(2)).sqrt() - rad;
            let side = if p[2] < 0.5 { -1.0 } else { 1.0 };
            let (tx, ty) = (cx + side * 0.36, 0.86);
            let tri = (y - ty).max((x - tx).abs() * 1.732 * 0.5 + (y - ty + 0.62) * -0.5);
            let block = ((x - (cx - side * 0.38)).abs() - 0.2).max((y - 0.68).abs() - 0.18);
            if which == 0 {
                let s = 0.036;
                let hatch = edge((((x - y) / s).fract().abs() - 0.5).abs() * s - 0.27 * s, px);
                edge(tri, px).max(edge(block, px) * hatch).max(edge(0.86 - y, px))
            } else {
                edge(circle, px).max(dots(x, y, 0.3 * (0.9 - y), pitch, px))
            }
        }
        // Woven ribbons, over and under.
        6 => {
            let n = 4.0 + (p[0] * 2.99).floor();
            let (u, v) = (x * n + p[1], y * n + p[2]);
            let (cx, cy) = (u.floor(), v.floor());
            let (fx, fy, e) = (u - cx - 0.5, v - cy - 0.5, px * n);
            let wide = 0.33 + 0.08 * p[3];
            let (across, down) = (edge(fy.abs() - wide, e), edge(fx.abs() - wide, e));
            let over = (cx + cy).rem_euclid(2.0) < 1.0;
            let cut = |other: f32| 1.0 - edge(other.abs() - wide - 0.07, e);
            if which == 0 {
                if over { across } else { across * cut(fx) }
            } else {
                let strip = if over { down * cut(fy) } else { down };
                strip * dots(x, y, 0.62, pitch * 0.8, px).max(edge((fx.abs() - wide * 0.55).abs() - 0.045, e))
            }
        }
        // A field of dots that swells towards one corner, over a big slab.
        7 => {
            let g = 0.085;
            let (u, v) = (x / g, y / g);
            let (fx, fy) = ((u - u.floor() - 0.5) * g, (v - v.floor() - 0.5) * g);
            let (gx, gy) = ((u.floor() + 0.5) * g / asp, (v.floor() + 0.5) * g);
            let gx = if p[0] < 0.5 { 1.0 - gx } else { gx };
            let gy = if p[1] < 0.5 { 1.0 - gy } else { gy };
            let near = 1.0 - ((gx * gx + gy * gy) * 0.62).sqrt();
            let size = g * (0.06 + 0.5 * near.max(0.0) * (0.85 + 0.15 * ((gx * 9.0 + p[2] * 6.0).sin())));
            if which == 0 {
                edge((fx * fx + fy * fy).sqrt() - size, px)
            } else {
                let lean = (x - asp * (0.3 + 0.4 * p[3])) * 0.86 + (y - 0.5) * 0.5;
                edge(lean.abs() - 0.2, px).max(dots(x, y, 0.16, pitch, px))
            }
        }
        // Stacked type-case blocks with diagonal hatching.
        _ => {
            let rows = 4.0 + (p[0] * 2.99).floor();
            let row = (y * rows).floor();
            let shift = hash(row as i32, 7, seed);
            let cw = 0.24 + 0.32 * hash(row as i32, 3, seed);
            let u = (x + shift) / cw;
            let col = u.floor();
            let (fx, fy) = ((u - col) * cw, (y * rows).fract() / rows);
            let gap = 0.011;
            let d = (gap - fx).max(fx - (cw - gap)).max(gap - fy).max(fy - (1.0 / rows - gap));
            let t = hash(col as i32, row as i32, seed);
            let inside = edge(d, px);
            if which == 0 {
                if t < 0.34 {
                    inside
                } else if t < 0.6 {
                    let s = 0.032;
                    let f = ((x + y) / s).fract();
                    inside * edge(((f - 0.5).abs() - 0.24) * s * 0.7071, px)
                } else {
                    0.0
                }
            } else if t >= 0.6 && t < 0.82 {
                inside
            } else if t >= 0.82 {
                inside * dots(x, y, 0.42, pitch, px)
            } else {
                0.0
            }
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn same_seed_same_picture() {
        let draw = |s| {
            let mut v = vec![0u8; 64 * 40 * 4];
            super::cover(s, 64, 40, &mut v);
            v
        };
        assert_eq!(draw(9), draw(9));
        assert_ne!(draw(9), draw(10));
        assert!(draw(3).chunks(4).all(|p| p[3] == 255));
    }
}

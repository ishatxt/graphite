use crate::theme_ui::{tag_color, ResolvedPalette};
use egui::{pos2, vec2, Align2, Color32, FontId, Pos2, Sense, Stroke, Ui, Vec2};
use std::collections::{HashMap, HashSet};
use vault_index::GraphData;

#[derive(Debug, Clone)]
struct SimNode {
    path: String,
    title: String,
    primary_tag: Option<String>,
    degree: usize,
    is_ghost: bool,
    pos: Vec2,
    vel: Vec2,
}

pub struct GraphCanvasState {
    nodes: Vec<SimNode>,
    edges: Vec<(usize, usize)>,
    index_by_path: HashMap<String, usize>,
    pub zoom: f32,
    pub pan: Vec2,
    pub show_orphans: bool,
    pub show_ghosts: bool,
    pub color_by_tag: bool,
    pub repulsion: f32,
    dragging_node: Option<usize>,
    hovered_node: Option<usize>,
    signature: u64,
}

impl Default for GraphCanvasState {
    fn default() -> Self {
        Self {
            nodes: Vec::new(),
            edges: Vec::new(),
            index_by_path: HashMap::new(),
            zoom: 1.0,
            pan: Vec2::ZERO,
            show_orphans: true,
            show_ghosts: true,
            color_by_tag: true,
            repulsion: 5200.0,
            dragging_node: None,
            hovered_node: None,
            signature: 0,
        }
    }
}

impl GraphCanvasState {
    pub fn sync_data(&mut self, data: &GraphData) {
        let mut sig = data.nodes.len() as u64 * 1009 + data.edges.len() as u64 * 31;
        for n in &data.nodes {
            for b in n.path.bytes() {
                sig = sig.wrapping_mul(131).wrapping_add(b as u64);
            }
        }
        if sig == self.signature && !self.nodes.is_empty() {
            return;
        }
        self.signature = sig;

        let old_positions: HashMap<String, Vec2> = self
            .nodes
            .iter()
            .map(|n| (n.path.clone(), n.pos))
            .collect();

        self.nodes.clear();
        self.index_by_path.clear();
        let total = data.nodes.len().max(1) as f32;

        for (idx, n) in data.nodes.iter().enumerate() {
            let angle = (idx as f32 / total) * std::f32::consts::TAU;
            let radius = 90.0 + (idx as f32 % 4.0) * 38.0;
            let pos = old_positions
                .get(&n.path)
                .copied()
                .unwrap_or_else(|| vec2(angle.cos() * radius, angle.sin() * radius));

            self.index_by_path.insert(n.path.clone(), idx);
            self.nodes.push(SimNode {
                path: n.path.clone(),
                title: n.title.clone(),
                primary_tag: n.primary_tag.clone(),
                degree: n.degree,
                is_ghost: n.is_ghost,
                pos,
                vel: Vec2::ZERO,
            });
        }

        self.edges.clear();
        for e in &data.edges {
            if let (Some(&a), Some(&b)) = (
                self.index_by_path.get(&e.source),
                self.index_by_path.get(&e.target),
            ) {
                self.edges.push((a, b));
            }
        }
    }

    pub fn reset_view(&mut self) {
        self.zoom = 1.0;
        self.pan = Vec2::ZERO;
    }

    fn step_physics(&mut self, dt: f32) {
        let n = self.nodes.len();
        if n == 0 {
            return;
        }
        let dt = dt.clamp(0.004, 0.032);
        let mut forces = vec![Vec2::ZERO; n];

        // Repulsion
        for i in 0..n {
            for j in (i + 1)..n {
                let mut delta = self.nodes[i].pos - self.nodes[j].pos;
                let dist_sq = delta.length_sq().max(25.0);
                let dist = dist_sq.sqrt();
                if dist < 0.01 {
                    delta = vec2(1.0, 0.5);
                }
                let f = (delta / dist) * (self.repulsion / dist_sq);
                forces[i] += f;
                forces[j] -= f;
            }
        }

        // Spring attraction along edges
        let rest_len = 115.0;
        let spring_k = 0.038;
        for &(a, b) in &self.edges {
            let delta = self.nodes[b].pos - self.nodes[a].pos;
            let dist = delta.length().max(0.1);
            let stretch = dist - rest_len;
            let f = (delta / dist) * (stretch * spring_k);
            forces[a] += f;
            forces[b] -= f;
        }

        // Gentle center gravity + integration
        for i in 0..n {
            if self.dragging_node == Some(i) {
                self.nodes[i].vel = Vec2::ZERO;
                continue;
            }
            forces[i] -= self.nodes[i].pos * 0.018;
            self.nodes[i].vel = (self.nodes[i].vel + forces[i] * (dt * 60.0)) * 0.84;
            let speed = self.nodes[i].vel.length();
            if speed > 14.0 {
                self.nodes[i].vel *= 14.0 / speed;
            }
            let vel = self.nodes[i].vel;
            self.nodes[i].pos += vel;
        }
    }

    /// Render the interactive full Graph View and return the clicked note path if any.
    pub fn show_full(
        &mut self,
        ui: &mut Ui,
        palette: &ResolvedPalette,
        active_note: Option<&str>,
    ) -> Option<String> {
        let mut clicked_path: Option<String> = None;

        // Top controls bar
        ui.horizontal(|ui| {
            ui.checkbox(&mut self.show_orphans, "Orphans");
            ui.checkbox(&mut self.show_ghosts, "Unresolved");
            ui.checkbox(&mut self.color_by_tag, "Color by #tag");
            ui.separator();
            ui.label("Repulsion");
            ui.add(egui::Slider::new(&mut self.repulsion, 1500.0..=12000.0).show_value(false));
            if ui.button("Reset View").clicked() {
                self.reset_view();
            }
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.label(
                    egui::RichText::new(format!(
                        "{} nodes · {} links",
                        self.nodes.len(),
                        self.edges.len()
                    ))
                    .small()
                    .color(palette.muted),
                );
            });
        });

        let avail = ui.available_size();
        let (rect, response) = ui.allocate_exact_size(avail, Sense::click_and_drag());
        let painter = ui.painter_at(rect);

        painter.rect_filled(rect, 0.0, palette.bg_primary);

        // Subtle dot grid background
        let grid_step = (34.0 * self.zoom).clamp(18.0, 64.0);
        let offset_x = (rect.center().x + self.pan.x) % grid_step;
        let offset_y = (rect.center().y + self.pan.y) % grid_step;
        let dot_color = if palette.is_dark {
            Color32::from_rgba_unmultiplied(255, 255, 255, 11)
        } else {
            Color32::from_rgba_unmultiplied(0, 0, 0, 14)
        };
        let mut gx = rect.left() + offset_x - grid_step;
        while gx < rect.right() {
            let mut gy = rect.top() + offset_y - grid_step;
            while gy < rect.bottom() {
                painter.circle_filled(pos2(gx, gy), 1.0, dot_color);
                gy += grid_step;
            }
            gx += grid_step;
        }

        // Handle scroll zoom
        if response.hovered() {
            let scroll = ui.input(|i| i.smooth_scroll_delta.y);
            if scroll.abs() > 0.1 {
                self.zoom = (self.zoom * (1.0 + scroll * 0.0022)).clamp(0.3, 3.2);
            }
        }

        let zoom = self.zoom;
        let center = rect.center() + self.pan;
        let to_screen = |p: Vec2| -> Pos2 { pos2(center.x + p.x * zoom, center.y + p.y * zoom) };
        let from_screen = |s: Pos2| -> Vec2 { vec2((s.x - center.x) / zoom, (s.y - center.y) / zoom) };

        let visible: Vec<bool> = self
            .nodes
            .iter()
            .map(|n| (self.show_orphans || n.degree > 0) && (self.show_ghosts || !n.is_ghost))
            .collect();

        // Hit test hovered node
        let pointer_pos = response.hover_pos().or_else(|| response.interact_pointer_pos());
        if self.dragging_node.is_none() {
            self.hovered_node = pointer_pos.and_then(|ptr| {
                let mut best: Option<(usize, f32)> = None;
                for (i, n) in self.nodes.iter().enumerate() {
                    if !visible[i] {
                        continue;
                    }
                    let r = node_radius(n.degree) * self.zoom + 6.0;
                    let d = to_screen(n.pos).distance(ptr);
                    if d <= r && best.is_none_or(|(_, bd)| d < bd) {
                        best = Some((i, d));
                    }
                }
                best.map(|(i, _)| i)
            });
        }

        // Drag node or pan background
        if response.drag_started() {
            self.dragging_node = self.hovered_node;
        }
        if response.dragged() {
            if let Some(idx) = self.dragging_node {
                if let Some(ptr) = response.interact_pointer_pos() {
                    self.nodes[idx].pos = from_screen(ptr);
                }
            } else {
                self.pan += response.drag_delta();
            }
        }
        if response.drag_stopped() {
            self.dragging_node = None;
        }

        if response.clicked() {
            if let Some(idx) = self.hovered_node {
                clicked_path = Some(self.nodes[idx].path.clone());
            }
        }

        // Step physics & request smooth repaint while interacting or settling
        self.step_physics(ui.input(|i| i.unstable_dt));
        let max_vel = self
            .nodes
            .iter()
            .map(|n| n.vel.length())
            .fold(0.0f32, f32::max);
        if max_vel > 0.08 || self.dragging_node.is_some() {
            ui.ctx().request_repaint();
        }

        // Neighbor highlight set
        let mut neighbors: HashSet<usize> = HashSet::new();
        if let Some(h) = self.hovered_node {
            neighbors.insert(h);
            for &(a, b) in &self.edges {
                if a == h {
                    neighbors.insert(b);
                } else if b == h {
                    neighbors.insert(a);
                }
            }
        }

        // Draw edges
        for &(a, b) in &self.edges {
            if !visible[a] || !visible[b] {
                continue;
            }
            let highlighted = self
                .hovered_node
                .is_some_and(|h| a == h || b == h);
            let dimmed = self.hovered_node.is_some() && !highlighted;
            let color = if highlighted {
                palette.accent_bright
            } else if dimmed {
                palette.border.linear_multiply(0.32)
            } else {
                palette.border
            };
            let width = if highlighted { 1.8_f32 } else { 1.0_f32 };
            painter.line_segment(
                [to_screen(self.nodes[a].pos), to_screen(self.nodes[b].pos)],
                Stroke::new(width, color),
            );
        }

        // Draw nodes & labels
        for (i, n) in self.nodes.iter().enumerate() {
            if !visible[i] {
                continue;
            }
            let screen = to_screen(n.pos);
            let base_r = node_radius(n.degree) * self.zoom.clamp(0.65, 1.8);
            let is_active = active_note == Some(n.path.as_str());
            let is_hovered = self.hovered_node == Some(i);
            let is_dimmed = self.hovered_node.is_some() && !neighbors.contains(&i);

            let mut fill = if n.is_ghost {
                palette.faint
            } else if is_active || is_hovered {
                palette.accent_bright
            } else if self.color_by_tag {
                n.primary_tag
                    .as_deref()
                    .map(|t| tag_color(t, palette.accent))
                    .unwrap_or(palette.accent)
            } else {
                palette.accent
            };

            if is_dimmed {
                fill = fill.linear_multiply(0.28);
            }

            if is_hovered || is_active {
                painter.circle_filled(
                    screen,
                    base_r + 8.0,
                    Color32::from_rgba_unmultiplied(
                        palette.accent.r(),
                        palette.accent.g(),
                        palette.accent.b(),
                        52,
                    ),
                );
            }

            if n.is_ghost {
                painter.circle_stroke(screen, base_r, Stroke::new(1.4_f32, fill));
            } else {
                painter.circle_filled(screen, base_r, fill);
            }

            if self.zoom >= 0.55 || is_hovered || is_active {
                let label_color = if is_dimmed {
                    palette.faint.linear_multiply(0.45)
                } else if is_hovered || is_active {
                    palette.text
                } else {
                    palette.muted
                };
                painter.text(
                    pos2(screen.x, screen.y + base_r + 10.0),
                    Align2::CENTER_CENTER,
                    &n.title,
                    FontId::proportional((11.5 * self.zoom.clamp(0.85, 1.15)).round()),
                    label_color,
                );
            }
        }

        clicked_path
    }
}

/// Compact Local Graph rendered inside the Right Sidebar showing direct neighbors of `center_path`.
pub fn show_local_graph(
    ui: &mut Ui,
    palette: &ResolvedPalette,
    data: &GraphData,
    center_path: &str,
) -> Option<String> {
    let mut clicked = None;
    let size = vec2(ui.available_width(), 190.0);
    let (rect, response) = ui.allocate_exact_size(size, Sense::click());
    let painter = ui.painter_at(rect);

    painter.rect_filled(rect, 6.0, palette.bg_primary);
    painter.rect_stroke(
        rect,
        6.0,
        Stroke::new(1.0_f32, palette.border),
        egui::StrokeKind::Inside,
    );

    let mut neighbors: Vec<&vault_index::GraphNode> = Vec::new();
    let mut seen: HashSet<&str> = HashSet::new();
    seen.insert(center_path);

    for e in &data.edges {
        let other = if e.source == center_path {
            Some(e.target.as_str())
        } else if e.target == center_path {
            Some(e.source.as_str())
        } else {
            None
        };
        if let Some(op) = other {
            if seen.insert(op) {
                if let Some(node) = data.nodes.iter().find(|n| n.path == op) {
                    neighbors.push(node);
                }
            }
        }
    }

    let c = rect.center();
    let radius = (rect.width().min(rect.height()) * 0.34).max(40.0);
    let ptr = response.hover_pos();

    // Draw edges & neighbor nodes
    let count = neighbors.len();
    for (i, nb) in neighbors.iter().enumerate() {
        let angle = (i as f32 / count.max(1) as f32) * std::f32::consts::TAU - std::f32::consts::FRAC_PI_2;
        let np = pos2(c.x + angle.cos() * radius, c.y + angle.sin() * radius);
        painter.line_segment([c, np], Stroke::new(1.0, palette.border));

        let hovered = ptr.is_some_and(|p| p.distance(np) <= 10.0);
        if response.clicked() && hovered {
            clicked = Some(nb.path.clone());
        }

        let color = if nb.is_ghost {
            palette.faint
        } else if hovered {
            palette.accent_bright
        } else {
            palette.muted
        };
        painter.circle_filled(np, if hovered { 5.5 } else { 4.2 }, color);
        let short: String = nb.title.chars().take(12).collect();
        painter.text(
            pos2(np.x, np.y + 10.0),
            Align2::CENTER_CENTER,
            short,
            FontId::proportional(9.5),
            if hovered { palette.text } else { palette.faint },
        );
    }

    // Center node
    painter.circle_filled(
        c,
        13.0,
        Color32::from_rgba_unmultiplied(palette.accent.r(), palette.accent.g(), palette.accent.b(), 55),
    );
    painter.circle_filled(c, 6.5, palette.accent_bright);
    let title = center_path
        .rsplit('/')
        .next()
        .unwrap_or(center_path)
        .trim_end_matches(".md");
    painter.text(
        pos2(c.x, c.y + 14.0),
        Align2::CENTER_CENTER,
        title,
        FontId::proportional(10.5),
        palette.text,
    );

    clicked
}

fn node_radius(degree: usize) -> f32 {
    (4.5 + (degree as f32).sqrt() * 2.1).clamp(4.5, 13.0)
}

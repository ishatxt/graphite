use crate::theme_ui::{icon_button, tag_color, Icon, ResolvedPalette};
use egui::{
    pos2, vec2, Align2, Color32, CornerRadius, FontId, Frame, Margin, Pos2, Sense, Stroke,
    TextEdit, Ui, Vec2,
};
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
    pub filter_query: String,
    pub show_orphans: bool,
    pub show_ghosts: bool,
    pub color_by_tag: bool,
    pub node_scale: f32,
    pub link_distance: f32,
    pub repulsion: f32,
    pub settings_open: bool,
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
            filter_query: String::new(),
            show_orphans: true,
            show_ghosts: true,
            color_by_tag: false,
            node_scale: 1.0,
            link_distance: 118.0,
            repulsion: 5400.0,
            settings_open: false,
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
            let radius = 92.0 + (idx as f32 % 4.0) * 40.0;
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
        let rest_len = self.link_distance.clamp(50.0, 260.0);
        let spring_k = 0.038;
        for &(a, b) in &self.edges {
            let delta = self.nodes[b].pos - self.nodes[a].pos;
            let dist = delta.length().max(0.1);
            let stretch = dist - rest_len;
            let f = (delta / dist) * (stretch * spring_k);
            forces[a] += f;
            forces[b] -= f;
        }

        // Gentle center gravity + damping integration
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

        let avail = ui.available_size();
        let (rect, response) = ui.allocate_exact_size(avail, Sense::click_and_drag());
        let painter = ui.painter_at(rect);

        // Pure dark canvas (#1e1e1e)
        painter.rect_filled(rect, 0.0, palette.bg_primary);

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

        let q = self.filter_query.trim().to_lowercase();
        let visible: Vec<bool> = self
            .nodes
            .iter()
            .map(|n| {
                let orphan_ok = self.show_orphans || n.degree > 0;
                let ghost_ok = self.show_ghosts || !n.is_ghost;
                let filter_ok = q.is_empty()
                    || n.title.to_lowercase().contains(&q)
                    || n.path.to_lowercase().contains(&q)
                    || n.primary_tag
                        .as_deref()
                        .is_some_and(|t| t.to_lowercase().contains(&q));
                orphan_ok && ghost_ok && filter_ok
            })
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
                    let r = node_radius(n.degree) * self.node_scale * self.zoom + 6.0;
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

        // Step physics & repaint while settling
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

        let base_edge_color = if palette.is_dark {
            Color32::from_rgb(58, 58, 58) // #3a3a3a
        } else {
            palette.border
        };
        let base_node_color = if palette.is_dark {
            Color32::from_rgb(136, 136, 136) // #888888
        } else {
            palette.muted
        };

        // Draw edges
        for &(a, b) in &self.edges {
            if !visible[a] || !visible[b] {
                continue;
            }
            let highlighted = self.hovered_node.is_some_and(|h| a == h || b == h);
            let dimmed = self.hovered_node.is_some() && !highlighted;
            let color = if highlighted {
                palette.accent_bright.linear_multiply(0.9)
            } else if dimmed {
                base_edge_color.linear_multiply(0.22)
            } else {
                base_edge_color
            };
            let width = if highlighted { 1.6_f32 } else { 1.0_f32 };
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
            let base_r = node_radius(n.degree) * self.node_scale * self.zoom.clamp(0.65, 1.8);
            let is_active = active_note == Some(n.path.as_str());
            let is_hovered = self.hovered_node == Some(i);
            let is_neighbor = self.hovered_node.is_some() && neighbors.contains(&i) && !is_hovered;
            let is_dimmed = self.hovered_node.is_some() && !neighbors.contains(&i);

            let mut fill = if n.is_ghost {
                palette.faint
            } else if is_hovered || is_active {
                palette.accent_bright
            } else if is_neighbor {
                palette.text
            } else if self.color_by_tag {
                n.primary_tag
                    .as_deref()
                    .map(|t| tag_color(t, base_node_color))
                    .unwrap_or(base_node_color)
            } else {
                base_node_color
            };

            if is_dimmed {
                fill = fill.linear_multiply(0.22);
            }

            if is_hovered || is_active {
                // Soft glow ring on hover / active node
                painter.circle_filled(
                    screen,
                    base_r + 10.0,
                    Color32::from_rgba_unmultiplied(
                        palette.accent_bright.r(),
                        palette.accent_bright.g(),
                        palette.accent_bright.b(),
                        40,
                    ),
                );
                painter.circle_stroke(
                    screen,
                    base_r + 3.0,
                    Stroke::new(
                        1.2_f32,
                        Color32::from_rgba_unmultiplied(
                            palette.accent_bright.r(),
                            palette.accent_bright.g(),
                            palette.accent_bright.b(),
                            110,
                        ),
                    ),
                );
            }

            if n.is_ghost {
                painter.circle_stroke(screen, base_r, Stroke::new(1.3_f32, fill));
            } else {
                painter.circle_filled(screen, base_r, fill);
            }

            if self.zoom >= 0.55 || is_hovered || is_active || is_neighbor {
                let label_color = if is_dimmed {
                    palette.faint.linear_multiply(0.28)
                } else if is_hovered || is_active {
                    palette.text
                } else if is_neighbor {
                    palette.text_secondary
                } else {
                    palette.muted
                };
                painter.text(
                    pos2(screen.x, screen.y + base_r + 11.0),
                    Align2::CENTER_CENTER,
                    &n.title,
                    FontId::proportional((11.5 * self.zoom.clamp(0.85, 1.15)).round()),
                    label_color,
                );
            }
        }

        // Bottom-left subtle node/edge count
        let vis_count = visible.iter().filter(|&&v| v).count();
        painter.text(
            pos2(rect.left() + 16.0, rect.bottom() - 14.0),
            Align2::LEFT_CENTER,
            format!("{vis_count} nodes · {} links", self.edges.len()),
            FontId::monospace(11.0),
            palette.faint,
        );

        // Top-right floating gear button + translucent dark filter/display popover
        let gear_area_pos = pos2(rect.right() - 44.0, rect.top() + 12.0);
        egui::Area::new(ui.id().with("graph_gear_btn"))
            .order(egui::Order::Middle)
            .fixed_pos(gear_area_pos)
            .show(ui.ctx(), |ui| {
                let bg = Color32::from_rgba_unmultiplied(
                    palette.bg_secondary.r(),
                    palette.bg_secondary.g(),
                    palette.bg_secondary.b(),
                    232,
                );
                Frame::new()
                    .fill(bg)
                    .stroke(Stroke::new(1.0_f32, palette.border_subtle))
                    .corner_radius(CornerRadius::same(6))
                    .inner_margin(Margin::same(1))
                    .show(ui, |ui| {
                        if icon_button(
                            ui,
                            Icon::Settings,
                            28.0,
                            15.0,
                            self.settings_open,
                            "Graph display & filters",
                            palette,
                        )
                        .clicked()
                        {
                            self.settings_open = !self.settings_open;
                        }
                    });
            });

        if self.settings_open {
            let pop_w = 248.0;
            let pop_pos = pos2(rect.right() - pop_w - 14.0, rect.top() + 48.0);
            egui::Area::new(ui.id().with("graph_popover"))
                .order(egui::Order::Foreground)
                .fixed_pos(pop_pos)
                .show(ui.ctx(), |ui| {
                    let bg = Color32::from_rgba_unmultiplied(
                        palette.bg_secondary.r(),
                        palette.bg_secondary.g(),
                        palette.bg_secondary.b(),
                        240,
                    );
                    Frame::new()
                        .fill(bg)
                        .stroke(Stroke::new(1.0_f32, palette.border_subtle))
                        .corner_radius(CornerRadius::same(8))
                        .inner_margin(Margin::same(12))
                        .shadow(egui::epaint::Shadow {
                            offset: [0, 8],
                            blur: 24,
                            spread: 0,
                            color: Color32::from_black_alpha(120),
                        })
                        .show(ui, |ui| {
                            ui.set_width(pop_w - 24.0);
                            ui.label(
                                egui::RichText::new("Filters")
                                    .size(12.0)
                                    .strong()
                                    .color(palette.text),
                            );
                            ui.add_space(4.0);
                            ui.add(
                                TextEdit::singleline(&mut self.filter_query)
                                    .hint_text("Filter files or #tag…")
                                    .desired_width(ui.available_width()),
                            );
                            ui.add_space(4.0);
                            ui.checkbox(&mut self.show_orphans, "Orphans");
                            ui.checkbox(&mut self.show_ghosts, "Unresolved links");
                            ui.checkbox(&mut self.color_by_tag, "Color by #tag");

                            ui.add_space(6.0);
                            ui.separator();
                            ui.add_space(4.0);
                            ui.label(
                                egui::RichText::new("Display")
                                    .size(12.0)
                                    .strong()
                                    .color(palette.text),
                            );
                            ui.add_space(2.0);
                            ui.label(
                                egui::RichText::new("Node size")
                                    .small()
                                    .color(palette.muted),
                            );
                            ui.add(
                                egui::Slider::new(&mut self.node_scale, 0.6..=1.8)
                                    .show_value(false),
                            );
                            ui.label(
                                egui::RichText::new("Link distance")
                                    .small()
                                    .color(palette.muted),
                            );
                            ui.add(
                                egui::Slider::new(&mut self.link_distance, 60.0..=220.0)
                                    .show_value(false),
                            );
                            ui.label(
                                egui::RichText::new("Repulsion")
                                    .small()
                                    .color(palette.muted),
                            );
                            ui.add(
                                egui::Slider::new(&mut self.repulsion, 1500.0..=12000.0)
                                    .show_value(false),
                            );
                            ui.add_space(6.0);
                            if ui
                                .add_sized(
                                    [ui.available_width(), 24.0],
                                    egui::Button::new("Reset View")
                                        .fill(palette.elevated)
                                        .stroke(Stroke::new(1.0_f32, palette.border)),
                                )
                                .clicked()
                            {
                                self.reset_view();
                            }
                        });
                });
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
    let size = vec2(ui.available_width(), 200.0);
    let (rect, response) = ui.allocate_exact_size(size, Sense::click());
    let painter = ui.painter_at(rect);

    painter.rect_filled(rect, 8.0, palette.bg_primary);
    painter.rect_stroke(
        rect,
        8.0,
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

    let edge_color = if palette.is_dark {
        Color32::from_rgb(58, 58, 58)
    } else {
        palette.border
    };

    // Draw edges & neighbor nodes
    let count = neighbors.len();
    for (i, nb) in neighbors.iter().enumerate() {
        let angle = (i as f32 / count.max(1) as f32) * std::f32::consts::TAU
            - std::f32::consts::FRAC_PI_2;
        let np = pos2(c.x + angle.cos() * radius, c.y + angle.sin() * radius);
        painter.line_segment(
            [c, np],
            Stroke::new(1.0, edge_color),
        );

        let hovered = ptr.is_some_and(|p| p.distance(np) <= 10.0);
        if response.clicked() && hovered {
            clicked = Some(nb.path.clone());
        }

        if hovered {
            painter.circle_filled(
                np,
                10.0,
                Color32::from_rgba_unmultiplied(
                    palette.accent_bright.r(),
                    palette.accent_bright.g(),
                    palette.accent_bright.b(),
                    45,
                ),
            );
        }

        let color = if nb.is_ghost {
            palette.faint
        } else if hovered {
            palette.accent_bright
        } else if palette.is_dark {
            Color32::from_rgb(136, 136, 136)
        } else {
            palette.muted
        };
        painter.circle_filled(np, if hovered { 5.4 } else { 4.2 }, color);
        let short: String = nb.title.chars().take(12).collect();
        painter.text(
            pos2(np.x, np.y + 11.0),
            Align2::CENTER_CENTER,
            short,
            FontId::proportional(9.5),
            if hovered { palette.text } else { palette.faint },
        );
    }

    // Center node with soft accent glow
    painter.circle_filled(
        c,
        13.0,
        Color32::from_rgba_unmultiplied(
            palette.accent_bright.r(),
            palette.accent_bright.g(),
            palette.accent_bright.b(),
            48,
        ),
    );
    painter.circle_filled(c, 6.2, palette.accent_bright);
    let title = center_path
        .rsplit('/')
        .next()
        .unwrap_or(center_path)
        .trim_end_matches(".md");
    painter.text(
        pos2(c.x, c.y + 15.0),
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

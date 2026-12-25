use crate::theme_ui::{hex_to_color32, ResolvedPalette};
use egui::{pos2, vec2, Align2, Color32, FontId, Pos2, Rect, Sense, Stroke, StrokeKind, Ui, Vec2};
use vault_core::{
    bezier_control_points, get_node_anchor_point, resolve_canvas_color, CanvasDocument,
    CanvasNode, CANVAS_PRESET_CODES,
};

pub struct CanvasViewState {
    pub zoom: f32,
    pub pan: Vec2,
    pub selected_node_id: Option<String>,
    dragging_node_id: Option<String>,
    drag_offset: Vec2,
    next_id: usize,
}

impl Default for CanvasViewState {
    fn default() -> Self {
        Self {
            zoom: 1.0,
            pan: Vec2::ZERO,
            selected_node_id: None,
            dragging_node_id: None,
            drag_offset: Vec2::ZERO,
            next_id: 1,
        }
    }
}

pub enum CanvasAction {
    Changed,
    OpenFile(String),
}

impl CanvasViewState {
    pub fn reset_view(&mut self) {
        self.zoom = 1.0;
        self.pan = Vec2::ZERO;
    }

    /// Render a JSON Canvas (`.canvas`) spatial board.
    pub fn show(
        &mut self,
        ui: &mut Ui,
        doc: &mut CanvasDocument,
        palette: &ResolvedPalette,
    ) -> Option<CanvasAction> {
        let mut action: Option<CanvasAction> = None;

        // Toolbar
        ui.horizontal(|ui| {
            if ui.small_button("+ Text Card").clicked() {
                let id = format!("card-{}", self.next_id);
                self.next_id += 1;
                let cx = -self.pan.x / self.zoom - 130.0;
                let cy = -self.pan.y / self.zoom - 70.0;
                doc.nodes.push(CanvasNode::new_text(id.clone(), cx, cy, "New idea card\n\nDrag to arrange."));
                self.selected_node_id = Some(id);
                action = Some(CanvasAction::Changed);
            }
            if ui.small_button("+ File Card").clicked() {
                let id = format!("file-{}", self.next_id);
                self.next_id += 1;
                let cx = -self.pan.x / self.zoom - 110.0;
                let cy = -self.pan.y / self.zoom - 50.0;
                doc.nodes.push(CanvasNode::new_file(id.clone(), cx, cy, "Welcome.md"));
                self.selected_node_id = Some(id);
                action = Some(CanvasAction::Changed);
            }
            if let Some(sel_id) = self.selected_node_id.clone() {
                ui.separator();
                for (code, hex) in CANVAS_PRESET_CODES {
                    let c = hex_to_color32(hex);
                    let btn = egui::Button::new("  ").fill(c).min_size(vec2(16.0, 16.0));
                    if ui.add(btn).on_hover_text(format!("Color {code}")).clicked() {
                        if let Some(n) = doc.nodes.iter_mut().find(|n| n.id == sel_id) {
                            n.color = Some(code.to_string());
                            action = Some(CanvasAction::Changed);
                        }
                    }
                }
                if ui.small_button("Delete").clicked() {
                    doc.nodes.retain(|n| n.id != sel_id);
                    doc.edges.retain(|e| e.from_node != sel_id && e.to_node != sel_id);
                    self.selected_node_id = None;
                    action = Some(CanvasAction::Changed);
                }
            }
            if ui.small_button("Reset View").clicked() {
                self.reset_view();
            }
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.label(
                    egui::RichText::new(format!(
                        "{}% · {} nodes · {} edges",
                        (self.zoom * 100.0).round() as i32,
                        doc.nodes.len(),
                        doc.edges.len()
                    ))
                    .monospace()
                    .small()
                    .color(palette.muted),
                );
            });
        });

        let avail = ui.available_size();
        let (rect, response) = ui.allocate_exact_size(avail, Sense::click_and_drag());
        let painter = ui.painter_at(rect);
        painter.rect_filled(rect, 0.0, palette.bg_primary);

        // Dot grid
        let step = (28.0 * self.zoom).clamp(14.0, 60.0);
        let ox = (rect.center().x + self.pan.x) % step;
        let oy = (rect.center().y + self.pan.y) % step;
        let dot = if palette.is_dark {
            Color32::from_rgba_unmultiplied(255, 255, 255, 13)
        } else {
            Color32::from_rgba_unmultiplied(0, 0, 0, 14)
        };
        let mut gx = rect.left() + ox - step;
        while gx < rect.right() {
            let mut gy = rect.top() + oy - step;
            while gy < rect.bottom() {
                painter.circle_filled(pos2(gx, gy), 1.0, dot);
                gy += step;
            }
            gx += step;
        }

        // Scroll zoom
        if response.hovered() {
            let scroll = ui.input(|i| i.smooth_scroll_delta.y);
            if scroll.abs() > 0.1 {
                self.zoom = (self.zoom * (1.0 + scroll * 0.002)).clamp(0.35, 2.5);
            }
        }

        let zoom = self.zoom;
        let center = rect.center() + self.pan;
        let to_screen = |x: f32, y: f32| -> Pos2 { pos2(center.x + x * zoom, center.y + y * zoom) };
        let to_world = |p: Pos2| -> Vec2 { vec2((p.x - center.x) / zoom, (p.y - center.y) / zoom) };

        // Hit-test topmost node under pointer
        let ptr_opt = response.hover_pos().or_else(|| response.interact_pointer_pos());
        let hit_id: Option<String> = ptr_opt.and_then(|ptr| {
            doc.nodes.iter().rev().find_map(|n| {
                let min = to_screen(n.x, n.y);
                let max = to_screen(n.x + n.width, n.y + n.height);
                if Rect::from_min_max(min, max).contains(ptr) {
                    Some(n.id.clone())
                } else {
                    None
                }
            })
        });

        // Selection & double-click file card
        if response.clicked() {
            self.selected_node_id = hit_id.clone();
        }
        if response.double_clicked() {
            if let Some(id) = hit_id.as_ref() {
                if let Some(node) = doc.nodes.iter().find(|n| &n.id == id) {
                    if node.node_type == "file" {
                        if let Some(file) = node.file.as_ref() {
                            action = Some(CanvasAction::OpenFile(file.clone()));
                        }
                    }
                }
            }
        }

        // Drag node or pan background
        if response.drag_started() {
            if let (Some(id), Some(ptr)) = (hit_id.clone(), ptr_opt) {
                if let Some(node) = doc.nodes.iter().find(|n| n.id == id) {
                    let wp = to_world(ptr);
                    self.drag_offset = vec2(wp.x - node.x, wp.y - node.y);
                    self.dragging_node_id = Some(id.clone());
                    self.selected_node_id = Some(id);
                }
            } else {
                self.dragging_node_id = None;
            }
        }
        if response.dragged() {
            if let Some(ref drag_id) = self.dragging_node_id {
                if let Some(ptr) = response.interact_pointer_pos() {
                    let wp = to_world(ptr);
                    if let Some(node) = doc.nodes.iter_mut().find(|n| &n.id == drag_id) {
                        node.x = wp.x - self.drag_offset.x;
                        node.y = wp.y - self.drag_offset.y;
                    }
                }
            } else {
                self.pan += response.drag_delta();
            }
        }
        if response.drag_stopped() {
            if self.dragging_node_id.take().is_some() {
                action = Some(CanvasAction::Changed);
            }
        }

        // Draw cubic Bezier edges
        for edge in &doc.edges {
            let Some(from_node) = doc.nodes.iter().find(|n| n.id == edge.from_node) else {
                continue;
            };
            let Some(to_node) = doc.nodes.iter().find(|n| n.id == edge.to_node) else {
                continue;
            };
            let p0 = get_node_anchor_point(from_node, edge.from_side);
            let p3 = get_node_anchor_point(to_node, edge.to_side);
            let (p1, p2) = bezier_control_points(p0, edge.from_side, p3, edge.to_side);
            let edge_color = resolve_canvas_color(edge.color.as_deref())
                .map(hex_to_color32)
                .unwrap_or(palette.accent_bright);
            let stroke = Stroke::new((1.5_f32 * zoom.clamp(0.7_f32, 1.4_f32)).max(1.0_f32), edge_color.linear_multiply(0.85_f32));

            let steps = 20;
            let mut prev = sample_bezier(p0, p1, p2, p3, 0.0);
            for s in 1..=steps {
                let t = s as f32 / steps as f32;
                let cur = sample_bezier(p0, p1, p2, p3, t);
                painter.line_segment([to_screen(prev.0, prev.1), to_screen(cur.0, cur.1)], stroke);
                prev = cur;
            }

            // Arrowhead at target anchor
            if edge.to_end.as_deref() != Some("none") {
                let back = sample_bezier(p0, p1, p2, p3, 0.92);
                let tip = to_screen(p3.0, p3.1);
                let tail = to_screen(back.0, back.1);
                let dir = (tip - tail).normalized();
                let perp = vec2(-dir.y, dir.x);
                let sz = (7.0 * zoom.clamp(0.7, 1.3)).max(4.5);
                painter.add(egui::Shape::convex_polygon(
                    vec![tip, tip - dir * sz + perp * (sz * 0.52), tip - dir * sz - perp * (sz * 0.52)],
                    edge_color,
                    Stroke::NONE,
                ));
            }

            if let Some(ref lbl) = edge.label {
                let mid = sample_bezier(p0, p1, p2, p3, 0.5);
                painter.text(
                    to_screen(mid.0, mid.1),
                    Align2::CENTER_CENTER,
                    lbl,
                    FontId::proportional((10.5 * zoom.clamp(0.75, 1.15)).round()),
                    palette.muted,
                );
            }
        }

        // Draw canvas nodes
        for node in &doc.nodes {
            let min = to_screen(node.x, node.y);
            let max = to_screen(node.x + node.width, node.y + node.height);
            let card = Rect::from_min_max(min, max);
            let accent = resolve_canvas_color(node.color.as_deref())
                .map(hex_to_color32)
                .unwrap_or(palette.border);
            let is_selected = self.selected_node_id.as_deref() == Some(node.id.as_str());

            painter.rect_filled(card, 7.0 * zoom.clamp(0.6, 1.3), palette.bg_secondary);
            painter.rect_stroke(
                card,
                7.0 * zoom.clamp(0.6, 1.3),
                Stroke::new(
                    if is_selected { 2.0_f32 } else { 1.2_f32 },
                    if is_selected { palette.accent_bright } else { accent },
                ),
                StrokeKind::Inside,
            );

            // Accent top bar
            let header = Rect::from_min_max(min, pos2(max.x, (min.y + 24.0 * zoom).min(max.y)));
            painter.rect_filled(
                header,
                0.0,
                Color32::from_rgba_unmultiplied(accent.r(), accent.g(), accent.b(), 34),
            );

            let badge = if node.node_type == "file" {
                node.file
                    .as_deref()
                    .and_then(|f| f.rsplit('/').next())
                    .unwrap_or("File")
            } else if node.node_type == "link" {
                node.url.as_deref().unwrap_or("Link")
            } else {
                "Note Card"
            };
            painter.text(
                pos2(min.x + 10.0 * zoom, min.y + 12.0 * zoom),
                Align2::LEFT_CENTER,
                badge,
                FontId::proportional((11.0 * zoom.clamp(0.75, 1.2)).round()),
                if node.node_type == "file" { palette.accent_bright } else { palette.muted },
            );

            let body = if node.node_type == "file" {
                node.file
                    .as_deref()
                    .map(|f| format!("{f}\n(Double-click to open)"))
                    .unwrap_or_default()
            } else {
                node.text.clone().unwrap_or_default()
            };
            let snippet: String = body.chars().take(160).collect();
            let content_pos = pos2(min.x + 10.0 * zoom, min.y + 34.0 * zoom);
            let galley = painter.layout(
                snippet,
                FontId::proportional((12.0 * zoom.clamp(0.7, 1.2)).round()),
                palette.text,
                (card.width() - 20.0 * zoom).max(40.0),
            );
            painter.galley(content_pos, galley, palette.text);
        }

        action
    }
}

fn sample_bezier(
    p0: (f32, f32),
    p1: (f32, f32),
    p2: (f32, f32),
    p3: (f32, f32),
    t: f32,
) -> (f32, f32) {
    let mt = 1.0 - t;
    let x = mt * mt * mt * p0.0
        + 3.0 * mt * mt * t * p1.0
        + 3.0 * mt * t * t * p2.0
        + t * t * t * p3.0;
    let y = mt * mt * mt * p0.1
        + 3.0 * mt * mt * t * p1.1
        + 3.0 * mt * t * t * p2.1
        + t * t * t * p3.1;
    (x, y)
}

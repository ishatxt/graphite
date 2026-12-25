use egui::{
    pos2, vec2, Color32, CornerRadius, FontData, FontDefinitions, FontFamily, FontId, Margin,
    Painter, Pos2, Rect, Response, Sense, Shape, Stroke, Style, Ui, Visuals,
};
use std::fs;
use std::path::Path;
use std::sync::Arc;
use vault_theme::{parse_hex_rgb, GraphiteTheme};

const BOLD_FAMILY_NAME: &str = "bold";

/// Return a `FontId` using the registered bold sans family (falls back to regular sans).
pub fn bold_font(size: f32) -> FontId {
    FontId::new(size, FontFamily::Name(Arc::from(BOLD_FAMILY_NAME)))
}

/// Golden-ratio editor heading scale (relative to body `base`, default 16.0px).
/// H1 = 1.618x (25.9), H2 = 1.462x (23.4), H3 = 1.318x (21.1),
/// H4 = 1.188x (19.0), H5 = 1.076x (17.2), H6 = 1.0x (16.0).
pub fn heading_size(base: f32, level: usize) -> f32 {
    let mult = match level {
        1 => 1.618,
        2 => 1.462,
        3 => 1.318,
        4 => 1.188,
        5 => 1.076,
        _ => 1.0,
    };
    base * mult
}

/// Load clean system sans-serif, bold sans, and monospace fonts into `egui`.
/// Falls back gracefully to `egui`'s bundled default fonts if none are found.
pub fn install_system_fonts(ctx: &egui::Context) {
    let mut fonts = FontDefinitions::default();

    let sans_candidates = [
        // Linux
        "/usr/share/fonts/truetype/inter/Inter-Regular.ttf",
        "/usr/share/fonts/opentype/inter/Inter-Regular.otf",
        "/usr/share/fonts/truetype/cantarell/Cantarell-Regular.ttf",
        "/usr/share/fonts/opentype/cantarell/Cantarell-Regular.otf",
        "/usr/share/fonts/truetype/ubuntu/Ubuntu-R.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        // macOS
        "/Library/Fonts/Inter-Regular.ttf",
        "/System/Library/Fonts/SFNS.ttf",
        "/System/Library/Fonts/HelveticaNeue.ttc",
        // Windows
        "C:\\Windows\\Fonts\\segoeui.ttf",
        "C:\\Windows\\Fonts\\arial.ttf",
    ];

    let bold_candidates = [
        // Linux
        "/usr/share/fonts/truetype/inter/Inter-Bold.ttf",
        "/usr/share/fonts/opentype/inter/Inter-Bold.otf",
        "/usr/share/fonts/truetype/cantarell/Cantarell-Bold.ttf",
        "/usr/share/fonts/opentype/cantarell/Cantarell-Bold.otf",
        "/usr/share/fonts/truetype/ubuntu/Ubuntu-B.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        // macOS
        "/Library/Fonts/Inter-Bold.ttf",
        // Windows
        "C:\\Windows\\Fonts\\segoeuib.ttf",
        "C:\\Windows\\Fonts\\arialbd.ttf",
    ];

    let mono_candidates = [
        // Linux
        "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf",
        "/usr/share/fonts/truetype/firacode/FiraCode-Regular.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        // macOS
        "/Library/Fonts/JetBrainsMono-Regular.ttf",
        "/System/Library/Fonts/SFNSMono.ttf",
        "/System/Library/Fonts/Menlo.ttc",
        // Windows
        "C:\\Windows\\Fonts\\CascadiaMono.ttf",
        "C:\\Windows\\Fonts\\consola.ttf",
    ];

    let loaded_sans = try_load_first(&sans_candidates);
    if let Some(bytes) = loaded_sans {
        fonts
            .font_data
            .insert("graphite_sans".to_owned(), Arc::new(FontData::from_owned(bytes)));
        fonts
            .families
            .entry(FontFamily::Proportional)
            .or_default()
            .insert(0, "graphite_sans".to_owned());
    }

    let mut bold_chain = Vec::new();
    if let Some(bytes) = try_load_first(&bold_candidates) {
        fonts
            .font_data
            .insert("graphite_sans_bold".to_owned(), Arc::new(FontData::from_owned(bytes)));
        bold_chain.push("graphite_sans_bold".to_owned());
    }
    if let Some(prop) = fonts.families.get(&FontFamily::Proportional) {
        for f in prop {
            if !bold_chain.contains(f) {
                bold_chain.push(f.clone());
            }
        }
    }
    fonts
        .families
        .insert(FontFamily::Name(Arc::from(BOLD_FAMILY_NAME)), bold_chain);

    if let Some(bytes) = try_load_first(&mono_candidates) {
        fonts
            .font_data
            .insert("graphite_mono".to_owned(), Arc::new(FontData::from_owned(bytes)));
        fonts
            .families
            .entry(FontFamily::Monospace)
            .or_default()
            .insert(0, "graphite_mono".to_owned());
    }

    ctx.set_fonts(fonts);
}

fn try_load_first(paths: &[&str]) -> Option<Vec<u8>> {
    for p in paths {
        let path = Path::new(p);
        if path.is_file() {
            if let Ok(bytes) = fs::read(path) {
                if !bytes.is_empty() {
                    return Some(bytes);
                }
            }
        }
    }
    None
}

#[derive(Debug, Clone)]
pub struct ResolvedPalette {
    /// base_00 — Editor Canvas
    pub bg_primary: Color32,
    /// base_20 — Left & Right Sidebars
    pub bg_secondary: Color32,
    /// base_05 — Ribbon & Status Bar
    pub ribbon: Color32,
    /// base_10 — Tab Bar, Code Blocks, Elevated Surfaces
    pub tab_bar: Color32,
    /// base_25 — Hover Fill / Secondary Pill
    pub elevated: Color32,
    /// Active tree / nav item fill (#323232)
    pub active_item: Color32,
    /// base_30 — 1px Hairline Dividers & Borders
    pub border: Color32,
    /// base_35 — Focused Borders & Scrollbar Handle
    pub border_subtle: Color32,
    /// base_40 — Subtle Disabled / Guide Lines
    pub base_40: Color32,
    /// base_100 — Primary Text
    pub text: Color32,
    /// base_70 — Secondary Body / Sidebar Items
    pub text_secondary: Color32,
    /// base_60 — Muted Labels / Breadcrumbs
    pub muted: Color32,
    /// base_50 — Faint Icons / Syntax Markers
    pub faint: Color32,
    /// Interactive / Strong Accent Fill (#7c3aed)
    pub accent: Color32,
    /// Primary Accent Highlight (#a882ff)
    pub accent_bright: Color32,
    /// Selection Tint (32% alpha in dark themes)
    pub selection: Color32,
    pub callout_info: Color32,
    pub callout_warning: Color32,
    pub callout_tip: Color32,
    pub danger: Color32,
    pub red: Color32,
    pub orange: Color32,
    pub yellow: Color32,
    pub green: Color32,
    pub cyan: Color32,
    pub blue: Color32,
    pub purple: Color32,
    pub pink: Color32,
    pub is_dark: bool,
    pub font_size: f32,
    pub radius: f32,
}

impl ResolvedPalette {
    pub fn from_theme(
        theme: &GraphiteTheme,
        accent_override: Option<&str>,
        font_size: f32,
    ) -> Self {
        let accent_hex = accent_override.unwrap_or(&theme.colors.accent);
        let accent = hex_to_color32(accent_hex);
        let accent_bright = if accent_override.is_some() {
            lighten(accent, 0.24)
        } else {
            hex_to_color32(&theme.colors.accent_bright)
        };
        let sel_base = if accent_override.is_some() {
            accent
        } else {
            hex_to_color32(&theme.colors.selection)
        };
        // Exact rgba(124, 58, 237, 0.32) -> alpha 82 in dark themes
        let selection = Color32::from_rgba_unmultiplied(
            sel_base.r(),
            sel_base.g(),
            sel_base.b(),
            if theme.is_dark { 82 } else { 52 },
        );
        Self {
            bg_primary: hex_to_color32(&theme.colors.background_primary),
            bg_secondary: hex_to_color32(&theme.colors.background_secondary),
            ribbon: hex_to_color32(&theme.colors.ribbon_background),
            tab_bar: hex_to_color32(&theme.colors.tab_bar_background),
            elevated: hex_to_color32(&theme.colors.surface_elevated),
            active_item: hex_to_color32(&theme.colors.bg_active_item),
            border: hex_to_color32(&theme.colors.border),
            border_subtle: hex_to_color32(&theme.colors.border_subtle),
            base_40: hex_to_color32(&theme.colors.base_40),
            text: hex_to_color32(&theme.colors.text_primary),
            text_secondary: hex_to_color32(&theme.colors.text_secondary),
            muted: hex_to_color32(&theme.colors.text_muted),
            faint: hex_to_color32(&theme.colors.text_faint),
            accent,
            accent_bright,
            selection,
            callout_info: hex_to_color32(&theme.colors.callout_info),
            callout_warning: hex_to_color32(&theme.colors.callout_warning),
            callout_tip: hex_to_color32(&theme.colors.callout_tip),
            danger: hex_to_color32(&theme.colors.danger),
            red: hex_to_color32(&theme.colors.red),
            orange: hex_to_color32(&theme.colors.orange),
            yellow: hex_to_color32(&theme.colors.yellow),
            green: hex_to_color32(&theme.colors.green),
            cyan: hex_to_color32(&theme.colors.cyan),
            blue: hex_to_color32(&theme.colors.blue),
            purple: hex_to_color32(&theme.colors.purple),
            pink: hex_to_color32(&theme.colors.pink),
            is_dark: theme.is_dark,
            font_size,
            radius: theme.metrics.border_radius,
        }
    }

    pub fn tag_pill_bg(&self) -> Color32 {
        Color32::from_rgba_unmultiplied(
            self.accent_bright.r(),
            self.accent_bright.g(),
            self.accent_bright.b(),
            36, // rgba(168, 130, 255, 0.14)
        )
    }

    pub fn apply_to_ctx(&self, ctx: &egui::Context) {
        let mut visuals = if self.is_dark {
            Visuals::dark()
        } else {
            Visuals::light()
        };

        visuals.panel_fill = self.bg_primary;
        visuals.window_fill = self.tab_bar;
        visuals.extreme_bg_color = self.ribbon;
        visuals.faint_bg_color = self.elevated;
        visuals.selection.bg_fill = self.selection;
        visuals.selection.stroke = Stroke::new(1.0_f32, self.accent_bright);
        visuals.hyperlink_color = self.accent_bright;
        visuals.override_text_color = Some(self.text);

        let r = CornerRadius::same(self.radius as u8);
        // Strip default boxy chrome completely
        visuals.widgets.noninteractive.bg_fill = self.bg_secondary;
        visuals.widgets.noninteractive.weak_bg_fill = Color32::TRANSPARENT;
        visuals.widgets.noninteractive.bg_stroke = Stroke::NONE;
        visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0_f32, self.text);
        visuals.widgets.noninteractive.corner_radius = r;

        visuals.widgets.inactive.bg_fill = Color32::TRANSPARENT;
        visuals.widgets.inactive.weak_bg_fill = Color32::TRANSPARENT;
        visuals.widgets.inactive.bg_stroke = Stroke::NONE;
        visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, self.muted);
        visuals.widgets.inactive.corner_radius = r;

        visuals.widgets.hovered.bg_fill = self.elevated;
        visuals.widgets.hovered.weak_bg_fill = self.elevated;
        visuals.widgets.hovered.bg_stroke = Stroke::NONE;
        visuals.widgets.hovered.fg_stroke = Stroke::new(1.0_f32, self.text);
        visuals.widgets.hovered.corner_radius = r;

        visuals.widgets.active.bg_fill = self.border_subtle;
        visuals.widgets.active.weak_bg_fill = self.active_item;
        visuals.widgets.active.bg_stroke = Stroke::NONE;
        visuals.widgets.active.fg_stroke = Stroke::new(1.0_f32, self.accent_bright);
        visuals.widgets.active.corner_radius = r;

        visuals.widgets.open.bg_fill = self.elevated;
        visuals.widgets.open.weak_bg_fill = self.elevated;
        visuals.widgets.open.bg_stroke = Stroke::new(1.0_f32, self.border_subtle);
        visuals.widgets.open.fg_stroke = Stroke::new(1.0_f32, self.text);
        visuals.widgets.open.corner_radius = r;

        visuals.window_stroke = Stroke::new(1.0_f32, self.border_subtle);
        visuals.window_corner_radius = CornerRadius::same(8);
        visuals.menu_corner_radius = CornerRadius::same(6);
        visuals.popup_shadow = egui::epaint::Shadow {
            offset: [0, 10],
            blur: 28,
            spread: 0,
            color: Color32::from_black_alpha(if self.is_dark { 155 } else { 42 }),
        };
        visuals.window_shadow = visuals.popup_shadow;
        visuals.resize_corner_size = 6.0;
        visuals.clip_rect_margin = 2.0;

        let mut style = Style {
            visuals,
            ..Default::default()
        };
        // Strict 4px desktop grid
        style.spacing.item_spacing = vec2(8.0, 4.0);
        style.spacing.button_padding = vec2(8.0, 4.0);
        style.spacing.window_margin = Margin::same(16);
        style.spacing.menu_margin = Margin::same(4);
        style.spacing.indent = 16.0;
        style.spacing.icon_width = 16.0;
        style.spacing.icon_spacing = 6.0;

        // Ultra-thin floating scrollbars (track transparent)
        style.spacing.scroll.floating = true;
        style.spacing.scroll.bar_width = 6.0;
        style.spacing.scroll.handle_min_length = 28.0;
        style.spacing.scroll.bar_inner_margin = 2.0;
        style.spacing.scroll.bar_outer_margin = 2.0;
        style.spacing.scroll.floating_width = 6.0;
        style.spacing.scroll.floating_allocated_width = 0.0;
        style.spacing.scroll.foreground_color = false;

        // Exact UI typography scale
        style.text_styles.insert(
            egui::TextStyle::Body,
            FontId::proportional(self.font_size.clamp(12.0, 22.0)),
        );
        style.text_styles.insert(
            egui::TextStyle::Button,
            FontId::proportional(14.0),
        );
        style.text_styles.insert(
            egui::TextStyle::Monospace,
            FontId::monospace((self.font_size - 2.0).clamp(11.0, 20.0)),
        );
        style.text_styles.insert(
            egui::TextStyle::Small,
            FontId::proportional(12.0),
        );
        style.text_styles.insert(
            egui::TextStyle::Heading,
            bold_font(20.0),
        );

        ctx.set_style(style);
    }
}

/// Sleek Settings toggle switch (`36x20px`).
pub fn toggle_switch(ui: &mut Ui, on: &mut bool, palette: &ResolvedPalette) -> Response {
    let desired = vec2(36.0, 20.0);
    let (rect, mut resp) = ui.allocate_exact_size(desired, Sense::click());
    if resp.clicked() {
        *on = !*on;
        resp.mark_changed();
    }
    if ui.is_rect_visible(rect) {
        let how_on = ui.ctx().animate_bool_responsive(resp.id, *on);
        let bg = if *on {
            palette.accent
        } else if resp.hovered() {
            palette.base_40
        } else {
            palette.border_subtle
        };
        let r = rect.height() * 0.5;
        ui.painter().rect_filled(rect, CornerRadius::same(r as u8), bg);
        let thumb_x = egui::lerp((rect.left() + r)..=(rect.right() - r), how_on);
        let thumb_r = r - 3.0;
        ui.painter().circle_filled(
            pos2(thumb_x, rect.center().y),
            thumb_r,
            Color32::from_rgb(245, 245, 247),
        );
    }
    resp
}

/// Crisp minimalist monochrome Lucide-style vector icons drawn via `egui::Painter`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Icon {
    SidebarLeft,
    SidebarRight,
    QuickSwitcher,
    GraphView,
    Canvas,
    DailyNote,
    CommandPalette,
    FileExplorer,
    FileText,
    Search,
    Bookmarks,
    Backlinks,
    OutgoingLinks,
    Tags,
    Outline,
    LocalGraph,
    Settings,
    Plus,
    Close,
    ChevronRight,
    ChevronDown,
    ArrowLeft,
    ArrowRight,
    MoreVertical,
    SplitVertical,
    Star,
    StarFilled,
    NewNote,
    NewFolder,
    Sort,
    CollapseAll,
    ExpandAll,
    EditPen,
    BookOpen,
    SplitCols,
    Sparkle,
    Copy,
    Check,
    Link,
    GraphiteLogo,
}

/// Allocate and paint a flat monochrome icon button with `base_25` hover pill.
pub fn icon_button(
    ui: &mut Ui,
    icon: Icon,
    box_size: f32,
    icon_size: f32,
    active: bool,
    tooltip: &str,
    palette: &ResolvedPalette,
) -> Response {
    let (rect, resp) = ui.allocate_exact_size(vec2(box_size, box_size), Sense::click());
    if ui.is_rect_visible(rect) {
        let hovered = resp.hovered();
        if active || hovered {
            ui.painter()
                .rect_filled(rect, CornerRadius::same(6), palette.elevated);
        }
        let color = if active {
            palette.accent_bright
        } else if hovered {
            palette.text
        } else {
            palette.muted
        };
        let icon_rect = Rect::from_center_size(rect.center(), vec2(icon_size, icon_size));
        if icon == Icon::GraphiteLogo {
            paint_graphite_logo(ui.painter(), icon_rect, palette, active || hovered);
        } else {
            paint_icon(ui.painter(), icon_rect, icon, color, 1.4);
        }
    }
    resp.on_hover_text(tooltip)
}

/// Draw the Graphite isometric hexagon cube logo (`VaultHexagon`).
pub fn paint_graphite_logo(
    painter: &Painter,
    rect: Rect,
    palette: &ResolvedPalette,
    highlighted: bool,
) {
    let c = rect.center();
    let r = rect.width().min(rect.height()) * 0.44;
    let dx = r * 0.866;
    let dy = r * 0.5;
    let top = pos2(c.x, c.y - r);
    let tr = pos2(c.x + dx, c.y - dy);
    let br = pos2(c.x + dx, c.y + dy);
    let bot = pos2(c.x, c.y + r);
    let bl = pos2(c.x - dx, c.y + dy);
    let tl = pos2(c.x - dx, c.y - dy);

    let outer = if highlighted {
        palette.accent_bright
    } else {
        palette.accent_bright.linear_multiply(0.9_f32)
    };
    let inner = palette.accent.linear_multiply(0.85_f32);

    painter.add(Shape::closed_line(
        vec![top, tr, br, bot, bl, tl],
        Stroke::new(1.4_f32, outer),
    ));
    painter.line_segment([top, c], Stroke::new(1.15_f32, inner));
    painter.line_segment([c, tr], Stroke::new(1.15_f32, inner));
    painter.line_segment([c, tl], Stroke::new(1.15_f32, inner));
    painter.line_segment([c, bot], Stroke::new(1.15_f32, inner));
    painter.circle_filled(c, (r * 0.2).max(1.6), outer);
}

/// Line segment with simulated rounded stroke caps for Lucide-style crispness.
fn cap_seg(painter: &Painter, a: Pos2, b: Pos2, stroke: Stroke) {
    painter.line_segment([a, b], stroke);
    let r = stroke.width * 0.48;
    painter.circle_filled(a, r, stroke.color);
    painter.circle_filled(b, r, stroke.color);
}

/// Paint a crisp 16–18px monochrome Lucide-style vector icon inside `rect`.
pub fn paint_icon(painter: &Painter, rect: Rect, icon: Icon, color: Color32, sw: f32) {
    let s = Stroke::new(sw, color);
    let l = rect.left();
    let r = rect.right();
    let t = rect.top();
    let b = rect.bottom();
    let w = rect.width();
    let h = rect.height();
    let c = rect.center();
    let p = |fx: f32, fy: f32| -> Pos2 { pos2(l + w * fx, t + h * fy) };

    match icon {
        Icon::SidebarLeft => {
            painter.rect_stroke(
                Rect::from_min_max(p(0.1, 0.16), p(0.9, 0.84)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            cap_seg(painter, p(0.36, 0.16), p(0.36, 0.84), s);
        }
        Icon::SidebarRight => {
            painter.rect_stroke(
                Rect::from_min_max(p(0.1, 0.16), p(0.9, 0.84)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            cap_seg(painter, p(0.64, 0.16), p(0.64, 0.84), s);
        }
        Icon::QuickSwitcher => {
            painter.rect_stroke(
                Rect::from_min_max(p(0.14, 0.16), p(0.86, 0.84)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            cap_seg(painter, p(0.3, 0.42), p(0.7, 0.42), s);
            cap_seg(painter, p(0.3, 0.62), p(0.56, 0.62), s);
        }
        Icon::GraphView | Icon::LocalGraph => {
            let a = p(0.24, 0.30);
            let bb = p(0.76, 0.26);
            let cc = p(0.52, 0.76);
            let d = p(0.20, 0.72);
            painter.line_segment([a, bb], s);
            painter.line_segment([a, cc], s);
            painter.line_segment([bb, cc], s);
            painter.line_segment([a, d], s);
            painter.circle_filled(a, w * 0.11, color);
            painter.circle_filled(bb, w * 0.11, color);
            painter.circle_filled(cc, w * 0.12, color);
            painter.circle_stroke(d, w * 0.085, s);
        }
        Icon::Canvas => {
            painter.rect_stroke(
                Rect::from_min_max(p(0.12, 0.14), p(0.46, 0.48)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            painter.rect_stroke(
                Rect::from_min_max(p(0.54, 0.14), p(0.88, 0.56)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            painter.rect_stroke(
                Rect::from_min_max(p(0.12, 0.58), p(0.48, 0.88)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            painter.line_segment([p(0.46, 0.31), p(0.54, 0.31)], s);
            painter.line_segment([p(0.29, 0.48), p(0.29, 0.58)], s);
        }
        Icon::DailyNote => {
            painter.rect_stroke(
                Rect::from_min_max(p(0.14, 0.22), p(0.86, 0.86)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            painter.line_segment([p(0.14, 0.40), p(0.86, 0.40)], s);
            cap_seg(painter, p(0.32, 0.12), p(0.32, 0.28), s);
            cap_seg(painter, p(0.68, 0.12), p(0.68, 0.28), s);
            painter.circle_filled(p(0.5, 0.63), w * 0.075, color);
        }
        Icon::CommandPalette => {
            painter.rect_stroke(
                Rect::from_min_max(p(0.12, 0.16), p(0.88, 0.84)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            painter.add(Shape::line(
                vec![p(0.28, 0.38), p(0.44, 0.52), p(0.28, 0.66)],
                s,
            ));
            cap_seg(painter, p(0.52, 0.66), p(0.72, 0.66), s);
        }
        Icon::FileExplorer => {
            painter.add(Shape::closed_line(
                vec![
                    p(0.12, 0.24),
                    p(0.42, 0.24),
                    p(0.52, 0.34),
                    p(0.88, 0.34),
                    p(0.88, 0.82),
                    p(0.12, 0.82),
                ],
                s,
            ));
        }
        Icon::FileText => {
            painter.add(Shape::closed_line(
                vec![
                    p(0.22, 0.12),
                    p(0.60, 0.12),
                    p(0.78, 0.30),
                    p(0.78, 0.88),
                    p(0.22, 0.88),
                ],
                s,
            ));
            painter.add(Shape::line(
                vec![p(0.60, 0.12), p(0.60, 0.30), p(0.78, 0.30)],
                s,
            ));
            cap_seg(painter, p(0.36, 0.52), p(0.64, 0.52), s);
            cap_seg(painter, p(0.36, 0.68), p(0.56, 0.68), s);
        }
        Icon::Search => {
            painter.circle_stroke(p(0.44, 0.44), w * 0.26, s);
            cap_seg(painter, p(0.64, 0.64), p(0.86, 0.86), s);
        }
        Icon::Bookmarks => {
            painter.add(Shape::closed_line(
                vec![
                    p(0.24, 0.14),
                    p(0.76, 0.14),
                    p(0.76, 0.88),
                    p(0.50, 0.68),
                    p(0.24, 0.88),
                ],
                s,
            ));
        }
        Icon::Backlinks => {
            cap_seg(painter, p(0.78, 0.50), p(0.22, 0.50), s);
            painter.add(Shape::line(
                vec![p(0.42, 0.30), p(0.22, 0.50), p(0.42, 0.70)],
                s,
            ));
            cap_seg(painter, p(0.78, 0.26), p(0.78, 0.74), s);
        }
        Icon::OutgoingLinks => {
            cap_seg(painter, p(0.22, 0.50), p(0.78, 0.50), s);
            painter.add(Shape::line(
                vec![p(0.58, 0.30), p(0.78, 0.50), p(0.58, 0.70)],
                s,
            ));
            cap_seg(painter, p(0.22, 0.26), p(0.22, 0.74), s);
        }
        Icon::Tags => {
            cap_seg(painter, p(0.38, 0.16), p(0.28, 0.84), s);
            cap_seg(painter, p(0.72, 0.16), p(0.62, 0.84), s);
            cap_seg(painter, p(0.16, 0.38), p(0.84, 0.38), s);
            cap_seg(painter, p(0.14, 0.64), p(0.82, 0.64), s);
        }
        Icon::Outline => {
            cap_seg(painter, p(0.16, 0.28), p(0.84, 0.28), s);
            cap_seg(painter, p(0.30, 0.50), p(0.84, 0.50), s);
            cap_seg(painter, p(0.30, 0.72), p(0.72, 0.72), s);
            painter.circle_filled(p(0.18, 0.50), 1.1, color);
            painter.circle_filled(p(0.18, 0.72), 1.1, color);
        }
        Icon::Settings => {
            painter.circle_stroke(c, w * 0.21, s);
            for i in 0..8 {
                let ang = (i as f32) * std::f32::consts::FRAC_PI_4;
                let dir = vec2(ang.cos(), ang.sin());
                cap_seg(painter, c + dir * (w * 0.29), c + dir * (w * 0.42), s);
            }
        }
        Icon::Plus => {
            cap_seg(painter, pos2(c.x, t + h * 0.2), pos2(c.x, b - h * 0.2), s);
            cap_seg(painter, pos2(l + w * 0.2, c.y), pos2(r - w * 0.2, c.y), s);
        }
        Icon::Close => {
            cap_seg(painter, p(0.24, 0.24), p(0.76, 0.76), s);
            cap_seg(painter, p(0.76, 0.24), p(0.24, 0.76), s);
        }
        Icon::ChevronRight => {
            painter.add(Shape::line(
                vec![p(0.36, 0.24), p(0.64, 0.50), p(0.36, 0.76)],
                s,
            ));
        }
        Icon::ChevronDown => {
            painter.add(Shape::line(
                vec![p(0.24, 0.36), p(0.50, 0.64), p(0.76, 0.36)],
                s,
            ));
        }
        Icon::ArrowLeft => {
            cap_seg(painter, p(0.80, 0.50), p(0.22, 0.50), s);
            painter.add(Shape::line(
                vec![p(0.46, 0.26), p(0.22, 0.50), p(0.46, 0.74)],
                s,
            ));
        }
        Icon::ArrowRight => {
            cap_seg(painter, p(0.20, 0.50), p(0.78, 0.50), s);
            painter.add(Shape::line(
                vec![p(0.54, 0.26), p(0.78, 0.50), p(0.54, 0.74)],
                s,
            ));
        }
        Icon::MoreVertical => {
            painter.circle_filled(p(0.5, 0.24), 1.35, color);
            painter.circle_filled(p(0.5, 0.50), 1.35, color);
            painter.circle_filled(p(0.5, 0.76), 1.35, color);
        }
        Icon::SplitVertical | Icon::SplitCols => {
            painter.rect_stroke(
                Rect::from_min_max(p(0.12, 0.16), p(0.88, 0.84)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            painter.line_segment([p(0.50, 0.16), p(0.50, 0.84)], s);
        }
        Icon::Star | Icon::StarFilled => {
            let mut pts = Vec::with_capacity(10);
            for i in 0..10 {
                let rad = if i % 2 == 0 { w * 0.42 } else { w * 0.18 };
                let ang = (i as f32) * std::f32::consts::PI / 5.0 - std::f32::consts::FRAC_PI_2;
                pts.push(pos2(c.x + ang.cos() * rad, c.y + ang.sin() * rad));
            }
            if icon == Icon::StarFilled {
                painter.add(Shape::convex_polygon(pts, color, Stroke::NONE));
            } else {
                painter.add(Shape::closed_line(pts, s));
            }
        }
        Icon::NewNote => {
            painter.add(Shape::closed_line(
                vec![p(0.22, 0.14), p(0.62, 0.14), p(0.80, 0.32), p(0.80, 0.86), p(0.22, 0.86)],
                s,
            ));
            cap_seg(painter, p(0.51, 0.42), p(0.51, 0.70), s);
            cap_seg(painter, p(0.37, 0.56), p(0.65, 0.56), s);
        }
        Icon::NewFolder => {
            painter.add(Shape::closed_line(
                vec![
                    p(0.12, 0.24),
                    p(0.42, 0.24),
                    p(0.52, 0.34),
                    p(0.88, 0.34),
                    p(0.88, 0.82),
                    p(0.12, 0.82),
                ],
                s,
            ));
            cap_seg(painter, p(0.50, 0.46), p(0.50, 0.70), s);
            cap_seg(painter, p(0.38, 0.58), p(0.62, 0.58), s);
        }
        Icon::Sort => {
            cap_seg(painter, p(0.24, 0.30), p(0.76, 0.30), s);
            cap_seg(painter, p(0.24, 0.52), p(0.60, 0.52), s);
            cap_seg(painter, p(0.24, 0.74), p(0.44, 0.74), s);
        }
        Icon::CollapseAll => {
            painter.add(Shape::line(vec![p(0.28, 0.26), p(0.50, 0.44), p(0.72, 0.26)], s));
            painter.add(Shape::line(vec![p(0.28, 0.74), p(0.50, 0.56), p(0.72, 0.74)], s));
        }
        Icon::ExpandAll => {
            painter.add(Shape::line(vec![p(0.28, 0.40), p(0.50, 0.22), p(0.72, 0.40)], s));
            painter.add(Shape::line(vec![p(0.28, 0.60), p(0.50, 0.78), p(0.72, 0.60)], s));
        }
        Icon::EditPen => {
            painter.add(Shape::closed_line(
                vec![p(0.20, 0.80), p(0.28, 0.58), p(0.68, 0.18), p(0.82, 0.32), p(0.42, 0.72)],
                s,
            ));
        }
        Icon::BookOpen => {
            painter.add(Shape::closed_line(
                vec![p(0.12, 0.24), p(0.50, 0.32), p(0.50, 0.80), p(0.12, 0.72)],
                s,
            ));
            painter.add(Shape::closed_line(
                vec![p(0.88, 0.24), p(0.50, 0.32), p(0.50, 0.80), p(0.88, 0.72)],
                s,
            ));
        }
        Icon::Sparkle => {
            painter.add(Shape::closed_line(
                vec![
                    p(0.50, 0.12),
                    p(0.60, 0.40),
                    p(0.88, 0.50),
                    p(0.60, 0.60),
                    p(0.50, 0.88),
                    p(0.40, 0.60),
                    p(0.12, 0.50),
                    p(0.40, 0.40),
                ],
                s,
            ));
        }
        Icon::Copy => {
            painter.rect_stroke(
                Rect::from_min_max(p(0.36, 0.34), p(0.86, 0.86)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Middle,
            );
            painter.add(Shape::line(
                vec![p(0.28, 0.64), p(0.16, 0.64), p(0.16, 0.16), p(0.64, 0.16), p(0.64, 0.28)],
                s,
            ));
        }
        Icon::Check => {
            painter.add(Shape::line(
                vec![p(0.18, 0.52), p(0.40, 0.76), p(0.84, 0.26)],
                s,
            ));
        }
        Icon::Link => {
            painter.rect_stroke(
                Rect::from_min_max(p(0.12, 0.36), p(0.54, 0.64)),
                CornerRadius::same(6),
                s,
                egui::StrokeKind::Middle,
            );
            painter.rect_stroke(
                Rect::from_min_max(p(0.46, 0.36), p(0.88, 0.64)),
                CornerRadius::same(6),
                s,
                egui::StrokeKind::Middle,
            );
        }
        Icon::GraphiteLogo => {}
    }
}

pub fn hex_to_color32(hex: &str) -> Color32 {
    let [r, g, b] = parse_hex_rgb(hex);
    Color32::from_rgb(r, g, b)
}

pub fn lighten(c: Color32, amount: f32) -> Color32 {
    let lerp = |v: u8| -> u8 { ((v as f32) + (255.0 - v as f32) * amount).clamp(0.0, 255.0) as u8 };
    Color32::from_rgb(lerp(c.r()), lerp(c.g()), lerp(c.b()))
}

pub fn tag_color(tag: &str, fallback: Color32) -> Color32 {
    let palette = [
        Color32::from_rgb(168, 130, 255),
        Color32::from_rgb(2, 122, 255),
        Color32::from_rgb(68, 207, 110),
        Color32::from_rgb(233, 151, 63),
        Color32::from_rgb(250, 153, 205),
        Color32::from_rgb(83, 223, 221),
    ];
    if tag.is_empty() {
        return fallback;
    }
    let hash = tag
        .bytes()
        .fold(0usize, |acc, b| acc.wrapping_mul(31).wrapping_add(b as usize));
    palette[hash % palette.len()]
}

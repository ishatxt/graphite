use egui::{Color32, CornerRadius, FontId, Margin, Stroke, Style, Visuals};
use vault_theme::{parse_hex_rgb, GraphiteTheme};

#[derive(Debug, Clone)]
pub struct ResolvedPalette {
    pub bg_primary: Color32,
    pub bg_secondary: Color32,
    pub ribbon: Color32,
    pub elevated: Color32,
    pub border: Color32,
    pub text: Color32,
    pub muted: Color32,
    pub faint: Color32,
    pub accent: Color32,
    pub accent_bright: Color32,
    pub selection: Color32,
    pub callout_info: Color32,
    pub callout_warning: Color32,
    pub callout_tip: Color32,
    pub danger: Color32,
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
        Self {
            bg_primary: hex_to_color32(&theme.colors.background_primary),
            bg_secondary: hex_to_color32(&theme.colors.background_secondary),
            ribbon: hex_to_color32(&theme.colors.ribbon_background),
            elevated: hex_to_color32(&theme.colors.surface_elevated),
            border: hex_to_color32(&theme.colors.border),
            text: hex_to_color32(&theme.colors.text_primary),
            muted: hex_to_color32(&theme.colors.text_muted),
            faint: hex_to_color32(&theme.colors.text_faint),
            accent,
            accent_bright,
            selection: hex_to_color32(&theme.colors.selection),
            callout_info: hex_to_color32(&theme.colors.callout_info),
            callout_warning: hex_to_color32(&theme.colors.callout_warning),
            callout_tip: hex_to_color32(&theme.colors.callout_tip),
            danger: hex_to_color32(&theme.colors.danger),
            is_dark: theme.is_dark,
            font_size,
            radius: theme.metrics.border_radius,
        }
    }

    pub fn apply_to_ctx(&self, ctx: &egui::Context) {
        let mut visuals = if self.is_dark {
            Visuals::dark()
        } else {
            Visuals::light()
        };

        visuals.panel_fill = self.bg_primary;
        visuals.window_fill = self.bg_secondary;
        visuals.extreme_bg_color = self.ribbon;
        visuals.faint_bg_color = self.elevated;
        visuals.selection.bg_fill = self.selection;
        visuals.selection.stroke = Stroke::new(1.0_f32, self.accent_bright);
        visuals.hyperlink_color = self.accent_bright;
        visuals.override_text_color = Some(self.text);

        let r = CornerRadius::same(self.radius as u8);
        visuals.widgets.noninteractive.bg_fill = self.bg_secondary;
        visuals.widgets.noninteractive.weak_bg_fill = self.bg_secondary;
        visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, self.border);
        visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0, self.text);
        visuals.widgets.noninteractive.corner_radius = r;

        visuals.widgets.inactive.bg_fill = self.elevated;
        visuals.widgets.inactive.weak_bg_fill = Color32::TRANSPARENT;
        visuals.widgets.inactive.bg_stroke = Stroke::new(1.0, Color32::TRANSPARENT);
        visuals.widgets.inactive.fg_stroke = Stroke::new(1.0, self.muted);
        visuals.widgets.inactive.corner_radius = r;

        visuals.widgets.hovered.bg_fill = self.elevated;
        visuals.widgets.hovered.weak_bg_fill = self.elevated;
        visuals.widgets.hovered.bg_stroke = Stroke::new(1.0, self.border);
        visuals.widgets.hovered.fg_stroke = Stroke::new(1.0, self.text);
        visuals.widgets.hovered.corner_radius = r;

        visuals.widgets.active.bg_fill = self.accent;
        visuals.widgets.active.weak_bg_fill = self.accent;
        visuals.widgets.active.bg_stroke = Stroke::new(1.0, self.accent_bright);
        visuals.widgets.active.fg_stroke = Stroke::new(1.0, Color32::WHITE);
        visuals.widgets.active.corner_radius = r;

        visuals.window_stroke = Stroke::new(1.0, self.border);
        visuals.window_corner_radius = CornerRadius::same(8);

        let mut style = Style {
            visuals,
            ..Default::default()
        };
        style.spacing.item_spacing = egui::vec2(6.0, 5.0);
        style.spacing.button_padding = egui::vec2(8.0, 4.0);
        style.spacing.window_margin = Margin::same(14);
        style.text_styles.insert(
            egui::TextStyle::Body,
            FontId::proportional(self.font_size.clamp(12.0, 22.0)),
        );
        style.text_styles.insert(
            egui::TextStyle::Button,
            FontId::proportional(13.0),
        );
        style.text_styles.insert(
            egui::TextStyle::Monospace,
            FontId::monospace((self.font_size - 1.5).clamp(11.0, 20.0)),
        );
        style.text_styles.insert(
            egui::TextStyle::Small,
            FontId::proportional(11.5),
        );
        style.text_styles.insert(
            egui::TextStyle::Heading,
            FontId::proportional(20.0),
        );

        ctx.set_style(style);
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
        Color32::from_rgb(96, 165, 250),
        Color32::from_rgb(52, 211, 153),
        Color32::from_rgb(251, 191, 36),
        Color32::from_rgb(244, 114, 182),
        Color32::from_rgb(56, 189, 248),
    ];
    if tag.is_empty() {
        return fallback;
    }
    let hash = tag.bytes().fold(0usize, |acc, b| acc.wrapping_mul(31).wrapping_add(b as usize));
    palette[hash % palette.len()]
}

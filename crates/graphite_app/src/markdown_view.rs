use crate::theme_ui::{bold_font, heading_size, icon_button, Icon, ResolvedPalette};
use egui::text::{LayoutJob, TextFormat};
use egui::{Color32, CornerRadius, FontId, Frame, Margin, RichText, Stroke, Ui};
use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};
use vault_core::{parse_frontmatter, CalloutKind, TaskKeyword};

#[derive(Debug, Clone)]
pub enum ReadingAction {
    OpenLink(String),
    FilterTag(String),
    CycleTaskLine(usize),
    ToggleCheckboxLine(usize),
}

/// Extract the `[[wikilink]]` target surrounding `char_idx` (used for Ctrl+Click in editor).
pub fn wikilink_at_char_index(text: &str, char_idx: usize) -> Option<String> {
    let byte_idx = text
        .char_indices()
        .nth(char_idx)
        .map(|(i, _)| i)
        .unwrap_or(text.len());
    let line_start = text[..byte_idx].rfind('\n').map(|i| i + 1).unwrap_or(0);
    let line_end = text[byte_idx..]
        .find('\n')
        .map(|i| byte_idx + i)
        .unwrap_or(text.len());
    let line = &text[line_start..line_end];
    let local_idx = byte_idx.saturating_sub(line_start);

    let mut search = 0;
    while let Some(rel_open) = line[search..].find("[[") {
        let open = search + rel_open;
        let inner_start = open + 2;
        let Some(rel_close) = line[inner_start..].find("]]") else {
            break;
        };
        let close = inner_start + rel_close;
        if local_idx >= open && local_idx <= close + 2 {
            let inner = line[inner_start..close].trim();
            let target_part = inner.split_once('|').map(|(t, _)| t.trim()).unwrap_or(inner);
            let target = target_part
                .split_once('#')
                .map(|(t, _)| t.trim())
                .unwrap_or(target_part);
            if !target.is_empty() {
                return Some(target.to_string());
            }
        }
        search = close + 2;
    }
    None
}

/// Cursor-aware Live Preview `LayoutJob` builder for the editable Markdown buffer.
/// Syntax markers (`#`, `**`, `*`, `~~`, `` ` ``, `[[`, `]]`) dim to `base_40` (`#555555`)
/// unless the cursor is on that line (`active_line == Some(idx)`).
pub fn build_markdown_layout_job(
    text: &str,
    palette: &ResolvedPalette,
    wrap_width: f32,
    active_line: Option<usize>,
) -> LayoutJob {
    let mut job = LayoutJob::default();
    job.wrap.max_width = wrap_width;

    let base_sz = palette.font_size.clamp(12.0, 22.0);
    let line_h = Some(base_sz * 1.5);
    let body_font = FontId::proportional(base_sz);
    let mono_font = FontId::monospace((base_sz - 2.0).clamp(11.0, 20.0));
    let normal = TextFormat {
        font_id: body_font.clone(),
        color: palette.text,
        line_height: line_h,
        ..Default::default()
    };
    let marker_dim_color = palette.base_40;
    let marker_active_color = palette.muted;

    let mut in_fence = false;
    let mut in_frontmatter = false;

    let lines: Vec<&str> = text.split('\n').collect();
    let total_lines = lines.len();
    for (idx, line) in lines.into_iter().enumerate() {
        let is_active = active_line == Some(idx);
        let marker_color = if is_active {
            marker_active_color
        } else {
            marker_dim_color
        };

        if idx == 0 && line.trim_end() == "---" {
            in_frontmatter = true;
            job.append(
                line,
                0.0,
                TextFormat {
                    font_id: mono_font.clone(),
                    color: palette.faint,
                    line_height: line_h,
                    ..Default::default()
                },
            );
        } else if in_frontmatter {
            if line.trim_end() == "---" {
                in_frontmatter = false;
                job.append(
                    line,
                    0.0,
                    TextFormat {
                        font_id: mono_font.clone(),
                        color: palette.faint,
                        line_height: line_h,
                        ..Default::default()
                    },
                );
            } else if let Some((k, v)) = line.split_once(':') {
                job.append(
                    k,
                    0.0,
                    TextFormat {
                        font_id: mono_font.clone(),
                        color: palette.accent_bright,
                        line_height: line_h,
                        ..Default::default()
                    },
                );
                job.append(
                    ":",
                    0.0,
                    TextFormat {
                        font_id: mono_font.clone(),
                        color: palette.faint,
                        line_height: line_h,
                        ..Default::default()
                    },
                );
                job.append(
                    v,
                    0.0,
                    TextFormat {
                        font_id: mono_font.clone(),
                        color: palette.muted,
                        line_height: line_h,
                        ..Default::default()
                    },
                );
            } else {
                job.append(
                    line,
                    0.0,
                    TextFormat {
                        font_id: mono_font.clone(),
                        color: palette.muted,
                        line_height: line_h,
                        ..Default::default()
                    },
                );
            }
        } else if line.trim_start().starts_with("```") {
            in_fence = !in_fence;
            job.append(
                line,
                0.0,
                TextFormat {
                    font_id: mono_font.clone(),
                    color: if is_active {
                        palette.callout_tip
                    } else {
                        palette.faint
                    },
                    background: palette.tab_bar,
                    line_height: Some((base_sz - 2.0).clamp(11.0, 20.0) * 1.48),
                    ..Default::default()
                },
            );
        } else if in_fence {
            job.append(
                line,
                0.0,
                TextFormat {
                    font_id: mono_font.clone(),
                    color: palette.text_secondary,
                    background: palette.tab_bar,
                    line_height: Some((base_sz - 2.0).clamp(11.0, 20.0) * 1.48),
                    ..Default::default()
                },
            );
        } else if let Some(hashes) = count_heading_hashes(line.trim_start()) {
            let lead_ws_len = line.len() - line.trim_start().len();
            let h_sz = heading_size(base_sz, hashes);
            let h_line_h = Some(h_sz * 1.28);
            let h_font = bold_font(h_sz);
            let h_color = if hashes == 6 {
                palette.muted
            } else {
                palette.text
            };
            let prefix_end = lead_ws_len + hashes + 1; // includes trailing space
            job.append(
                &line[..prefix_end],
                0.0,
                TextFormat {
                    font_id: if is_active {
                        mono_font.clone()
                    } else {
                        FontId::proportional((base_sz * 0.85).max(11.0))
                    },
                    color: marker_color,
                    line_height: h_line_h,
                    ..Default::default()
                },
            );
            job.append(
                &line[prefix_end..],
                0.0,
                TextFormat {
                    font_id: h_font,
                    color: h_color,
                    line_height: h_line_h,
                    ..Default::default()
                },
            );
        } else if let Some(after_callout) = line.trim_start().strip_prefix("> [!") {
            let color = if let Some(end_b) = after_callout.find(']') {
                match CalloutKind::from_marker(&after_callout[..end_b]) {
                    CalloutKind::Tip => palette.green,
                    CalloutKind::Warning => palette.orange,
                    CalloutKind::Danger => palette.red,
                    CalloutKind::Info | CalloutKind::Note => palette.blue,
                    _ => palette.cyan,
                }
            } else {
                palette.blue
            };
            job.append(
                line,
                0.0,
                TextFormat {
                    font_id: bold_font(base_sz),
                    color,
                    line_height: line_h,
                    ..Default::default()
                },
            );
        } else if line.trim_start().starts_with('>') {
            let lead = line.len() - line.trim_start().len();
            job.append(
                &line[..lead + 1],
                0.0,
                TextFormat {
                    font_id: body_font.clone(),
                    color: palette.accent_bright,
                    line_height: line_h,
                    ..Default::default()
                },
            );
            append_inline_highlighted(
                &mut job,
                &line[lead + 1..],
                &body_font,
                &mono_font,
                base_sz,
                line_h,
                palette,
                marker_color,
                palette.text_secondary,
            );
        } else {
            append_inline_highlighted(
                &mut job,
                line,
                &body_font,
                &mono_font,
                base_sz,
                line_h,
                palette,
                marker_color,
                palette.text,
            );
        }

        if idx + 1 < total_lines {
            job.append("\n", 0.0, normal.clone());
        }
    }

    job
}

#[allow(clippy::too_many_arguments)]
fn append_inline_highlighted(
    job: &mut LayoutJob,
    line: &str,
    font: &FontId,
    mono_font: &FontId,
    base_sz: f32,
    line_h: Option<f32>,
    palette: &ResolvedPalette,
    marker_color: Color32,
    base_text_color: Color32,
) {
    let normal = TextFormat {
        font_id: font.clone(),
        color: base_text_color,
        line_height: line_h,
        ..Default::default()
    };
    let marker_fmt = TextFormat {
        font_id: font.clone(),
        color: marker_color,
        line_height: line_h,
        ..Default::default()
    };
    let link_fmt = TextFormat {
        font_id: font.clone(),
        color: palette.accent_bright,
        underline: Stroke::new(1.0_f32, palette.accent_bright.linear_multiply(0.85_f32)),
        line_height: line_h,
        ..Default::default()
    };
    let bold_fmt = TextFormat {
        font_id: bold_font(base_sz),
        color: palette.text,
        line_height: line_h,
        ..Default::default()
    };
    let italic_fmt = TextFormat {
        font_id: font.clone(),
        color: base_text_color,
        italics: true,
        line_height: line_h,
        ..Default::default()
    };
    let strike_fmt = TextFormat {
        font_id: font.clone(),
        color: palette.muted,
        strikethrough: Stroke::new(1.0_f32, palette.muted),
        line_height: line_h,
        ..Default::default()
    };
    let code_fmt = TextFormat {
        font_id: mono_font.clone(),
        color: palette.text_secondary,
        background: palette.tab_bar,
        line_height: line_h,
        ..Default::default()
    };
    let tag_fmt = TextFormat {
        font_id: FontId::proportional((base_sz - 1.5).max(11.5)),
        color: palette.accent_bright,
        background: palette.tag_pill_bg(),
        line_height: line_h,
        ..Default::default()
    };

    let bytes = line.as_bytes();
    let mut i = 0;
    let mut plain_start = 0;

    while i < bytes.len() {
        // [[wikilink]] or ![[embed]]
        let is_embed =
            bytes[i] == b'!' && i + 4 < bytes.len() && bytes[i + 1] == b'[' && bytes[i + 2] == b'[';
        let is_link = bytes[i] == b'[' && i + 3 < bytes.len() && bytes[i + 1] == b'[';
        if is_embed || is_link {
            let open_len = if is_embed { 3 } else { 2 };
            let start = i + open_len;
            if let Some(rel_end) = line[start..].find("]]") {
                if i > plain_start {
                    job.append(&line[plain_start..i], 0.0, normal.clone());
                }
                job.append(&line[i..start], 0.0, marker_fmt.clone());
                job.append(&line[start..start + rel_end], 0.0, link_fmt.clone());
                job.append(&line[start + rel_end..start + rel_end + 2], 0.0, marker_fmt.clone());
                i = start + rel_end + 2;
                plain_start = i;
                continue;
            }
        }

        // Bold **...**
        if i + 2 < bytes.len() && bytes[i] == b'*' && bytes[i + 1] == b'*' {
            if let Some(rel_end) = line[i + 2..].find("**") {
                if rel_end > 0 {
                    if i > plain_start {
                        job.append(&line[plain_start..i], 0.0, normal.clone());
                    }
                    job.append("**", 0.0, marker_fmt.clone());
                    job.append(&line[i + 2..i + 2 + rel_end], 0.0, bold_fmt.clone());
                    job.append("**", 0.0, marker_fmt.clone());
                    i = i + 2 + rel_end + 2;
                    plain_start = i;
                    continue;
                }
            }
        }

        // Strikethrough ~~...~~
        if i + 2 < bytes.len() && bytes[i] == b'~' && bytes[i + 1] == b'~' {
            if let Some(rel_end) = line[i + 2..].find("~~") {
                if rel_end > 0 {
                    if i > plain_start {
                        job.append(&line[plain_start..i], 0.0, normal.clone());
                    }
                    job.append("~~", 0.0, marker_fmt.clone());
                    job.append(&line[i + 2..i + 2 + rel_end], 0.0, strike_fmt.clone());
                    job.append("~~", 0.0, marker_fmt.clone());
                    i = i + 2 + rel_end + 2;
                    plain_start = i;
                    continue;
                }
            }
        }

        // Italic *...* (single asterisk not followed by space or another asterisk)
        if bytes[i] == b'*'
            && i + 1 < bytes.len()
            && bytes[i + 1] != b'*'
            && bytes[i + 1] != b' '
        {
            if let Some(rel_end) = line[i + 1..].find('*') {
                if rel_end > 0 && !line[i + 1..i + 1 + rel_end].ends_with(' ') {
                    if i > plain_start {
                        job.append(&line[plain_start..i], 0.0, normal.clone());
                    }
                    job.append("*", 0.0, marker_fmt.clone());
                    job.append(&line[i + 1..i + 1 + rel_end], 0.0, italic_fmt.clone());
                    job.append("*", 0.0, marker_fmt.clone());
                    i = i + 1 + rel_end + 1;
                    plain_start = i;
                    continue;
                }
            }
        }

        // Inline code `...`
        if bytes[i] == b'`' {
            if let Some(rel_end) = line[i + 1..].find('`') {
                if i > plain_start {
                    job.append(&line[plain_start..i], 0.0, normal.clone());
                }
                job.append("`", 0.0, marker_fmt.clone());
                job.append(&line[i + 1..i + 1 + rel_end], 0.0, code_fmt.clone());
                job.append("`", 0.0, marker_fmt.clone());
                i += rel_end + 2;
                plain_start = i;
                continue;
            }
        }

        // Task keywords
        let matched_kw = ["TODO ", "DOING ", "DONE ", "LATER ", "NOW "]
            .into_iter()
            .find(|kw| line[i..].starts_with(kw));
        if let Some(kw) = matched_kw {
            let before_ok = i == 0 || matches!(bytes[i - 1], b' ' | b'\t');
            if before_ok {
                if i > plain_start {
                    job.append(&line[plain_start..i], 0.0, normal.clone());
                }
                let kw_trim = kw.trim_end();
                let color = if kw_trim == "DONE" {
                    palette.callout_tip
                } else if kw_trim == "DOING" || kw_trim == "NOW" {
                    palette.accent_bright
                } else {
                    palette.callout_warning
                };
                job.append(
                    kw_trim,
                    0.0,
                    TextFormat {
                        font_id: mono_font.clone(),
                        color,
                        background: palette.elevated,
                        line_height: line_h,
                        ..Default::default()
                    },
                );
                i += kw_trim.len();
                plain_start = i;
                continue;
            }
        }

        // Inline #tag/subtag
        if bytes[i] == b'#' {
            let before_ok = i == 0 || bytes[i - 1].is_ascii_whitespace();
            if before_ok {
                let rest = &line[i + 1..];
                let len = rest
                    .chars()
                    .take_while(|c| c.is_alphanumeric() || *c == '/' || *c == '-' || *c == '_')
                    .map(|c| c.len_utf8())
                    .sum::<usize>();
                if len > 0 && rest.chars().next().is_some_and(|c| c.is_alphabetic()) {
                    if i > plain_start {
                        job.append(&line[plain_start..i], 0.0, normal.clone());
                    }
                    job.append(&line[i..i + 1 + len], 0.0, tag_fmt.clone());
                    i += 1 + len;
                    plain_start = i;
                    continue;
                }
            }
        }

        let ch = line[i..].chars().next().unwrap();
        i += ch.len_utf8();
    }

    if plain_start < line.len() {
        job.append(&line[plain_start..], 0.0, normal);
    }
}

/// Render interactive Graphite Reading View for a Markdown note.
pub fn render_reading_view(
    ui: &mut Ui,
    content: &str,
    palette: &ResolvedPalette,
    preview_lookup: &dyn Fn(&str) -> Option<(String, String)>,
) -> Option<ReadingAction> {
    let mut action: Option<ReadingAction> = None;
    let (_, body, body_offset) = parse_frontmatter(content);
    let body_start_line = content[..body_offset].bytes().filter(|&b| b == b'\n').count();

    let lines: Vec<&str> = body.lines().collect();
    let mut i = 0;

    while i < lines.len() {
        let abs_line = body_start_line + i;
        let line = lines[i];
        let trimmed = line.trim_start();
        let lead_spaces = line.len() - trimmed.len();
        let nest_level = lead_spaces / 2;

        // Fenced code block with Copy button
        if trimmed.starts_with("```") {
            let lang = trimmed.trim_start_matches('`').trim();
            let block_line = abs_line;
            let mut code_lines = Vec::new();
            i += 1;
            while i < lines.len() && !lines[i].trim_start().starts_with("```") {
                code_lines.push(lines[i]);
                i += 1;
            }
            if i < lines.len() {
                i += 1;
            }
            let code_str = code_lines.join("\n");
            let copy_id = ui.id().with(("code_copied", block_line));
            let now = ui.input(|inp| inp.time);
            let just_copied = ui
                .data(|d| d.get_temp::<f64>(copy_id))
                .is_some_and(|t| now - t < 1.6);

            Frame::new()
                .fill(palette.tab_bar)
                .stroke(Stroke::new(1.0_f32, palette.border))
                .corner_radius(CornerRadius::same(6))
                .inner_margin(Margin::symmetric(16, 12))
                .show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.horizontal(|ui| {
                        let header_label = if lang.is_empty() { "code" } else { lang };
                        ui.label(
                            RichText::new(header_label)
                                .monospace()
                                .size(11.5)
                                .color(palette.faint),
                        );
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            let icon = if just_copied { Icon::Check } else { Icon::Copy };
                            let tip = if just_copied { "Copied!" } else { "Copy code" };
                            if icon_button(ui, icon, 22.0, 12.5, just_copied, tip, palette)
                                .clicked()
                            {
                                ui.ctx().copy_text(code_str.clone());
                                ui.data_mut(|d| d.insert_temp(copy_id, now));
                            }
                            if just_copied {
                                ui.label(
                                    RichText::new("Copied")
                                        .size(11.5)
                                        .color(palette.green),
                                );
                            }
                        });
                    });
                    ui.add_space(4.0);
                    ui.label(
                        RichText::new(&code_str)
                            .monospace()
                            .size((palette.font_size - 2.0).max(12.0))
                            .color(palette.text),
                    );
                });
            ui.add_space(8.0);
            continue;
        }

        // Callout block `> [!kind] title`
        if let Some(after) = trimmed.strip_prefix("> [!") {
            if let Some(end_b) = after.find(']') {
                let kind = CalloutKind::from_marker(&after[..end_b]);
                let title_text = after[end_b + 1..].trim();
                let title = if title_text.is_empty() {
                    kind.label()
                } else {
                    title_text
                };
                let mut callout_body = Vec::new();
                i += 1;
                while i < lines.len() {
                    let nt = lines[i].trim_start();
                    if let Some(bl) = nt.strip_prefix("> ").or_else(|| nt.strip_prefix('>')) {
                        callout_body.push(bl);
                        i += 1;
                    } else {
                        break;
                    }
                }
                let bar_color = match kind {
                    CalloutKind::Info | CalloutKind::Note => palette.blue,
                    CalloutKind::Warning => palette.orange,
                    CalloutKind::Tip => palette.green,
                    CalloutKind::Danger => palette.red,
                    _ => palette.cyan,
                };
                let inner_resp = Frame::new()
                    .fill(Color32::from_rgba_unmultiplied(
                        bar_color.r(),
                        bar_color.g(),
                        bar_color.b(),
                        22,
                    ))
                    .stroke(Stroke::new(
                        1.0_f32,
                        Color32::from_rgba_unmultiplied(
                            bar_color.r(),
                            bar_color.g(),
                            bar_color.b(),
                            48,
                        ),
                    ))
                    .corner_radius(CornerRadius::same(6))
                    .inner_margin(Margin {
                        left: 16,
                        right: 12,
                        top: 10,
                        bottom: 10,
                    })
                    .show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        ui.label(
                            RichText::new(title)
                                .font(bold_font((palette.font_size - 0.5).max(13.0)))
                                .color(bar_color),
                        );
                        if !callout_body.is_empty() {
                            ui.add_space(4.0);
                            if let Some(act) = render_inline_line(
                                ui,
                                &callout_body.join(" "),
                                palette,
                                palette.font_size - 0.5,
                                false,
                                preview_lookup,
                            ) {
                                action = Some(act);
                            }
                        }
                    });
                let cr = inner_resp.response.rect;
                ui.painter().rect_filled(
                    egui::Rect::from_min_size(cr.min, egui::vec2(3.0, cr.height())),
                    CornerRadius {
                        nw: 6,
                        ne: 0,
                        sw: 6,
                        se: 0,
                    },
                    bar_color,
                );
                ui.add_space(8.0);
                continue;
            }
        }

        // Standalone `![[Embed]]` transclusion card
        if let Some(after_embed) = trimmed.strip_prefix("![[") {
            if let Some(end_idx) = after_embed.find("]]") {
                if end_idx + 2 == after_embed.trim_end().len() {
                    let inner = after_embed[..end_idx].trim();
                    let (target_part, alias) = match inner.split_once('|') {
                        Some((t, a)) => (t.trim(), Some(a.trim())),
                        None => (inner, None),
                    };
                    let (target, heading) = match target_part.split_once('#') {
                        Some((t, h)) => (t.trim(), Some(h.trim())),
                        None => (target_part, None),
                    };
                    let display = alias.unwrap_or(target);
                    let resolved = preview_lookup(target);
                    let card_resp = Frame::new()
                        .fill(palette.bg_secondary)
                        .stroke(Stroke::new(1.0_f32, palette.border))
                        .corner_radius(CornerRadius::same(6))
                        .inner_margin(Margin {
                            left: 16,
                            right: 12,
                            top: 10,
                            bottom: 10,
                        })
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            let header = if let Some(h) = heading {
                                format!("{display} / {h}")
                            } else {
                                display.to_string()
                            };
                            if ui
                                .link(
                                    RichText::new(header)
                                        .font(bold_font(palette.font_size - 0.5))
                                        .color(palette.accent_bright),
                                )
                                .on_hover_text(format!("Open [[{target}]]"))
                                .clicked()
                            {
                                action = Some(ReadingAction::OpenLink(target.to_string()));
                            }
                            if let Some((_, snippet)) = resolved {
                                ui.add_space(4.0);
                                ui.label(
                                    RichText::new(snippet)
                                        .size((palette.font_size - 1.5).max(12.0))
                                        .color(palette.muted),
                                );
                            } else {
                                ui.label(
                                    RichText::new("Embedded note or asset preview")
                                        .small()
                                        .color(palette.faint),
                                );
                            }
                        });
                    let cr = card_resp.response.rect;
                    ui.painter().rect_filled(
                        egui::Rect::from_min_size(cr.min, egui::vec2(2.5, cr.height())),
                        CornerRadius {
                            nw: 6,
                            ne: 0,
                            sw: 6,
                            se: 0,
                        },
                        palette.accent_bright,
                    );
                    ui.add_space(8.0);
                    i += 1;
                    continue;
                }
            }
        }

        // GFM table block
        if trimmed.starts_with('|')
            && i + 1 < lines.len()
            && lines[i + 1].trim_start().starts_with('|')
            && lines[i + 1].contains("---")
        {
            let mut table_lines = vec![lines[i]];
            let mut j = i + 1;
            while j < lines.len() && lines[j].trim_start().starts_with('|') {
                table_lines.push(lines[j]);
                j += 1;
            }
            render_gfm_table(ui, &table_lines.join("\n"), i, palette);
            ui.add_space(8.0);
            i = j;
            continue;
        }

        // Headings H1–H6 (exact golden-ratio scale)
        if let Some(hashes) = count_heading_hashes(trimmed) {
            let text = trimmed[hashes..].trim();
            let size = heading_size(palette.font_size, hashes);
            ui.add_space(if hashes == 1 { 12.0 } else { 14.0 });
            let color = if hashes == 6 {
                palette.muted
            } else {
                palette.text
            };
            ui.label(RichText::new(text).font(bold_font(size)).color(color));
            if hashes <= 2 {
                ui.add_space(4.0);
                let div = ui.available_rect_before_wrap();
                ui.painter().line_segment(
                    [egui::pos2(div.left(), div.top()), egui::pos2(div.right(), div.top())],
                    Stroke::new(1.0_f32, palette.border),
                );
                ui.add_space(6.0);
            }
            i += 1;
            continue;
        }

        // Horizontal rule
        if trimmed == "---" || trimmed == "***" {
            ui.add_space(8.0);
            let div = ui.available_rect_before_wrap();
            ui.painter().line_segment(
                [egui::pos2(div.left(), div.top()), egui::pos2(div.right(), div.top())],
                Stroke::new(1.0_f32, palette.border),
            );
            ui.add_space(8.0);
            i += 1;
            continue;
        }

        // Empty line
        if trimmed.is_empty() {
            ui.add_space(8.0);
            i += 1;
            continue;
        }

        // Blockquote
        if let Some(bq) = trimmed.strip_prefix("> ").or_else(|| trimmed.strip_prefix('>')) {
            let resp = ui.horizontal(|ui| {
                ui.add_space(12.0);
                if let Some(act) = render_inline_line(
                    ui,
                    bq,
                    palette,
                    palette.font_size,
                    false,
                    preview_lookup,
                ) {
                    action = Some(act);
                }
            });
            let r = resp.response.rect;
            ui.painter().line_segment(
                [egui::pos2(r.left() + 2.0, r.top()), egui::pos2(r.left() + 2.0, r.bottom())],
                Stroke::new(2.0_f32, palette.accent_bright),
            );
            i += 1;
            continue;
        }

        // Numbered list item (`1. ...`) with vertical indent guides
        if let Some((num_label, rest)) = parse_numbered_list(trimmed) {
            let row_left = ui.available_rect_before_wrap().left();
            let resp = ui.horizontal_wrapped(|ui| {
                ui.add_space((nest_level as f32) * 16.0);
                ui.label(
                    RichText::new(format!("{num_label}."))
                        .size(palette.font_size)
                        .color(palette.muted),
                );
                if let Some(act) = render_inline_line(
                    ui,
                    rest,
                    palette,
                    palette.font_size,
                    false,
                    preview_lookup,
                ) {
                    action = Some(act);
                }
            });
            paint_list_guides(ui, row_left, nest_level, resp.response.rect, palette);
            i += 1;
            continue;
        }

        // Bullet / tasklist / outliner item with vertical indent guides
        if let Some(item_rest) = trimmed
            .strip_prefix("- ")
            .or_else(|| trimmed.strip_prefix("* "))
        {
            let row_left = ui.available_rect_before_wrap().left();
            let resp = ui.horizontal_wrapped(|ui| {
                ui.add_space((nest_level as f32) * 16.0);
                if let Some(after_cb) = item_rest
                    .strip_prefix("[ ] ")
                    .or_else(|| item_rest.strip_prefix("[x] "))
                    .or_else(|| item_rest.strip_prefix("[X] "))
                {
                    let mut checked = item_rest.starts_with("[x]") || item_rest.starts_with("[X]");
                    if ui.checkbox(&mut checked, "").clicked() {
                        action = Some(ReadingAction::ToggleCheckboxLine(abs_line));
                    }
                    if let Some(act) = render_inline_line(
                        ui,
                        after_cb,
                        palette,
                        palette.font_size,
                        checked,
                        preview_lookup,
                    ) {
                        action = Some(act);
                    }
                    return;
                }

                if let Some((kw, rest_after_kw)) = match_task_keyword(item_rest) {
                    let badge_color = match kw {
                        TaskKeyword::Done => palette.callout_tip,
                        TaskKeyword::Doing | TaskKeyword::Now => palette.accent_bright,
                        TaskKeyword::Todo | TaskKeyword::Later => palette.callout_warning,
                    };
                    if ui
                        .add(
                            egui::Button::new(
                                RichText::new(kw.as_str())
                                    .monospace()
                                    .size(11.0)
                                    .color(badge_color),
                            )
                            .fill(palette.elevated)
                            .stroke(Stroke::new(1.0_f32, badge_color.linear_multiply(0.45_f32)))
                            .corner_radius(CornerRadius::same(4)),
                        )
                        .on_hover_text("Click to cycle task state")
                        .clicked()
                    {
                        action = Some(ReadingAction::CycleTaskLine(abs_line));
                    }
                    if let Some(act) = render_inline_line(
                        ui,
                        rest_after_kw,
                        palette,
                        palette.font_size,
                        kw == TaskKeyword::Done,
                        preview_lookup,
                    ) {
                        action = Some(act);
                    }
                    return;
                }

                ui.label(RichText::new("•").color(palette.faint));
                if let Some(act) = render_inline_line(
                    ui,
                    item_rest,
                    palette,
                    palette.font_size,
                    false,
                    preview_lookup,
                ) {
                    action = Some(act);
                }
            });
            paint_list_guides(ui, row_left, nest_level, resp.response.rect, palette);
            i += 1;
            continue;
        }

        // Plain paragraph line
        if let Some(act) = render_inline_line(
            ui,
            trimmed,
            palette,
            palette.font_size,
            false,
            preview_lookup,
        ) {
            action = Some(act);
        }
        i += 1;
    }

    action
}

fn paint_list_guides(
    ui: &Ui,
    row_left: f32,
    nest_level: usize,
    rect: egui::Rect,
    palette: &ResolvedPalette,
) {
    for lvl in 0..nest_level {
        let gx = row_left + (lvl as f32) * 16.0 + 4.0;
        ui.painter().line_segment(
            [egui::pos2(gx, rect.top()), egui::pos2(gx, rect.bottom())],
            Stroke::new(1.0_f32, palette.border),
        );
    }
}

fn parse_numbered_list(trimmed: &str) -> Option<(&str, &str)> {
    let dot_pos = trimmed.find(". ")?;
    let prefix = &trimmed[..dot_pos];
    if !prefix.is_empty() && prefix.bytes().all(|b| b.is_ascii_digit()) {
        Some((prefix, &trimmed[dot_pos + 2..]))
    } else {
        None
    }
}

fn match_task_keyword(s: &str) -> Option<(TaskKeyword, &str)> {
    for (prefix, kw) in [
        ("TODO ", TaskKeyword::Todo),
        ("DOING ", TaskKeyword::Doing),
        ("DONE ", TaskKeyword::Done),
        ("LATER ", TaskKeyword::Later),
        ("NOW ", TaskKeyword::Now),
    ] {
        if let Some(rest) = s.strip_prefix(prefix) {
            return Some((kw, rest));
        }
    }
    None
}

fn count_heading_hashes(trimmed: &str) -> Option<usize> {
    let count = trimmed.bytes().take_while(|&b| b == b'#').count();
    if (1..=6).contains(&count) && trimmed.as_bytes().get(count) == Some(&b' ') {
        Some(count)
    } else {
        None
    }
}

fn render_inline_line(
    ui: &mut Ui,
    line: &str,
    palette: &ResolvedPalette,
    font_size: f32,
    strikethrough: bool,
    preview_lookup: &dyn Fn(&str) -> Option<(String, String)>,
) -> Option<ReadingAction> {
    let mut action = None;
    ui.horizontal_wrapped(|ui| {
        ui.spacing_mut().item_spacing.x = 0.0;
        let bytes = line.as_bytes();
        let mut i = 0;
        let mut plain_start = 0;

        let flush_plain = |ui: &mut Ui, slice: &str| {
            if slice.is_empty() {
                return;
            }
            let mut rt = RichText::new(slice).size(font_size).color(if strikethrough {
                palette.faint
            } else {
                palette.text
            });
            if strikethrough {
                rt = rt.strikethrough();
            }
            ui.label(rt);
        };

        while i < bytes.len() {
            // [[wikilink]] or ![[embed]]
            let is_embed = bytes[i] == b'!'
                && i + 4 < bytes.len()
                && bytes[i + 1] == b'['
                && bytes[i + 2] == b'[';
            let is_link = bytes[i] == b'[' && i + 3 < bytes.len() && bytes[i + 1] == b'[';
            if is_embed || is_link {
                let start = i + if is_embed { 3 } else { 2 };
                if let Some(rel_end) = line[start..].find("]]") {
                    flush_plain(ui, &line[plain_start..i]);
                    let inner = &line[start..start + rel_end];
                    let (target_part, alias) = match inner.split_once('|') {
                        Some((t, a)) => (t.trim(), Some(a.trim())),
                        None => (inner.trim(), None),
                    };
                    let target = target_part
                        .split_once('#')
                        .map(|(t, _)| t.trim())
                        .unwrap_or(target_part);
                    let display = alias.unwrap_or(target);
                    let resp = ui.link(
                        RichText::new(display)
                            .size(font_size)
                            .color(palette.accent_bright),
                    );
                    let resp = resp.on_hover_ui(|ui| {
                        ui.set_max_width(300.0);
                        if let Some((title, snippet)) = preview_lookup(target) {
                            ui.label(
                                RichText::new(title)
                                    .font(bold_font(13.5))
                                    .color(palette.accent_bright),
                            );
                            ui.add_space(2.0);
                            ui.label(RichText::new(snippet).size(12.5).color(palette.muted));
                        } else {
                            ui.label(
                                RichText::new(format!("Create [[{target}]]"))
                                    .size(12.5)
                                    .color(palette.muted),
                            );
                        }
                    });
                    if resp.clicked() {
                        action = Some(ReadingAction::OpenLink(target.to_string()));
                    }
                    i = start + rel_end + 2;
                    plain_start = i;
                    continue;
                }
            }

            // Bold **...**
            if i + 2 < bytes.len() && bytes[i] == b'*' && bytes[i + 1] == b'*' {
                if let Some(rel_end) = line[i + 2..].find("**") {
                    flush_plain(ui, &line[plain_start..i]);
                    ui.label(
                        RichText::new(&line[i + 2..i + 2 + rel_end])
                            .font(bold_font(font_size))
                            .color(palette.text),
                    );
                    i = i + 2 + rel_end + 2;
                    plain_start = i;
                    continue;
                }
            }

            // Strikethrough ~~...~~
            if i + 2 < bytes.len() && bytes[i] == b'~' && bytes[i + 1] == b'~' {
                if let Some(rel_end) = line[i + 2..].find("~~") {
                    flush_plain(ui, &line[plain_start..i]);
                    ui.label(
                        RichText::new(&line[i + 2..i + 2 + rel_end])
                            .size(font_size)
                            .strikethrough()
                            .color(palette.muted),
                    );
                    i = i + 2 + rel_end + 2;
                    plain_start = i;
                    continue;
                }
            }

            // Italic *...*
            if bytes[i] == b'*' && i + 1 < bytes.len() && bytes[i + 1] != b'*' {
                if let Some(rel_end) = line[i + 1..].find('*') {
                    if rel_end > 0 {
                        flush_plain(ui, &line[plain_start..i]);
                        ui.label(
                            RichText::new(&line[i + 1..i + 1 + rel_end])
                                .italics()
                                .size(font_size)
                                .color(palette.text),
                        );
                        i = i + 1 + rel_end + 1;
                        plain_start = i;
                        continue;
                    }
                }
            }

            // Inline code `...`
            if bytes[i] == b'`' {
                if let Some(rel_end) = line[i + 1..].find('`') {
                    flush_plain(ui, &line[plain_start..i]);
                    Frame::new()
                        .fill(palette.tab_bar)
                        .stroke(Stroke::new(1.0_f32, palette.border))
                        .corner_radius(CornerRadius::same(4))
                        .inner_margin(Margin::symmetric(4, 1))
                        .show(ui, |ui| {
                            ui.label(
                                RichText::new(&line[i + 1..i + 1 + rel_end])
                                    .monospace()
                                    .size((font_size - 2.0).max(11.5))
                                    .color(palette.text_secondary),
                            );
                        });
                    i = i + 1 + rel_end + 1;
                    plain_start = i;
                    continue;
                }
            }

            // Clickable #tag pill
            if bytes[i] == b'#' {
                let before_ok = i == 0 || bytes[i - 1].is_ascii_whitespace();
                if before_ok {
                    let rest = &line[i + 1..];
                    let len = rest
                        .chars()
                        .take_while(|c| c.is_alphanumeric() || *c == '/' || *c == '-' || *c == '_')
                        .map(|c| c.len_utf8())
                        .sum::<usize>();
                    if len > 0 && rest.chars().next().is_some_and(|c| c.is_alphabetic()) {
                        flush_plain(ui, &line[plain_start..i]);
                        let tag = &line[i + 1..i + 1 + len];
                        if ui
                            .add(
                                egui::Button::new(
                                    RichText::new(format!("#{tag}"))
                                        .size((font_size - 2.5).max(11.5))
                                        .color(palette.accent_bright),
                                )
                                .fill(palette.tag_pill_bg())
                                .stroke(Stroke::NONE)
                                .corner_radius(CornerRadius::same(10)),
                            )
                            .on_hover_text("Filter search by tag")
                            .clicked()
                        {
                            action = Some(ReadingAction::FilterTag(tag.to_string()));
                        }
                        i = i + 1 + len;
                        plain_start = i;
                        continue;
                    }
                }
            }

            let ch = line[i..].chars().next().unwrap();
            i += ch.len_utf8();
        }

        flush_plain(ui, &line[plain_start..]);
    });

    action
}

fn render_gfm_table(ui: &mut Ui, table_md: &str, block_line: usize, palette: &ResolvedPalette) {
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut cur_row: Vec<String> = Vec::new();
    let mut cur_cell = String::new();
    let mut in_cell = false;

    let opts = Options::ENABLE_TABLES;
    for ev in Parser::new_ext(table_md, opts) {
        match ev {
            Event::Start(Tag::TableRow) | Event::Start(Tag::TableHead) => cur_row.clear(),
            Event::Start(Tag::TableCell) => {
                in_cell = true;
                cur_cell.clear();
            }
            Event::Text(t) | Event::Code(t) if in_cell => cur_cell.push_str(&t),
            Event::End(TagEnd::TableCell) => {
                in_cell = false;
                cur_row.push(cur_cell.trim().to_string());
            }
            Event::End(TagEnd::TableRow) | Event::End(TagEnd::TableHead) if !cur_row.is_empty() => {
                rows.push(cur_row.clone());
            }
            _ => {}
        }
    }

    if rows.is_empty() {
        return;
    }

    Frame::new()
        .fill(palette.tab_bar)
        .stroke(Stroke::new(1.0_f32, palette.border))
        .corner_radius(CornerRadius::same(6))
        .inner_margin(Margin::same(8))
        .show(ui, |ui| {
            egui::Grid::new(ui.id().with(("gfm_table", block_line)))
                .striped(true)
                .spacing([16.0, 6.0])
                .show(ui, |ui| {
                    for (r_idx, row) in rows.iter().enumerate() {
                        for cell in row {
                            let rt = if r_idx == 0 {
                                RichText::new(cell)
                                    .font(bold_font(13.5))
                                    .color(palette.text)
                            } else {
                                RichText::new(cell).size(13.5).color(palette.muted)
                            };
                            ui.label(rt);
                        }
                        ui.end_row();
                    }
                });
        });
}

use crate::theme_ui::ResolvedPalette;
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

/// Syntax-highlighting LayoutJob builder for the Markdown editor.
pub fn build_markdown_layout_job(
    text: &str,
    palette: &ResolvedPalette,
    wrap_width: f32,
) -> LayoutJob {
    let mut job = LayoutJob::default();
    job.wrap.max_width = wrap_width;

    let base_font = FontId::monospace((palette.font_size - 1.2).clamp(11.5, 20.0));
    let bold_font = FontId::monospace((palette.font_size - 0.8).clamp(12.0, 21.0));
    let normal = TextFormat {
        font_id: base_font.clone(),
        color: palette.text,
        ..Default::default()
    };

    let mut in_fence = false;
    let mut in_frontmatter = false;

    let lines: Vec<&str> = text.split('\n').collect();
    let total_lines = lines.len();
    for (idx, line) in lines.into_iter().enumerate() {
        if idx == 0 && line.trim_end() == "---" {
            in_frontmatter = true;
            job.append(
                line,
                0.0,
                TextFormat {
                    font_id: base_font.clone(),
                    color: palette.faint,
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
                        font_id: base_font.clone(),
                        color: palette.faint,
                        ..Default::default()
                    },
                );
            } else if let Some((k, v)) = line.split_once(':') {
                job.append(
                    k,
                    0.0,
                    TextFormat {
                        font_id: base_font.clone(),
                        color: palette.accent_bright,
                        ..Default::default()
                    },
                );
                job.append(
                    ":",
                    0.0,
                    TextFormat {
                        font_id: base_font.clone(),
                        color: palette.faint,
                        ..Default::default()
                    },
                );
                job.append(
                    v,
                    0.0,
                    TextFormat {
                        font_id: base_font.clone(),
                        color: palette.muted,
                        ..Default::default()
                    },
                );
            } else {
                job.append(line, 0.0, normal.clone());
            }
        } else if line.trim_start().starts_with("```") {
            in_fence = !in_fence;
            job.append(
                line,
                0.0,
                TextFormat {
                    font_id: base_font.clone(),
                    color: palette.callout_tip,
                    ..Default::default()
                },
            );
        } else if in_fence {
            job.append(
                line,
                0.0,
                TextFormat {
                    font_id: base_font.clone(),
                    color: palette.muted,
                    ..Default::default()
                },
            );
        } else if line.trim_start().starts_with('#')
            && line
                .trim_start()
                .chars()
                .find(|&c| c != '#')
                .is_some_and(|c| c == ' ')
        {
            job.append(
                line,
                0.0,
                TextFormat {
                    font_id: bold_font.clone(),
                    color: palette.accent_bright,
                    ..Default::default()
                },
            );
        } else if line.trim_start().starts_with('>') {
            let color = if line.contains("[!") {
                palette.callout_info
            } else {
                palette.muted
            };
            job.append(
                line,
                0.0,
                TextFormat {
                    font_id: base_font.clone(),
                    color,
                    ..Default::default()
                },
            );
        } else {
            append_inline_highlighted(&mut job, line, &base_font, palette);
        }

        if idx + 1 < total_lines {
            job.append("\n", 0.0, normal.clone());
        }
    }

    job
}

fn append_inline_highlighted(
    job: &mut LayoutJob,
    line: &str,
    font: &FontId,
    palette: &ResolvedPalette,
) {
    let normal = TextFormat {
        font_id: font.clone(),
        color: palette.text,
        ..Default::default()
    };
    let link_fmt = TextFormat {
        font_id: font.clone(),
        color: palette.accent_bright,
        underline: Stroke::new(1.0_f32, palette.accent_bright),
        ..Default::default()
    };
    let code_fmt = TextFormat {
        font_id: font.clone(),
        color: palette.callout_tip,
        background: palette.elevated,
        ..Default::default()
    };
    let kw_fmt = TextFormat {
        font_id: font.clone(),
        color: palette.callout_warning,
        background: palette.elevated,
        ..Default::default()
    };
    let tag_fmt = TextFormat {
        font_id: font.clone(),
        color: palette.callout_info,
        ..Default::default()
    };

    let bytes = line.as_bytes();
    let mut i = 0;
    let mut plain_start = 0;

    while i < bytes.len() {
        // Check [[wikilink]] or ![[embed]]
        let is_embed =
            bytes[i] == b'!' && i + 4 < bytes.len() && bytes[i + 1] == b'[' && bytes[i + 2] == b'[';
        let is_link = bytes[i] == b'[' && i + 3 < bytes.len() && bytes[i + 1] == b'[';
        if is_embed || is_link {
            let start = i + if is_embed { 3 } else { 2 };
            if let Some(rel_end) = line[start..].find("]]") {
                if i > plain_start {
                    job.append(&line[plain_start..i], 0.0, normal.clone());
                }
                job.append(&line[i..start + rel_end + 2], 0.0, link_fmt.clone());
                i = start + rel_end + 2;
                plain_start = i;
                continue;
            }
        }

        // Inline code `...`
        if bytes[i] == b'`' {
            if let Some(rel_end) = line[i + 1..].find('`') {
                if i > plain_start {
                    job.append(&line[plain_start..i], 0.0, normal.clone());
                }
                job.append(&line[i..i + 1 + rel_end + 1], 0.0, code_fmt.clone());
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
                        color,
                        ..kw_fmt.clone()
                    },
                );
                i += kw_trim.len();
                plain_start = i;
                continue;
            }
        }

        // Inline #tag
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
/// `preview_lookup` optionally returns `(title, snippet)` for `[[wikilink]]` hover previews
/// and `![[embed]]` transclusion cards.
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
        let indent = line.len() - trimmed.len();

        // Fenced code block
        if trimmed.starts_with("```") {
            let lang = trimmed.trim_start_matches('`').trim();
            let mut code_lines = Vec::new();
            i += 1;
            while i < lines.len() && !lines[i].trim_start().starts_with("```") {
                code_lines.push(lines[i]);
                i += 1;
            }
            if i < lines.len() {
                i += 1;
            }
            Frame::new()
                .fill(palette.tab_bar)
                .stroke(Stroke::new(1.0_f32, palette.border))
                .corner_radius(CornerRadius::same(6))
                .inner_margin(Margin::symmetric(16, 12))
                .show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    if !lang.is_empty() {
                        ui.label(
                            RichText::new(lang)
                                .monospace()
                                .size(10.5)
                                .color(palette.faint),
                        );
                    }
                    ui.label(
                        RichText::new(code_lines.join("\n"))
                            .monospace()
                            .size((palette.font_size - 2.0).max(11.5))
                            .color(palette.text),
                    );
                });
            ui.add_space(6.0);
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
                                .strong()
                                .size((palette.font_size - 0.5).max(12.5))
                                .color(bar_color),
                        );
                        if !callout_body.is_empty() {
                            ui.add_space(3.0);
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
                // Paint crisp 3px left accent bar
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

        // Standalone `![[Embed]]` card (transclusion / attachment preview)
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
                    Frame::new()
                        .fill(palette.bg_secondary)
                        .stroke(Stroke::new(1.0, palette.border))
                        .corner_radius(CornerRadius::same(6))
                        .inner_margin(Margin::symmetric(12, 10))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.horizontal(|ui| {
                                ui.label(RichText::new("▌").color(palette.accent_bright));
                                let header = if let Some(h) = heading {
                                    format!("{display} › {h}")
                                } else {
                                    display.to_string()
                                };
                                if ui
                                    .link(RichText::new(header).strong().color(palette.accent_bright))
                                    .on_hover_text(format!("Open [[{target}]]"))
                                    .clicked()
                                {
                                    action = Some(ReadingAction::OpenLink(target.to_string()));
                                }
                            });
                            if let Some((_, snippet)) = resolved {
                                ui.add_space(3.0);
                                ui.label(
                                    RichText::new(snippet)
                                        .size((palette.font_size - 1.5).max(11.5))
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
                    ui.add_space(6.0);
                    i += 1;
                    continue;
                }
            }
        }

        // Markdown table block
        if trimmed.starts_with('|') && i + 1 < lines.len() && lines[i + 1].trim_start().starts_with('|') && lines[i + 1].contains("---") {
            let mut table_lines = vec![lines[i]];
            let mut j = i + 1;
            while j < lines.len() && lines[j].trim_start().starts_with('|') {
                table_lines.push(lines[j]);
                j += 1;
            }
            render_gfm_table(ui, &table_lines.join("\n"), palette);
            ui.add_space(6.0);
            i = j;
            continue;
        }

        // Headings H1-H6 (exact scale relative to 16px body: 26, 22, 19, 17, 16, 15)
        if let Some(hashes) = count_heading_hashes(trimmed) {
            let text = trimmed[hashes..].trim();
            let size = match hashes {
                1 => palette.font_size + 10.0,
                2 => palette.font_size + 6.0,
                3 => palette.font_size + 3.0,
                4 => palette.font_size + 1.0,
                5 => palette.font_size,
                _ => (palette.font_size - 1.0).max(12.0),
            };
            ui.add_space(if hashes == 1 { 10.0 } else { 12.0 });
            let mut rt = RichText::new(text).size(size);
            if hashes <= 3 || hashes == 6 {
                rt = rt.strong();
            }
            rt = rt.color(if hashes == 6 {
                palette.muted
            } else {
                palette.text
            });
            ui.label(rt);
            if hashes <= 2 {
                ui.add_space(4.0);
                ui.separator();
            }
            i += 1;
            continue;
        }

        // Horizontal rule
        if trimmed == "---" || trimmed == "***" {
            ui.add_space(6.0);
            ui.separator();
            ui.add_space(6.0);
            i += 1;
            continue;
        }

        // Empty line
        if trimmed.is_empty() {
            ui.add_space(6.0);
            i += 1;
            continue;
        }

        // Blockquote
        if let Some(bq) = trimmed.strip_prefix("> ").or_else(|| trimmed.strip_prefix('>')) {
            ui.horizontal(|ui| {
                ui.label(RichText::new("│").color(palette.accent_bright));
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
            i += 1;
            continue;
        }

        // Bullet / tasklist / outliner item
        if let Some(item_rest) = trimmed
            .strip_prefix("- ")
            .or_else(|| trimmed.strip_prefix("* "))
        {
            ui.horizontal_wrapped(|ui| {
                ui.add_space((indent as f32) * 8.0);
                // GFM checkbox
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

                // Structured task keyword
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
                                    .strong()
                                    .size(10.5)
                                    .color(badge_color),
                            )
                            .fill(palette.elevated)
                            .stroke(Stroke::new(1.0, badge_color.linear_multiply(0.5))),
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

                ui.label(RichText::new("•").color(palette.accent_bright));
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
                    let label = if is_embed {
                        format!("↗ {display}")
                    } else {
                        display.to_string()
                    };
                    let resp = ui.link(
                        RichText::new(label)
                            .size(font_size)
                            .color(palette.accent_bright),
                    );
                    let resp = resp.on_hover_ui(|ui| {
                        ui.set_max_width(300.0);
                        if let Some((title, snippet)) = preview_lookup(target) {
                            ui.label(RichText::new(title).strong().color(palette.accent_bright));
                            ui.label(RichText::new(snippet).small().color(palette.muted));
                        } else {
                            ui.label(RichText::new(format!("Create [[{target}]]")).small().color(palette.muted));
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
                            .strong()
                            .size(font_size)
                            .color(palette.text),
                    );
                    i = i + 2 + rel_end + 2;
                    plain_start = i;
                    continue;
                }
            }

            // Inline code `...`
            if bytes[i] == b'`' {
                if let Some(rel_end) = line[i + 1..].find('`') {
                    flush_plain(ui, &line[plain_start..i]);
                    Frame::new()
                        .fill(palette.elevated)
                        .corner_radius(CornerRadius::same(3))
                        .inner_margin(Margin::symmetric(4, 1))
                        .show(ui, |ui| {
                            ui.label(
                                RichText::new(&line[i + 1..i + 1 + rel_end])
                                    .monospace()
                                    .size((font_size - 1.5).max(11.0))
                                    .color(palette.callout_tip),
                            );
                        });
                    i = i + 1 + rel_end + 1;
                    plain_start = i;
                    continue;
                }
            }

            // Clickable #tag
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
                        let pill_bg = Color32::from_rgba_unmultiplied(
                            palette.accent.r(),
                            palette.accent.g(),
                            palette.accent.b(),
                            38,
                        );
                        if ui
                            .add(
                                egui::Button::new(
                                    RichText::new(format!("#{tag}"))
                                        .size((font_size - 2.5).max(11.5))
                                        .color(palette.accent_bright),
                                )
                                .fill(pill_bg)
                                .stroke(Stroke::new(
                                    1.0_f32,
                                    Color32::from_rgba_unmultiplied(
                                        palette.accent_bright.r(),
                                        palette.accent_bright.g(),
                                        palette.accent_bright.b(),
                                        64,
                                    ),
                                ))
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

fn render_gfm_table(ui: &mut Ui, table_md: &str, palette: &ResolvedPalette) {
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
            egui::Grid::new(ui.id().with(table_md.len()))
                .striped(true)
                .spacing([18.0, 6.0])
                .show(ui, |ui| {
                    for (r_idx, row) in rows.iter().enumerate() {
                        for cell in row {
                            let rt = if r_idx == 0 {
                                RichText::new(cell).strong().color(palette.text)
                            } else {
                                RichText::new(cell).color(palette.muted)
                            };
                            ui.label(rt);
                        }
                        ui.end_row();
                    }
                });
        });
}

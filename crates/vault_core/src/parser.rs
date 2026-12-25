use pulldown_cmark::{Event, HeadingLevel, Options, Parser, Tag, TagEnd};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Heading {
    pub level: u8,
    pub text: String,
    pub line: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WikiLink {
    pub raw: String,
    pub target: String,
    pub heading: Option<String>,
    pub alias: Option<String>,
    pub is_embed: bool,
    pub line: usize,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum TaskKeyword {
    Todo,
    Doing,
    Done,
    Later,
    Now,
}

impl TaskKeyword {
    pub fn as_str(self) -> &'static str {
        match self {
            TaskKeyword::Todo => "TODO",
            TaskKeyword::Doing => "DOING",
            TaskKeyword::Done => "DONE",
            TaskKeyword::Later => "LATER",
            TaskKeyword::Now => "NOW",
        }
    }

    pub fn next_cycle(self) -> Self {
        match self {
            TaskKeyword::Todo => TaskKeyword::Doing,
            TaskKeyword::Doing => TaskKeyword::Done,
            TaskKeyword::Done => TaskKeyword::Todo,
            TaskKeyword::Later => TaskKeyword::Now,
            TaskKeyword::Now => TaskKeyword::Done,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum TaskPriority {
    A,
    B,
    C,
}

impl TaskPriority {
    pub fn as_str(self) -> &'static str {
        match self {
            TaskPriority::A => "[#A]",
            TaskPriority::B => "[#B]",
            TaskPriority::C => "[#C]",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct OutlinerTask {
    pub line: usize,
    pub indent: usize,
    pub keyword: TaskKeyword,
    pub priority: Option<TaskPriority>,
    pub text: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum CalloutKind {
    Info,
    Warning,
    Tip,
    Note,
    Danger,
    Quote,
    Other,
}

impl CalloutKind {
    pub fn from_marker(marker: &str) -> Self {
        match marker.to_ascii_lowercase().as_str() {
            "info" => CalloutKind::Info,
            "warning" | "caution" => CalloutKind::Warning,
            "tip" | "hint" | "success" => CalloutKind::Tip,
            "note" | "abstract" | "summary" => CalloutKind::Note,
            "danger" | "error" | "bug" => CalloutKind::Danger,
            "quote" | "cite" => CalloutKind::Quote,
            _ => CalloutKind::Other,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            CalloutKind::Info => "Info",
            CalloutKind::Warning => "Warning",
            CalloutKind::Tip => "Tip",
            CalloutKind::Note => "Note",
            CalloutKind::Danger => "Danger",
            CalloutKind::Quote => "Quote",
            CalloutKind::Other => "Callout",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Callout {
    pub kind: CalloutKind,
    pub title: String,
    pub body: String,
    pub start_line: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedDocument {
    pub path: String,
    pub title: String,
    pub frontmatter: BTreeMap<String, String>,
    pub body_offset: usize,
    pub headings: Vec<Heading>,
    pub links: Vec<WikiLink>,
    pub embeds: Vec<WikiLink>,
    pub tags: Vec<String>,
    pub block_ids: Vec<String>,
    pub callouts: Vec<Callout>,
    pub tasks: Vec<OutlinerTask>,
    pub aliases: Vec<String>,
    pub word_count: usize,
    pub char_count: usize,
}

/// Extract YAML frontmatter wrapped in `---` delimiters at start of document.
/// Returns `(properties, body_slice, byte_offset_of_body)`.
pub fn parse_frontmatter(content: &str) -> (BTreeMap<String, String>, &str, usize) {
    let mut props = BTreeMap::new();
    let trimmed_start = if let Some(rest) = content.strip_prefix("---\r\n") {
        (rest, 5)
    } else if let Some(rest) = content.strip_prefix("---\n") {
        (rest, 4)
    } else {
        return (props, content, 0);
    };

    let (after_open, open_len) = trimmed_start;
    let close_pos = after_open
        .find("\n---\r\n")
        .map(|p| (p, p + 6))
        .or_else(|| after_open.find("\n---\n").map(|p| (p, p + 5)))
        .or_else(|| {
            if after_open.ends_with("\n---") {
                Some((after_open.len() - 4, after_open.len()))
            } else {
                None
            }
        });

    let Some((yaml_end, body_rel)) = close_pos else {
        return (props, content, 0);
    };

    let yaml_src = &after_open[..yaml_end];
    if let Ok(serde_yaml_ng::Value::Mapping(map)) = serde_yaml_ng::from_str(yaml_src) {
        for (k, v) in map {
            let key = match k {
                serde_yaml_ng::Value::String(s) => s,
                other => format!("{other:?}"),
            };
            let val = match v {
                serde_yaml_ng::Value::String(s) => s,
                serde_yaml_ng::Value::Bool(b) => b.to_string(),
                serde_yaml_ng::Value::Number(n) => n.to_string(),
                serde_yaml_ng::Value::Null => String::new(),
                serde_yaml_ng::Value::Sequence(items) => items
                    .into_iter()
                    .map(|it| match it {
                        serde_yaml_ng::Value::String(s) => s,
                        serde_yaml_ng::Value::Number(n) => n.to_string(),
                        serde_yaml_ng::Value::Bool(b) => b.to_string(),
                        _ => String::new(),
                    })
                    .filter(|s| !s.is_empty())
                    .collect::<Vec<_>>()
                    .join(", "),
                serde_yaml_ng::Value::Mapping(_) => {
                    serde_yaml_ng::to_string(&v).unwrap_or_default().trim().to_string()
                }
                serde_yaml_ng::Value::Tagged(t) => format!("{:?}", t.value),
            };
            props.insert(key, val);
        }
    }

    let body_offset = open_len + body_rel;
    (props, &content[body_offset..], body_offset)
}

/// Serialize YAML frontmatter properties and Markdown body back into a complete file string.
pub fn serialize_with_frontmatter(props: &BTreeMap<String, String>, body: &str) -> String {
    if props.is_empty() {
        return body.to_string();
    }
    let mut map = serde_yaml_ng::Mapping::new();
    for (k, v) in props {
        let key = serde_yaml_ng::Value::String(k.trim().to_string());
        let val = if (k == "tags" || k == "aliases") && v.contains(',') {
            let seq = v
                .split(',')
                .map(|s| serde_yaml_ng::Value::String(s.trim().to_string()))
                .filter(|item| !matches!(item, serde_yaml_ng::Value::String(s) if s.is_empty()))
                .collect();
            serde_yaml_ng::Value::Sequence(seq)
        } else {
            serde_yaml_ng::Value::String(v.clone())
        };
        if !matches!(&key, serde_yaml_ng::Value::String(s) if s.is_empty()) {
            map.insert(key, val);
        }
    }
    if map.is_empty() {
        return body.to_string();
    }
    let yaml = serde_yaml_ng::to_string(&serde_yaml_ng::Value::Mapping(map))
        .unwrap_or_default();
    let trimmed_yaml = yaml.trim_end();
    format!("---\n{trimmed_yaml}\n---\n{body}")
}

/// Full Markdown + wikilinks + embeds + tags + callouts + outliner parser.
pub fn parse_markdown(path: &str, content: &str) -> ParsedDocument {
    let title = path
        .rsplit('/')
        .next()
        .unwrap_or(path)
        .trim_end_matches(".md")
        .to_string();

    let (frontmatter, body, body_offset) = parse_frontmatter(content);
    let body_start_line = content[..body_offset].bytes().filter(|&b| b == b'\n').count() + 1;

    let mut headings = Vec::new();
    let mut in_heading: Option<(u8, usize)> = None;
    let mut heading_buf = String::new();

    let opts = Options::ENABLE_TABLES
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS;

    for (event, range) in Parser::new_ext(body, opts).into_offset_iter() {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                let line = body_start_line + body[..range.start].bytes().filter(|&b| b == b'\n').count();
                in_heading = Some((heading_level_num(level), line));
                heading_buf.clear();
            }
            Event::Text(t) | Event::Code(t) if in_heading.is_some() => heading_buf.push_str(&t),
            Event::End(TagEnd::Heading(_)) => {
                if let Some((level, line)) = in_heading.take() {
                    let text = heading_buf.trim().to_string();
                    if !text.is_empty() {
                        headings.push(Heading { level, text, line });
                    }
                }
            }
            _ => {}
        }
    }

    let (links, embeds) = extract_wikilinks_with_offset(body, body_start_line);
    let mut tags = extract_tags(body);

    // Include tags declared in YAML frontmatter `tags`
    if let Some(fm_tags) = frontmatter.get("tags") {
        for raw in fm_tags.split([',', ' ']) {
            let clean = raw.trim().trim_start_matches('#');
            if !clean.is_empty() && !tags.iter().any(|t| t == clean) {
                tags.push(clean.to_string());
            }
        }
    }

    let aliases = frontmatter
        .get("aliases")
        .or_else(|| frontmatter.get("alias"))
        .map(|raw| {
            raw.split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let block_ids = extract_block_ids(body);
    let callouts = extract_callouts_with_offset(body, body_start_line);
    let tasks = extract_outliner_tasks_with_offset(body, body_start_line);
    let word_count = body.split_whitespace().count();
    let char_count = body.chars().count();

    ParsedDocument {
        path: path.to_string(),
        title,
        frontmatter,
        body_offset,
        headings,
        links,
        embeds,
        tags,
        block_ids,
        callouts,
        tasks,
        aliases,
        word_count,
        char_count,
    }
}

fn heading_level_num(level: HeadingLevel) -> u8 {
    match level {
        HeadingLevel::H1 => 1,
        HeadingLevel::H2 => 2,
        HeadingLevel::H3 => 3,
        HeadingLevel::H4 => 4,
        HeadingLevel::H5 => 5,
        HeadingLevel::H6 => 6,
    }
}

pub fn extract_wikilinks(content: &str) -> (Vec<WikiLink>, Vec<WikiLink>) {
    extract_wikilinks_with_offset(content, 1)
}

fn extract_wikilinks_with_offset(content: &str, start_line: usize) -> (Vec<WikiLink>, Vec<WikiLink>) {
    let mut links = Vec::new();
    let mut embeds = Vec::new();
    let mut in_fence = false;

    for (rel_idx, line) in content.lines().enumerate() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        let line_num = start_line + rel_idx;
        let bytes = line.as_bytes();
        let mut i = 0;

        while i + 3 < bytes.len() {
            let is_embed =
                bytes[i] == b'!' && i + 4 < bytes.len() && bytes[i + 1] == b'[' && bytes[i + 2] == b'[';
            let is_link = bytes[i] == b'[' && bytes[i + 1] == b'[';

            if is_embed || is_link {
                let start = if is_embed { i + 3 } else { i + 2 };
                if let Some(rel_end) = line[start..].find("]]") {
                    let inner = &line[start..start + rel_end];
                    if !inner.is_empty() {
                        let (target_part, alias) = match inner.split_once('|') {
                            Some((t, a)) => (t.trim(), Some(a.trim().to_string())),
                            None => (inner.trim(), None),
                        };
                        let (target, heading) = match target_part.split_once('#') {
                            Some((t, h)) => (t.trim().to_string(), Some(h.trim().to_string())),
                            None => (target_part.to_string(), None),
                        };
                        if !target.is_empty() || heading.is_some() {
                            let entry = WikiLink {
                                raw: line[i..start + rel_end + 2].to_string(),
                                target,
                                heading,
                                alias,
                                is_embed,
                                line: line_num,
                            };
                            if is_embed {
                                embeds.push(entry);
                            } else {
                                links.push(entry);
                            }
                        }
                        i = start + rel_end + 2;
                        continue;
                    }
                }
            }
            i += 1;
        }
    }

    (links, embeds)
}

pub fn extract_tags(content: &str) -> Vec<String> {
    let mut tags = Vec::new();
    let mut in_fence = false;

    for line in content.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence || trimmed.starts_with('#') && trimmed.chars().nth(1).is_some_and(|c| c == ' ' || c == '#') {
            continue;
        }
        for word in line.split_whitespace() {
            if let Some(tag) = word.strip_prefix('#') {
                // Skip priority markers like `[#A]` (already won't match) and bare `#`
                let clean = tag.trim_end_matches(|c: char| {
                    !c.is_alphanumeric() && c != '/' && c != '-' && c != '_'
                });
                if !clean.is_empty()
                    && clean.chars().next().is_some_and(|c| c.is_alphabetic())
                    && !tags.iter().any(|existing| existing == clean)
                {
                    tags.push(clean.to_string());
                }
            }
        }
    }
    tags
}

/// Extract Logseq/Obsidian block reference markers like `((block-id))`.
pub fn extract_block_ids(content: &str) -> Vec<String> {
    let mut ids = Vec::new();
    let mut in_fence = false;

    for line in content.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        let mut cursor = line;
        while let Some(start) = cursor.find("((") {
            let after = &cursor[start + 2..];
            if let Some(end) = after.find("))") {
                let candidate = after[..end].trim();
                if !candidate.is_empty()
                    && candidate
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
                {
                    ids.push(candidate.to_string());
                }
                cursor = &after[end + 2..];
            } else {
                break;
            }
        }
    }
    ids
}

pub fn extract_callouts(content: &str) -> Vec<Callout> {
    extract_callouts_with_offset(content, 1)
}

fn extract_callouts_with_offset(content: &str, start_line: usize) -> Vec<Callout> {
    let lines: Vec<&str> = content.lines().collect();
    let mut callouts = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        let trimmed = lines[i].trim_start();
        if let Some(after_quote) = trimmed.strip_prefix("> [!") {
            if let Some(end_bracket) = after_quote.find(']') {
                let marker = &after_quote[..end_bracket];
                let kind = CalloutKind::from_marker(marker);
                let title_rest = after_quote[end_bracket + 1..].trim();
                let title = if title_rest.is_empty() {
                    kind.label().to_string()
                } else {
                    title_rest.to_string()
                };
                let mut body_lines = Vec::new();
                let mut j = i + 1;
                while j < lines.len() {
                    let next_trim = lines[j].trim_start();
                    if let Some(body_line) = next_trim.strip_prefix("> ").or_else(|| next_trim.strip_prefix('>')) {
                        body_lines.push(body_line);
                        j += 1;
                    } else {
                        break;
                    }
                }
                callouts.push(Callout {
                    kind,
                    title,
                    body: body_lines.join("\n"),
                    start_line: start_line + i,
                });
                i = j;
                continue;
            }
        }
        i += 1;
    }

    callouts
}

pub fn extract_outliner_tasks(content: &str) -> Vec<OutlinerTask> {
    extract_outliner_tasks_with_offset(content, 1)
}

fn extract_outliner_tasks_with_offset(content: &str, start_line: usize) -> Vec<OutlinerTask> {
    let mut tasks = Vec::new();

    for (idx, line) in content.lines().enumerate() {
        let indent_bytes = line.len() - line.trim_start().len();
        let indent = line[..indent_bytes].chars().count();
        let trimmed = &line[indent_bytes..];
        let after_bullet = trimmed
            .strip_prefix("- ")
            .or_else(|| trimmed.strip_prefix("* "))
            .unwrap_or(trimmed);

        let (keyword, rest) = if let Some(r) = after_bullet.strip_prefix("TODO ") {
            (TaskKeyword::Todo, r)
        } else if let Some(r) = after_bullet.strip_prefix("DOING ") {
            (TaskKeyword::Doing, r)
        } else if let Some(r) = after_bullet.strip_prefix("DONE ") {
            (TaskKeyword::Done, r)
        } else if let Some(r) = after_bullet.strip_prefix("LATER ") {
            (TaskKeyword::Later, r)
        } else if let Some(r) = after_bullet.strip_prefix("NOW ") {
            (TaskKeyword::Now, r)
        } else {
            continue;
        };

        let (priority, text) = if let Some(r) = rest.strip_prefix("[#A] ") {
            (Some(TaskPriority::A), r.trim().to_string())
        } else if let Some(r) = rest.strip_prefix("[#B] ") {
            (Some(TaskPriority::B), r.trim().to_string())
        } else if let Some(r) = rest.strip_prefix("[#C] ") {
            (Some(TaskPriority::C), r.trim().to_string())
        } else {
            (None, rest.trim().to_string())
        };

        tasks.push(OutlinerTask {
            line: start_line + idx,
            indent,
            keyword,
            priority,
            text,
        });
    }

    tasks
}

/// Cycle `TODO -> DOING -> DONE -> TODO` (or `LATER -> NOW -> DONE`) on a single line.
pub fn cycle_task_keyword_on_line(line: &str) -> String {
    let indent_len = line.len() - line.trim_start().len();
    let indent = &line[..indent_len];
    let trimmed = &line[indent_len..];

    let (bullet, body) = if let Some(rest) = trimmed.strip_prefix("- ") {
        ("- ", rest)
    } else if let Some(rest) = trimmed.strip_prefix("* ") {
        ("* ", rest)
    } else {
        ("- ", trimmed)
    };

    for kw in [
        TaskKeyword::Todo,
        TaskKeyword::Doing,
        TaskKeyword::Done,
        TaskKeyword::Later,
        TaskKeyword::Now,
    ] {
        let prefix = format!("{} ", kw.as_str());
        if let Some(rest) = body.strip_prefix(&prefix) {
            return format!("{indent}{bullet}{} {rest}", kw.next_cycle().as_str());
        }
    }

    format!("{indent}{bullet}TODO {body}")
}

/// Indent a Markdown/outliner line by 2 spaces.
pub fn indent_line(line: &str) -> String {
    format!("  {line}")
}

/// Unindent a Markdown/outliner line by up to 2 spaces or one tab.
pub fn unindent_line(line: &str) -> String {
    if let Some(rest) = line.strip_prefix("  ") {
        rest.to_string()
    } else if let Some(rest) = line.strip_prefix('\t') {
        rest.to_string()
    } else if let Some(rest) = line.strip_prefix(' ') {
        rest.to_string()
    } else {
        line.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_frontmatter_links_embeds_tags_and_blocks() {
        let doc = parse_markdown(
            "Notes/Architecture.md",
            "---\ntags: [rust, local-first]\naliases: Arch Doc, Core Design\nstatus: active\n---\n# Architecture\nSee [[Target#Section|Display Alias]] and ![[diagram.png]].\nTracked via #knowledge/graph and block ((arch-01)).\n\n> [!info] Zero Overhead\n> Everything stays plain Markdown.\n\n- TODO [#A] Ship graph physics\n- DONE Wire SQLite FTS5\n",
        );
        assert_eq!(doc.title, "Architecture");
        assert_eq!(doc.frontmatter.get("status").map(String::as_str), Some("active"));
        assert_eq!(doc.aliases, vec!["Arch Doc", "Core Design"]);
        assert_eq!(doc.headings.len(), 1);
        assert_eq!(doc.headings[0].text, "Architecture");
        assert_eq!(doc.links.len(), 1);
        assert_eq!(doc.links[0].target, "Target");
        assert_eq!(doc.links[0].heading.as_deref(), Some("Section"));
        assert_eq!(doc.links[0].alias.as_deref(), Some("Display Alias"));
        assert_eq!(doc.embeds.len(), 1);
        assert_eq!(doc.embeds[0].target, "diagram.png");
        assert!(doc.tags.contains(&"knowledge/graph".to_string()));
        assert!(doc.tags.contains(&"rust".to_string()));
        assert_eq!(doc.block_ids, vec!["arch-01"]);
        assert_eq!(doc.callouts.len(), 1);
        assert_eq!(doc.callouts[0].kind, CalloutKind::Info);
        assert_eq!(doc.callouts[0].title, "Zero Overhead");
        assert_eq!(doc.tasks.len(), 2);
        assert_eq!(doc.tasks[0].keyword, TaskKeyword::Todo);
        assert_eq!(doc.tasks[0].priority, Some(TaskPriority::A));
        assert_eq!(doc.tasks[1].keyword, TaskKeyword::Done);
    }

    #[test]
    fn round_trips_frontmatter_and_cycles_tasks() {
        let mut props = BTreeMap::new();
        props.insert("status".to_string(), "draft".to_string());
        props.insert("tags".to_string(), "rust, notes".to_string());
        let saved = serialize_with_frontmatter(&props, "# Hello\nWorld\n");
        let (parsed, body, _) = parse_frontmatter(&saved);
        assert_eq!(parsed.get("status").map(String::as_str), Some("draft"));
        assert_eq!(body, "# Hello\nWorld\n");

        assert_eq!(cycle_task_keyword_on_line("  - Write tests"), "  - TODO Write tests");
        assert_eq!(cycle_task_keyword_on_line("  - TODO Write tests"), "  - DOING Write tests");
        assert_eq!(cycle_task_keyword_on_line("  - DOING Write tests"), "  - DONE Write tests");
        assert_eq!(cycle_task_keyword_on_line("  - DONE Write tests"), "  - TODO Write tests");
    }

    #[test]
    fn ignores_links_and_tags_inside_code_fences() {
        let doc = parse_markdown(
            "Code.md",
            "```\n[[FakeLink]] #fake-tag ((fake))\n```\nReal [[RealLink]] #real",
        );
        assert_eq!(doc.links.len(), 1);
        assert_eq!(doc.links[0].target, "RealLink");
        assert_eq!(doc.tags, vec!["real"]);
        assert!(doc.block_ids.is_empty());
    }
}

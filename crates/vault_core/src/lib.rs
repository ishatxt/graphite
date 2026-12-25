use pulldown_cmark::{Event, HeadingLevel, Parser, Tag, TagEnd};
use serde::{Deserialize, Serialize};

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
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum TaskKeyword {
    Todo,
    Doing,
    Done,
    Later,
    Now,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedDocument {
    pub path: String,
    pub title: String,
    pub headings: Vec<Heading>,
    pub links: Vec<WikiLink>,
    pub embeds: Vec<WikiLink>,
    pub tags: Vec<String>,
    pub word_count: usize,
}

/// Clean-room Markdown + wikilink + embed extractor built on pulldown-cmark 0.13.6.
pub fn parse_markdown(path: &str, content: &str) -> ParsedDocument {
    let title = path
        .rsplit('/')
        .next()
        .unwrap_or(path)
        .trim_end_matches(".md")
        .trim_end_matches(".canvas")
        .to_string();

    let mut headings = Vec::new();
    let mut in_heading: Option<u8> = None;
    let mut heading_buf = String::new();

    for event in Parser::new(content) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                in_heading = Some(heading_level_num(level));
                heading_buf.clear();
            }
            Event::Text(t) if in_heading.is_some() => heading_buf.push_str(&t),
            Event::End(TagEnd::Heading(_)) => {
                if let Some(level) = in_heading.take() {
                    headings.push(Heading {
                        level,
                        text: heading_buf.trim().to_string(),
                        line: 1,
                    });
                }
            }
            _ => {}
        }
    }

    let (links, embeds) = extract_wikilinks(content);
    let tags = extract_tags(content);
    let word_count = content.split_whitespace().count();

    ParsedDocument {
        path: path.to_string(),
        title,
        headings,
        links,
        embeds,
        tags,
        word_count,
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
    let mut links = Vec::new();
    let mut embeds = Vec::new();
    let bytes = content.as_bytes();
    let mut i = 0;

    while i + 3 < bytes.len() {
        let is_embed = bytes[i] == b'!' && i + 4 < bytes.len() && bytes[i + 1] == b'[' && bytes[i + 2] == b'[';
        let is_link = bytes[i] == b'[' && bytes[i + 1] == b'[';

        if is_embed || is_link {
            let start = if is_embed { i + 3 } else { i + 2 };
            if let Some(rel_end) = content[start..].find("]]") {
                let inner = &content[start..start + rel_end];
                if !inner.contains('\n') {
                    let (target_part, alias) = match inner.split_once('|') {
                        Some((t, a)) => (t.trim(), Some(a.trim().to_string())),
                        None => (inner.trim(), None),
                    };
                    let (target, heading) = match target_part.split_once('#') {
                        Some((t, h)) => (t.trim().to_string(), Some(h.trim().to_string())),
                        None => (target_part.to_string(), None),
                    };
                    let entry = WikiLink {
                        raw: content[i..start + rel_end + 2].to_string(),
                        target,
                        heading,
                        alias,
                        is_embed,
                    };
                    if is_embed {
                        embeds.push(entry);
                    } else {
                        links.push(entry);
                    }
                    i = start + rel_end + 2;
                    continue;
                }
            }
        }
        i += 1;
    }

    (links, embeds)
}

pub fn extract_tags(content: &str) -> Vec<String> {
    let mut tags = Vec::new();
    for line in content.lines() {
        if line.starts_with('#') {
            continue;
        }
        for word in line.split_whitespace() {
            if let Some(tag) = word.strip_prefix('#') {
                let clean = tag.trim_end_matches(|c: char| !c.is_alphanumeric() && c != '/' && c != '-' && c != '_');
                if !clean.is_empty() && clean.chars().next().is_some_and(|c| c.is_alphabetic()) {
                    tags.push(clean.to_string());
                }
            }
        }
    }
    tags
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_links_and_embeds() {
        let doc = parse_markdown(
            "Notes/Demo.md",
            "# Demo Title\nSee [[Target#Part|Alias]] and ![[Shot.png]]. #knowledge/rust",
        );
        assert_eq!(doc.title, "Demo");
        assert_eq!(doc.headings.len(), 1);
        assert_eq!(doc.links.len(), 1);
        assert_eq!(doc.links[0].target, "Target");
        assert_eq!(doc.links[0].heading.as_deref(), Some("Part"));
        assert_eq!(doc.embeds.len(), 1);
        assert_eq!(doc.tags, vec!["knowledge/rust"]);
    }
}

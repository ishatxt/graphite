use serde::{Deserialize, Serialize};

/// Preset Obsidian JSON Canvas color codes (`"1"`–`"6"`).
pub fn resolve_canvas_color(color: Option<&str>) -> Option<&str> {
    let raw = color?.trim();
    if raw.is_empty() {
        return None;
    }
    Some(match raw {
        "1" => "#e05a6d", // red
        "2" => "#e58e4c", // orange
        "3" => "#d9b543", // yellow
        "4" => "#52b788", // green
        "5" => "#4ea8de", // cyan
        "6" => "#9b72f2", // purple
        other => other,
    })
}

pub const CANVAS_PRESET_CODES: [(&str, &str); 6] = [
    ("1", "#e05a6d"),
    ("2", "#e58e4c"),
    ("3", "#d9b543"),
    ("4", "#52b788"),
    ("5", "#4ea8de"),
    ("6", "#9b72f2"),
];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum CanvasSide {
    Top,
    Bottom,
    Left,
    #[default]
    Right,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CanvasNode {
    pub id: String,
    #[serde(rename = "type")]
    pub node_type: String,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

impl CanvasNode {
    pub fn new_text(id: impl Into<String>, x: f32, y: f32, text: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            node_type: "text".to_string(),
            x,
            y,
            width: 260.0,
            height: 140.0,
            text: Some(text.into()),
            file: None,
            url: None,
            label: None,
            color: Some("6".to_string()),
        }
    }

    pub fn new_file(id: impl Into<String>, x: f32, y: f32, file: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            node_type: "file".to_string(),
            x,
            y,
            width: 260.0,
            height: 140.0,
            text: None,
            file: Some(file.into()),
            url: None,
            label: None,
            color: Some("5".to_string()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CanvasEdge {
    pub id: String,
    pub from_node: String,
    #[serde(default)]
    pub from_side: CanvasSide,
    pub to_node: String,
    #[serde(default = "default_to_side")]
    pub to_side: CanvasSide,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to_end: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

fn default_to_side() -> CanvasSide {
    CanvasSide::Left
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct CanvasDocument {
    #[serde(default)]
    pub nodes: Vec<CanvasNode>,
    #[serde(default)]
    pub edges: Vec<CanvasEdge>,
}

pub fn parse_canvas_document(raw: &str) -> CanvasDocument {
    serde_json::from_str::<CanvasDocument>(raw).unwrap_or_default()
}

pub fn serialize_canvas_document(doc: &CanvasDocument) -> String {
    serde_json::to_string_pretty(doc).unwrap_or_else(|_| "{\n  \"nodes\": [],\n  \"edges\": []\n}".to_string())
}

pub fn get_node_anchor_point(node: &CanvasNode, side: CanvasSide) -> (f32, f32) {
    match side {
        CanvasSide::Top => (node.x + node.width * 0.5, node.y),
        CanvasSide::Bottom => (node.x + node.width * 0.5, node.y + node.height),
        CanvasSide::Left => (node.x, node.y + node.height * 0.5),
        CanvasSide::Right => (node.x + node.width, node.y + node.height * 0.5),
    }
}

pub fn compute_best_sides(source: &CanvasNode, target: &CanvasNode) -> (CanvasSide, CanvasSide) {
    let sx = source.x + source.width * 0.5;
    let sy = source.y + source.height * 0.5;
    let tx = target.x + target.width * 0.5;
    let ty = target.y + target.height * 0.5;
    let dx = tx - sx;
    let dy = ty - sy;
    if dx.abs() >= dy.abs() {
        if dx >= 0.0 {
            (CanvasSide::Right, CanvasSide::Left)
        } else {
            (CanvasSide::Left, CanvasSide::Right)
        }
    } else if dy >= 0.0 {
        (CanvasSide::Bottom, CanvasSide::Top)
    } else {
        (CanvasSide::Top, CanvasSide::Bottom)
    }
}

/// Sample control points for a cubic Bezier curve between two canvas node anchors.
pub fn bezier_control_points(
    from: (f32, f32),
    from_side: CanvasSide,
    to: (f32, f32),
    to_side: CanvasSide,
) -> ((f32, f32), (f32, f32)) {
    let dist = ((to.0 - from.0).hypot(to.1 - from.1) * 0.45).clamp(50.0, 180.0);
    let offset = |p: (f32, f32), s: CanvasSide| match s {
        CanvasSide::Top => (p.0, p.1 - dist),
        CanvasSide::Bottom => (p.0, p.1 + dist),
        CanvasSide::Left => (p.0 - dist, p.1),
        CanvasSide::Right => (p.0 + dist, p.1),
    };
    (offset(from, from_side), offset(to, to_side))
}

pub fn starter_canvas_json() -> String {
    let doc = CanvasDocument {
        nodes: vec![
            CanvasNode {
                id: "n-welcome".to_string(),
                node_type: "file".to_string(),
                x: -330.0,
                y: -110.0,
                width: 260.0,
                height: 140.0,
                text: None,
                file: Some("Welcome.md".to_string()),
                url: None,
                label: None,
                color: Some("6".to_string()),
            },
            CanvasNode {
                id: "n-engine".to_string(),
                node_type: "text".to_string(),
                x: 20.0,
                y: -110.0,
                width: 260.0,
                height: 140.0,
                text: Some("Pure Rust Core\n\nvault_core + vault_index (SQLite FTS5) + vault_theme + vault_plugins rendered via eframe/egui.".to_string()),
                file: None,
                url: None,
                label: None,
                color: Some("5".to_string()),
            },
            CanvasNode {
                id: "n-arch".to_string(),
                node_type: "file".to_string(),
                x: 370.0,
                y: -110.0,
                width: 260.0,
                height: 140.0,
                text: None,
                file: Some("Architecture/Search Index.md".to_string()),
                url: None,
                label: None,
                color: Some("4".to_string()),
            },
            CanvasNode {
                id: "n-outliner".to_string(),
                node_type: "file".to_string(),
                x: -140.0,
                y: 120.0,
                width: 260.0,
                height: 130.0,
                text: None,
                file: Some("Outliner Workflows.md".to_string()),
                url: None,
                label: None,
                color: Some("3".to_string()),
            },
        ],
        edges: vec![
            CanvasEdge {
                id: "e-1".to_string(),
                from_node: "n-welcome".to_string(),
                from_side: CanvasSide::Right,
                to_node: "n-engine".to_string(),
                to_side: CanvasSide::Left,
                to_end: Some("arrow".to_string()),
                label: Some("powered by".to_string()),
                color: None,
            },
            CanvasEdge {
                id: "e-2".to_string(),
                from_node: "n-engine".to_string(),
                from_side: CanvasSide::Right,
                to_node: "n-arch".to_string(),
                to_side: CanvasSide::Left,
                to_end: Some("arrow".to_string()),
                label: Some("indexes".to_string()),
                color: None,
            },
            CanvasEdge {
                id: "e-3".to_string(),
                from_node: "n-welcome".to_string(),
                from_side: CanvasSide::Bottom,
                to_node: "n-outliner".to_string(),
                to_side: CanvasSide::Left,
                to_end: Some("arrow".to_string()),
                label: None,
                color: None,
            },
        ],
    };
    serialize_canvas_document(&doc)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_canvas_document_and_anchors() {
        let json = starter_canvas_json();
        let doc = parse_canvas_document(&json);
        assert_eq!(doc.nodes.len(), 4);
        assert_eq!(doc.edges.len(), 3);
        assert_eq!(resolve_canvas_color(Some("6")), Some("#9b72f2"));
        assert_eq!(resolve_canvas_color(Some("#123456")), Some("#123456"));

        let sides = compute_best_sides(&doc.nodes[0], &doc.nodes[1]);
        assert_eq!(sides, (CanvasSide::Right, CanvasSide::Left));
        let anchor = get_node_anchor_point(&doc.nodes[0], CanvasSide::Right);
        assert_eq!(anchor, (-70.0, -40.0));

        let reencoded = serialize_canvas_document(&doc);
        assert_eq!(parse_canvas_document(&reencoded), doc);
    }
}

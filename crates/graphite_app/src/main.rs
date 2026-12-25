mod app;
mod canvas_view;
mod graph_view;
mod markdown_view;
mod theme_ui;

use app::GraphiteApp;
use std::path::PathBuf;

fn main() -> eframe::Result<()> {
    let vault_override = parse_vault_arg();

    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("Graphite")
            .with_inner_size([1400.0, 880.0])
            .with_min_inner_size([900.0, 580.0]),
        ..Default::default()
    };

    eframe::run_native(
        "Graphite",
        options,
        Box::new(move |cc| Ok(Box::new(GraphiteApp::new(cc, vault_override.clone())))),
    )
}

fn parse_vault_arg() -> Option<PathBuf> {
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--vault" {
            return args.next().map(PathBuf::from);
        }
        if let Some(rest) = arg.strip_prefix("--vault=") {
            return Some(PathBuf::from(rest));
        }
    }
    None
}

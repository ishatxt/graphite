#!/bin/sh
set -eu

REPO="ishatxt/graphite"
RELEASES_URL="https://github.com/${REPO}/releases/latest"
INSTALL_DIR="${HOME}/.local/bin"
BIN_NAME="graphite"

# ANSI styling (Obsidian purple) when attached to a TTY
if [ -t 1 ]; then
  PURPLE="$(printf '\033[1;38;2;168;130;255m')"
  VIOLET="$(printf '\033[38;2;124;58;237m')"
  DIM="$(printf '\033[2m')"
  BOLD="$(printf '\033[1m')"
  RED="$(printf '\033[1;31m')"
  GREEN="$(printf '\033[1;32m')"
  RESET="$(printf '\033[0m')"
else
  PURPLE=""
  VIOLET=""
  DIM=""
  BOLD=""
  RED=""
  GREEN=""
  RESET=""
fi

printf "\n"
printf "%s  ⬡ Graphite%s %s— Pure Rust Knowledge Base Installer%s\n" "$PURPLE" "$RESET" "$DIM" "$RESET"
printf "%s  ──────────────────────────────────────────────────%s\n" "$VIOLET" "$RESET"

# Verify required commands
for cmd in curl tar; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    printf "%sError:%s '%s' is required to install Graphite.\n" "$RED" "$RESET" "$cmd" >&2
    exit 1
  fi
done

OS="$(uname -s)"
ARCH="$(uname -m)"

case "${OS}:${ARCH}" in
  Linux:x86_64 | Linux:amd64)
    ARCHIVE="graphite-linux-x86_64.tar.gz"
    PLATFORM_LABEL="Linux (x86_64)"
    ;;
  Darwin:arm64 | Darwin:aarch64)
    ARCHIVE="graphite-macos-aarch64.tar.gz"
    PLATFORM_LABEL="macOS (Apple Silicon / aarch64)"
    ;;
  *)
    printf "%sUnsupported platform:%s %s (%s)\n" "$RED" "$RESET" "$OS" "$ARCH" >&2
    printf "Download binaries or build from source at: %s\n" "$RELEASES_URL" >&2
    exit 1
    ;;
esac

DOWNLOAD_URL="${RELEASES_URL}/download/${ARCHIVE}"
TMPDIR="$(mktemp -d)"
trap 'rm -rf "$TMPDIR"' EXIT INT TERM

printf "  Platform : %s%s%s\n" "$BOLD" "$PLATFORM_LABEL" "$RESET"
printf "  Archive  : %s%s%s\n" "$DIM" "$ARCHIVE" "$RESET"
printf "  Target   : %s%s/%s%s\n\n" "$DIM" "$INSTALL_DIR" "$BIN_NAME" "$RESET"

printf "  Downloading from GitHub Releases...\n"
if ! curl -fsSL "$DOWNLOAD_URL" -o "${TMPDIR}/${ARCHIVE}"; then
  printf "\n%sDownload failed.%s No published release asset was found at:\n" "$RED" "$RESET" >&2
  printf "  %s\n\n" "$DOWNLOAD_URL" >&2
  printf "Check available releases or build from source:\n" >&2
  printf "  %s\n" "$RELEASES_URL" >&2
  exit 1
fi

printf "  Extracting archive...\n"
tar -xzf "${TMPDIR}/${ARCHIVE}" -C "$TMPDIR"

if [ -f "${TMPDIR}/graphite" ]; then
  EXTRACTED_BIN="${TMPDIR}/graphite"
elif [ -f "${TMPDIR}/graphite_app" ]; then
  EXTRACTED_BIN="${TMPDIR}/graphite_app"
else
  printf "%sError:%s Expected binary not found inside %s.\n" "$RED" "$RESET" "$ARCHIVE" >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR"
cp "$EXTRACTED_BIN" "${INSTALL_DIR}/${BIN_NAME}"
chmod +x "${INSTALL_DIR}/${BIN_NAME}"

printf "\n%s  ✓ Graphite installed successfully!%s\n" "$GREEN" "$RESET"
printf "    Run %s%s%s to launch Graphite.\n" "$BOLD" "$BIN_NAME" "$RESET"

case ":${PATH}:" in
  *":${INSTALL_DIR}:"*)
    ;;
  *)
    printf "\n%s  Note:%s %s is not currently in your PATH.\n" "$PURPLE" "$RESET" "$INSTALL_DIR"
    printf "  Add this line to your shell profile (~/.bashrc, ~/.zshrc, or ~/.profile):\n\n"
    printf "    %sexport PATH=\"\$HOME/.local/bin:\$PATH\"%s\n" "$BOLD" "$RESET"
    ;;
esac

printf "\n"

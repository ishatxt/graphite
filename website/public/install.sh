#!/bin/sh
set -eu

REPO="ishatxt/graphite"
RELEASES_URL="https://github.com/${REPO}/releases/latest"
INSTALL_DIR="${HOME}/.local/bin"
BIN_NAME="graphite"
BIN_PATH="${INSTALL_DIR}/${BIN_NAME}"

APPS_DIR="${HOME}/.local/share/applications"
ICON_DIR="${HOME}/.local/share/icons/hicolor/scalable/apps"
ICON_PATH="${ICON_DIR}/graphite.svg"
DESKTOP_FILE="${APPS_DIR}/graphite.desktop"
USER_DESKTOP_DIR="${HOME}/Desktop"
USER_DESKTOP_FILE="${USER_DESKTOP_DIR}/graphite.desktop"

# Purple-to-Blue truecolor ANSI palette
if [ -t 1 ] || [ -e /dev/tty ]; then
  C1="$(printf '\033[1;38;2;196;161;255m')" # Soft Lavender
  C2="$(printf '\033[1;38;2;168;130;255m')" # Obsidian Purple (#a882ff)
  C3="$(printf '\033[1;38;2;124;58;237m')"  # Deep Violet (#7c3aed)
  C4="$(printf '\033[1;38;2;99;102;241m')"  # Indigo (#6366f1)
  C5="$(printf '\033[1;38;2;56;189;248m')"  # Electric Blue (#38bdf8)
  WHITE="$(printf '\033[1;38;2;220;221;222m')"
  DIM="$(printf '\033[2m')"
  RED="$(printf '\033[1;38;2;248;113;113m')"
  GREEN="$(printf '\033[1;38;2;74;222;128m')"
  RESET="$(printf '\033[0m')"
else
  C1=""; C2=""; C3=""; C4=""; C5=""; WHITE=""; DIM=""; RED=""; GREEN=""; RESET=""
fi

TMPDIR=""
cleanup() {
  printf "\033[?25h%s" "$RESET" 2>/dev/null || true
  if [ -n "$TMPDIR" ] && [ -d "$TMPDIR" ]; then
    rm -rf "$TMPDIR"
  fi
}
trap cleanup EXIT INT TERM

# Animated Graphite Hexagon ASCII Logo (matches your SVG)
show_banner() {
  clear 2>/dev/null || printf "\n"
  printf "\033[?25l" 2>/dev/null || true
  printf "\n"
  printf "  %s        ╱╲        %s\n" "$C1" "$RESET"; sleep 0.03
  printf "  %s      ╱  │  ╲     %s  %s█▀▀ █▀█ ▄▀█ █▀█ █ █ █ ▀█▀ █▀▀%s\n" "$C2" "$RESET" "$C1" "$RESET"; sleep 0.03
  printf "  %s    ╱    │    ╲   %s  %s█▄█ █▀▄ █▀█ █▀▀ █▀█ █  █  ██▄%s\n" "$C2" "$RESET" "$C2" "$RESET"; sleep 0.03
  printf "  %s   │ ╲   │   ╱ │  %s  %sPure Rust Knowledge Base%s\n" "$C3" "$RESET" "$C5" "$RESET"; sleep 0.03
  printf "  %s   │   ╲ %s●%s ╱   │  %s  %s───────────────────────────────%s\n" "$C3" "$C1" "$C3" "$RESET" "$C4" "$RESET"; sleep 0.03
  printf "  %s   │     │     │  %s  %sRepo:%s github.com/%s\n" "$C4" "$RESET" "$DIM" "$RESET" "$REPO"; sleep 0.03
  printf "  %s    ╲    │    ╱   %s\n" "$C4" "$RESET"; sleep 0.02
  printf "  %s      ╲  │  ╱     %s\n" "$C5" "$RESET"; sleep 0.02
  printf "  %s        ╲╱        %s\n\n" "$C5" "$RESET"
  printf "\033[?25h" 2>/dev/null || true
}

# Purple-Blue animated progress bar + spinner while a command runs
run_animated() {
  label="$1"
  shift

  printf "\033[?25l" 2>/dev/null || true
  "$@" >/dev/null 2>&1 &
  cmd_pid=$!

  step=0
  while kill -0 "$cmd_pid" 2>/dev/null; do
    case $((step % 10)) in
      0) sp="⠋"; bar="${C2}━━${C3}━━${C4}━━${C5}──${DIM}────────" ;;
      1) sp="⠙"; bar="${DIM}──${C2}━━${C3}━━${C4}━━${C5}──${DIM}──────" ;;
      2) sp="⠹"; bar="${DIM}────${C2}━━${C3}━━${C4}━━${C5}──${DIM}────" ;;
      3) sp="⠸"; bar="${DIM}──────${C2}━━${C3}━━${C4}━━${C5}──${DIM}──" ;;
      4) sp="⠼"; bar="${DIM}────────${C2}━━${C3}━━${C4}━━${C5}──" ;;
      5) sp="⠴"; bar="${DIM}──────${C5}──${C4}━━${C3}━━${C2}━━${DIM}──" ;;
      6) sp="⠦"; bar="${DIM}────${C5}──${C4}━━${C3}━━${C2}━━${DIM}────" ;;
      7) sp="⠧"; bar="${DIM}──${C5}──${C4}━━${C3}━━${C2}━━${DIM}──────" ;;
      8) sp="⠇"; bar="${C5}──${C4}━━${C3}━━${C2}━━${DIM}────────" ;;
      9) sp="⠏"; bar="${C2}━━${C3}━━${C4}━━${C5}━━${DIM}────────" ;;
    esac
    printf "\r  %s%s%s %s%-30s%s [%s%s]" "$C2" "$sp" "$RESET" "$WHITE" "$label" "$RESET" "$bar" "$RESET"
    step=$((step + 1))
    sleep 0.08
  done

  set +e
  wait "$cmd_pid"
  status=$?
  set -e

  printf "\033[?25h" 2>/dev/null || true
  if [ "$status" -eq 0 ]; then
    printf "\r  %s✓%s %s%-30s%s [%s━━━━━━━━━━━━━━━━%s]\n" "$GREEN" "$RESET" "$WHITE" "$label" "$RESET" "$C5" "$RESET"
  else
    printf "\r  %s✗%s %s%-30s%s [%sFAILED%s]          \n" "$RED" "$RESET" "$WHITE" "$label" "$RESET" "$RED" "$RESET"
  fi
  return "$status"
}

detect_platform() {
  OS="$(uname -s)"
  ARCH="$(uname -m)"
  case "${OS}:${ARCH}" in
    Linux:x86_64 | Linux:amd64)
      ARCHIVE="graphite-linux-x86_64.tar.gz"
      PLATFORM_LABEL="Linux (x86_64)"
      ;;
    Darwin:arm64 | Darwin:aarch64)
      ARCHIVE="graphite-macos-aarch64.tar.gz"
      PLATFORM_LABEL="macOS (Apple Silicon)"
      ;;
    *)
      printf "\n  %sUnsupported platform:%s %s (%s)\n" "$RED" "$RESET" "$OS" "$ARCH" >&2
      printf "  Check releases: %s\n\n" "$RELEASES_URL" >&2
      return 1
      ;;
  esac
  DOWNLOAD_URL="${RELEASES_URL}/download/${ARCHIVE}"
}

check_deps() {
  for cmd in curl tar; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
      printf "\n  %sError:%s '%s' is required.\n\n" "$RED" "$RESET" "$cmd" >&2
      return 1
    fi
  done
}

install_desktop_entries() {
  [ "$(uname -s)" = "Linux" ] || return 0

  mkdir -p "$APPS_DIR" "$ICON_DIR"

  cat > "$ICON_PATH" <<'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <rect
    x="1"
    y="1"
    width="30"
    height="30"
    rx="7"
    fill="#1e1e1e"
    stroke="#333333"
    stroke-width="1.2"
  />
  <path
    d="M16 6L24.5 11V21L16 26L7.5 21V11L16 6Z"
    stroke="#a882ff"
    stroke-width="1.5"
    stroke-linejoin="round"
  />
  <path
    d="M16 6V16M16 16L24.5 11M16 16L7.5 11M16 16V26"
    stroke="#7c3aed"
    stroke-width="1.25"
    stroke-opacity="0.8"
  />
  <circle cx="16" cy="16" r="2.2" fill="#a882ff" />
</svg>
EOF

  cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=Graphite
GenericName=Knowledge Base
Comment=Local-first Markdown knowledge base forged in pure Rust
Exec=${BIN_PATH}
Icon=${ICON_PATH}
Terminal=false
Categories=Office;Utility;TextEditor;
Keywords=markdown;notes;obsidian;vault;knowledge;graphite;
StartupNotify=true
StartupWMClass=graphite
EOF
  chmod 644 "$DESKTOP_FILE"

  # Add shortcut to Desktop if ~/Desktop exists
  if [ -d "$USER_DESKTOP_DIR" ]; then
    cp "$DESKTOP_FILE" "$USER_DESKTOP_FILE"
    chmod +x "$USER_DESKTOP_FILE"
    if command -v gio >/dev/null 2>&1; then
      gio set "$USER_DESKTOP_FILE" metadata::trusted true >/dev/null 2>&1 || true
    fi
  fi

  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
  command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "${HOME}/.local/share/icons/hicolor" >/dev/null 2>&1 || true
}

ensure_path_configured() {
  case ":${PATH}:" in
    *":${INSTALL_DIR}:"*) return 0 ;;
  esac

  PATH_LINE='export PATH="$HOME/.local/bin:$PATH"'
  ADDED_TO=""
  for rc in "${HOME}/.bashrc" "${HOME}/.zshrc" "${HOME}/.profile"; do
    if [ -f "$rc" ]; then
      if ! grep -F '.local/bin' "$rc" >/dev/null 2>&1; then
        printf "\n# Added by Graphite installer\n%s\n" "$PATH_LINE" >> "$rc"
        ADDED_TO="${ADDED_TO} $(basename "$rc")"
      fi
    fi
  done

  if [ -n "$ADDED_TO" ]; then
    printf "  %sNote:%s Added ~/.local/bin to:%s%s%s\n" "$C5" "$RESET" "$WHITE" "$ADDED_TO" "$RESET"
    printf "  %sRestart your terminal (or run: export PATH=\"\$HOME/.local/bin:\$PATH\") to use 'graphite'.%s\n" "$DIM" "$RESET"
  fi
}

do_install_or_update() {
  mode="$1"
  check_deps || return 1
  detect_platform || return 1

  printf "\n  %sMode     :%s %s\n" "$DIM" "$RESET" "$mode"
  printf "  %sPlatform :%s %s%s%s\n" "$DIM" "$RESET" "$WHITE" "$PLATFORM_LABEL" "$RESET"
  printf "  %sTarget   :%s %s\n\n" "$DIM" "$RESET" "$BIN_PATH"

  TMPDIR="$(mktemp -d)"

  if ! run_animated "Downloading Graphite..." curl -fsSL "$DOWNLOAD_URL" -o "${TMPDIR}/${ARCHIVE}"; then
    printf "\n  %sDownload failed.%s No release asset found at:\n  %s\n\n" "$RED" "$RESET" "$DOWNLOAD_URL" >&2
    return 1
  fi

  if ! run_animated "Extracting archive..." tar -xzf "${TMPDIR}/${ARCHIVE}" -C "$TMPDIR"; then
    return 1
  fi

  if [ -f "${TMPDIR}/graphite" ]; then
    EXTRACTED_BIN="${TMPDIR}/graphite"
  elif [ -f "${TMPDIR}/graphite_app" ]; then
    EXTRACTED_BIN="${TMPDIR}/graphite_app"
  else
    printf "\n  %sError:%s Binary not found inside %s.\n\n" "$RED" "$RESET" "$ARCHIVE" >&2
    return 1
  fi

  install_bin_step() {
    mkdir -p "$INSTALL_DIR"
    cp "$EXTRACTED_BIN" "$BIN_PATH"
    chmod +x "$BIN_PATH"
    sleep 0.25
  }
  run_animated "Installing CLI binary..." install_bin_step

  if [ "$(uname -s)" = "Linux" ]; then
    desktop_step() {
      install_desktop_entries
      sleep 0.25
    }
    run_animated "Adding App Search & Desktop..." desktop_step
  fi

  rm -rf "$TMPDIR"
  TMPDIR=""

  printf "\n  %s✓ Graphite %s successfully!%s\n" "$GREEN" "$mode" "$RESET"
  printf "    %s• Terminal :%s Run %sgraphite%s anytime\n" "$C2" "$RESET" "$WHITE" "$RESET"
  if [ "$(uname -s)" = "Linux" ]; then
    printf "    %s• Launcher :%s Search %sGraphite%s in Applications or check your Desktop\n" "$C5" "$RESET" "$WHITE" "$RESET"
  fi
  ensure_path_configured
  printf "\n"
}

do_uninstall() {
  printf "\n"
  remove_step() {
    rm -f "$BIN_PATH" "$DESKTOP_FILE" "$ICON_PATH" "$USER_DESKTOP_FILE"
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
    sleep 0.3
  }
  run_animated "Removing Graphite & shortcuts..." remove_step
  printf "\n  %s✓ Graphite has been completely uninstalled.%s\n\n" "$GREEN" "$RESET"
}

# Interactive Menu
show_banner

if [ -x "$BIN_PATH" ]; then
  printf "  %sStatus:%s %sInstalled%s (%s)\n\n" "$DIM" "$RESET" "$GREEN" "$RESET" "$BIN_PATH"
else
  printf "  %sStatus:%s %sNot installed%s\n\n" "$DIM" "$RESET" "$C5" "$RESET"
fi

printf "  %s[1]%s %sInstall Graphite%s   %s(CLI + App Search + Desktop)%s\n" "$C2" "$RESET" "$WHITE" "$RESET" "$DIM" "$RESET"
printf "  %s[2]%s %sUpdate Graphite%s    %s(Fetch latest release)%s\n" "$C3" "$RESET" "$WHITE" "$RESET" "$DIM" "$RESET"
printf "  %s[3]%s %sUninstall Graphite%s %s(Remove binary & shortcuts)%s\n" "$C4" "$RESET" "$WHITE" "$RESET" "$DIM" "$RESET"
printf "  %s[4]%s %sClose%s\n\n" "$C5" "$RESET" "$WHITE" "$RESET"

printf "  %sSelect an option [1-4]:%s " "$C2" "$RESET"
if [ -r /dev/tty ]; then
  read -r choice < /dev/tty
else
  read -r choice
fi

case "$choice" in
  1) do_install_or_update "installed" ;;
  2) do_install_or_update "updated" ;;
  3) do_uninstall ;;
  4 | q | Q | "")
    printf "\n  %sClosed.%s\n\n" "$DIM" "$RESET"
    exit 0
    ;;
  *)
    printf "\n  %sInvalid option:%s '%s'. Please run again and choose 1-4.\n\n" "$RED" "$RESET" "$choice" >&2
    exit 1
    ;;
esac

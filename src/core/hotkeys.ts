import type { HotkeyBinding } from '../types/graphite';

export function formatKeyEvent(e: KeyboardEvent): string | null {
  const key = e.key;
  if (['Control', 'Meta', 'Shift', 'Alt'].includes(key)) return null;

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Mod');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  const normalizedKey = key.length === 1 ? key.toUpperCase() : key;
  parts.push(normalizedKey);
  return parts.join('+');
}

export function eventMatchesHotkey(e: KeyboardEvent, combo?: string): boolean {
  if (!combo) return false;
  const formatted = formatKeyEvent(e);
  if (!formatted) return false;
  return formatted.toLowerCase() === combo.toLowerCase();
}

export function getEffectiveHotkey(
  commandId: string,
  defaultHotkey: string | undefined,
  overrides: HotkeyBinding[]
): string | undefined {
  const found = overrides.find((h) => h.commandId === commandId);
  if (found) return found.keys || undefined;
  return defaultHotkey;
}

export function findHotkeyConflicts(
  bindings: Array<{ commandId: string; keys?: string }>
): Map<string, string[]> {
  const byCombo = new Map<string, string[]>();
  for (const b of bindings) {
    if (!b.keys) continue;
    const norm = b.keys.toLowerCase();
    const list = byCombo.get(norm) ?? [];
    list.push(b.commandId);
    byCombo.set(norm, list);
  }
  const conflicts = new Map<string, string[]>();
  for (const [combo, ids] of byCombo) {
    if (ids.length > 1) {
      conflicts.set(combo, ids);
    }
  }
  return conflicts;
}

export function prettyHotkey(combo?: string): string {
  if (!combo) return '';
  return combo
    .replace('Mod', 'Ctrl')
    .replace('ArrowLeft', '←')
    .replace('ArrowRight', '→')
    .replace('ArrowUp', '↑')
    .replace('ArrowDown', '↓');
}

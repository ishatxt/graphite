import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { extractFrontmatter, serializeFrontmatter } from '../core/parser';

interface PropertiesPanelProps {
  content: string;
  onChange: (nextContent: string) => void;
}

type PropType = 'text' | 'list' | 'number' | 'checkbox' | 'date';

function inferType(key: string, value: unknown): PropType {
  if (typeof value === 'boolean') return 'checkbox';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value)) return 'list';
  if (key.toLowerCase().includes('date') && typeof value === 'string') return 'date';
  return 'text';
}

export function PropertiesPanel({ content, onChange }: PropertiesPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [adding, setAdding] = useState(false);

  const { properties, body } = extractFrontmatter(content);
  const entries = Object.entries(properties);

  const updateProps = (next: Record<string, unknown>) => {
    onChange(serializeFrontmatter(next, body));
  };

  const handleAddProperty = () => {
    const clean = newKey.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!clean) return;
    if (!(clean in properties)) {
      updateProps({ ...properties, [clean]: '' });
    }
    setNewKey('');
    setAdding(false);
  };

  const handleRemove = (key: string) => {
    const next = { ...properties };
    delete next[key];
    updateProps(next);
  };

  const handleValueChange = (key: string, raw: unknown) => {
    updateProps({ ...properties, [key]: raw });
  };

  if (entries.length === 0 && !adding) {
    return (
      <div className="mb-3 flex items-center">
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] text-[var(--text-faint)] transition-colors hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-muted)]"
        >
          <Plus size={12} />
          Add property
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Note properties"
      className="mb-4 rounded-md border border-[var(--background-modifier-border)] bg-[var(--background-primary-alt)] px-3 py-2"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-normal)]"
        >
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <span>Properties</span>
          <span className="font-mono text-[11px] tabular-nums text-[var(--text-faint)]">
            · {entries.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            setCollapsed(false);
            setAdding(true);
          }}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-normal)]"
        >
          <Plus size={12} />
          Add
        </button>
      </div>

      {!collapsed && (
        <div className="mt-2 space-y-1.5">
          {entries.map(([key, value]) => {
            const type = inferType(key, value);
            return (
              <div
                key={key}
                className="group flex items-center gap-2 text-[12.5px]"
              >
                <label
                  htmlFor={`prop-${key}`}
                  className="w-28 shrink-0 truncate font-mono text-[11.5px] text-[var(--text-muted)]"
                  title={key}
                >
                  {key}
                </label>
                <div className="min-w-0 flex-1">
                  {type === 'checkbox' ? (
                    <input
                      id={`prop-${key}`}
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(e) => handleValueChange(key, e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--interactive-accent)]"
                    />
                  ) : type === 'number' ? (
                    <input
                      id={`prop-${key}`}
                      type="number"
                      value={String(value ?? '')}
                      onChange={(e) => handleValueChange(key, Number(e.target.value))}
                      className="w-full rounded bg-transparent px-1.5 py-0.5 font-mono text-[12px] tabular-nums text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)] focus:bg-[var(--background-modifier-form-field)] focus:outline-none"
                    />
                  ) : type === 'date' ? (
                    <input
                      id={`prop-${key}`}
                      type="date"
                      value={String(value ?? '')}
                      onChange={(e) => handleValueChange(key, e.target.value)}
                      className="rounded bg-transparent px-1.5 py-0.5 font-mono text-[12px] text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)] focus:bg-[var(--background-modifier-form-field)] focus:outline-none"
                    />
                  ) : type === 'list' ? (
                    <input
                      id={`prop-${key}`}
                      type="text"
                      value={(value as unknown[]).map(String).join(', ')}
                      onChange={(e) =>
                        handleValueChange(
                          key,
                          e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                        )
                      }
                      placeholder="comma-separated values"
                      className="w-full rounded bg-transparent px-1.5 py-0.5 text-[12.5px] text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)] focus:bg-[var(--background-modifier-form-field)] focus:outline-none"
                    />
                  ) : (
                    <input
                      id={`prop-${key}`}
                      type="text"
                      value={String(value ?? '')}
                      onChange={(e) => handleValueChange(key, e.target.value)}
                      className="w-full rounded bg-transparent px-1.5 py-0.5 text-[12.5px] text-[var(--text-normal)] hover:bg-[var(--background-modifier-hover)] focus:bg-[var(--background-modifier-form-field)] focus:outline-none"
                    />
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Remove property ${key}`}
                  onClick={() => handleRemove(key)}
                  className="opacity-0 transition-opacity group-hover:opacity-100 rounded p-1 text-[var(--text-faint)] hover:bg-[var(--background-modifier-hover)] hover:text-[var(--text-error)]"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            );
          })}

          {adding && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddProperty();
              }}
              className="flex items-center gap-2 pt-1"
            >
              <input
                type="text"
                autoFocus
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                onBlur={() => {
                  if (!newKey.trim()) setAdding(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setNewKey('');
                    setAdding(false);
                  }
                }}
                placeholder="property_name"
                aria-label="New property key"
                className="w-40 rounded border border-[var(--background-modifier-border)] bg-[var(--background-modifier-form-field)] px-2 py-1 font-mono text-[12px] text-[var(--text-normal)] focus:border-[var(--interactive-accent)] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded bg-[var(--interactive-accent)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-on-accent)] hover:bg-[var(--interactive-accent-hover)]"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewKey('');
                  setAdding(false);
                }}
                className="rounded px-2 py-1 text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--background-modifier-hover)]"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

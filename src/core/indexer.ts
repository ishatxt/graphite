import type {
  BacklinkOccurrence,
  ParsedNote,
  SearchQueryOptions,
  SearchResultItem,
  TagTreeNode,
  VaultFile,
} from '../types/graphite';
import { escapeRegExp, getTitleFromPath, isCanvasPath, parseNote } from './parser';

export interface VaultIndex {
  filesByPath: Map<string, VaultFile>;
  notesByPath: Map<string, ParsedNote>;
  aliasToPath: Map<string, string>; // lowercased title/alias/path -> canonical path
  outgoingByPath: Map<string, string[]>; // canonical target paths
  incomingByPath: Map<string, BacklinkOccurrence[]>;
  tagTree: TagTreeNode[];
  tagMap: Map<string, Set<string>>;
  blockIndex: Map<string, { path: string; line: number; text: string }>;
}

export function resolveNoteTarget(
  target: string,
  filesByPath: Map<string, VaultFile>,
  aliasToPath: Map<string, string>
): string | null {
  const clean = target.trim();
  if (!clean) return null;

  if (filesByPath.has(clean)) return clean;
  if (filesByPath.has(`${clean}.md`)) return `${clean}.md`;
  if (filesByPath.has(`${clean}.canvas`)) return `${clean}.canvas`;

  const lower = clean.toLowerCase();
  const byAlias = aliasToPath.get(lower);
  if (byAlias) return byAlias;

  const baseLower = getTitleFromPath(clean).toLowerCase();
  return aliasToPath.get(baseLower) ?? null;
}

export function buildVaultIndex(files: VaultFile[]): VaultIndex {
  const filesByPath = new Map<string, VaultFile>();
  const notesByPath = new Map<string, ParsedNote>();
  const aliasToPath = new Map<string, string>();
  const outgoingByPath = new Map<string, string[]>();
  const incomingByPath = new Map<string, BacklinkOccurrence[]>();
  const tagMap = new Map<string, Set<string>>();
  const tagOccurrences = new Map<string, number>();
  const blockIndex = new Map<string, { path: string; line: number; text: string }>();

  for (const file of files) {
    filesByPath.set(file.path, file);
    const baseTitle = getTitleFromPath(file.path).toLowerCase();
    aliasToPath.set(file.path.toLowerCase(), file.path);
    aliasToPath.set(file.path.replace(/\.(md|canvas)$/i, '').toLowerCase(), file.path);
    if (!aliasToPath.has(baseTitle)) {
      aliasToPath.set(baseTitle, file.path);
    }

    if (!isCanvasPath(file.path)) {
      const parsed = parseNote(file.path, file.content);
      notesByPath.set(file.path, parsed);
      for (const alias of parsed.aliases) {
        const key = alias.toLowerCase();
        if (!aliasToPath.has(key)) {
          aliasToPath.set(key, file.path);
        }
      }
      for (const tagEntry of parsed.tags) {
        const normalized = tagEntry.tag;
        if (!tagMap.has(normalized)) {
          tagMap.set(normalized, new Set());
        }
        tagMap.get(normalized)!.add(file.path);
        tagOccurrences.set(normalized, (tagOccurrences.get(normalized) ?? 0) + 1);
      }
      for (const def of parsed.blockDefs) {
        blockIndex.set(def.id, { path: file.path, line: def.line, text: def.text });
      }
    }
  }

  for (const [sourcePath, parsed] of notesByPath) {
    const file = filesByPath.get(sourcePath)!;
    const lines = file.content.split(/\r?\n/);
    const outSet = new Set<string>();

    const allRefs = [...parsed.links, ...parsed.embeds];
    for (const link of allRefs) {
      if (!link.target) continue;
      const targetPath = resolveNoteTarget(link.target, filesByPath, aliasToPath);
      if (!targetPath) continue;
      outSet.add(targetPath);

      if (!incomingByPath.has(targetPath)) {
        incomingByPath.set(targetPath, []);
      }
      const lineText = lines[link.line - 1] ?? '';
      incomingByPath.get(targetPath)!.push({
        sourcePath,
        sourceTitle: parsed.title,
        line: link.line,
        context: lineText.trim(),
        from: link.from,
        to: link.to,
        targetText: link.raw,
        linked: true,
      });
    }

    outgoingByPath.set(sourcePath, Array.from(outSet));
  }

  const tagTree = buildTagTree(tagMap, tagOccurrences);

  return {
    filesByPath,
    notesByPath,
    aliasToPath,
    outgoingByPath,
    incomingByPath,
    tagTree,
    tagMap,
    blockIndex,
  };
}

function buildTagTree(
  tagMap: Map<string, Set<string>>,
  tagOccurrences: Map<string, number>
): TagTreeNode[] {
  const rootMap = new Map<string, TagTreeNode>();

  const ensureNode = (fullPath: string): TagTreeNode => {
    const parts = fullPath.split('/');
    let currentPath = '';
    let parentChildren = rootMap;
    let node!: TagTreeNode;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      let existing = parentChildren.get(part);
      if (!existing) {
        existing = {
          name: part,
          fullPath: currentPath,
          noteCount: 0,
          occurrenceCount: 0,
          notes: [],
          children: [],
        };
        parentChildren.set(part, existing);
      }
      node = existing;
      const nextMap = new Map<string, TagTreeNode>();
      for (const child of existing.children) {
        nextMap.set(child.name, child);
      }
      if (i < parts.length - 1) {
        // Track nested children directly via helper object
        const tempTarget = existing;
        parentChildren = new Proxy(nextMap, {
          set(target, prop, value) {
            return Reflect.set(target, prop, value);
          },
          get(target, prop) {
            if (prop === 'set') {
              return (k: string, v: TagTreeNode) => {
                target.set(k, v);
                if (!tempTarget.children.some((c) => c.name === k)) {
                  tempTarget.children.push(v);
                }
                return target;
              };
            }
            const val = Reflect.get(target, prop);
            return typeof val === 'function' ? val.bind(target) : val;
          },
        });
      }
    }
    return node;
  };

  for (const [fullTag, noteSet] of tagMap) {
    const node = ensureNode(fullTag);
    node.notes = Array.from(noteSet);
    node.noteCount = noteSet.size;
    node.occurrenceCount = tagOccurrences.get(fullTag) ?? 0;
  }

  const sortTree = (nodes: TagTreeNode[]): TagTreeNode[] => {
    nodes.sort((a, b) => a.name.localeCompare(b.name));
    for (const n of nodes) {
      sortTree(n.children);
    }
    return nodes;
  };

  return sortTree(Array.from(rootMap.values()));
}

export function findUnlinkedMentions(
  targetPath: string,
  index: VaultIndex
): BacklinkOccurrence[] {
  const targetNote = index.notesByPath.get(targetPath);
  const targetTitle = targetNote?.title ?? getTitleFromPath(targetPath);
  const terms = [targetTitle, ...(targetNote?.aliases ?? [])].filter((t) => t.length >= 3);
  if (terms.length === 0) return [];

  const termPattern = new RegExp(`\\b(${terms.map(escapeRegExp).join('|')})\\b`, 'gi');
  const results: BacklinkOccurrence[] = [];

  for (const [sourcePath, file] of index.filesByPath) {
    if (sourcePath === targetPath || isCanvasPath(sourcePath)) continue;
    const lines = file.content.split(/\r?\n/);
    let inFence = false;
    let offset = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineStart = offset;
      offset += line.length + 1;

      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (inFence || line.startsWith('#')) continue;

      // Mask existing wikilinks and inline code so we never flag already-linked text
      const masked = line
        .replace(/!?\[\[[^\]]+\]\]/g, (m) => ' '.repeat(m.length))
        .replace(/`[^`]*`/g, (m) => ' '.repeat(m.length));

      termPattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = termPattern.exec(masked)) !== null) {
        results.push({
          sourcePath,
          sourceTitle: getTitleFromPath(sourcePath),
          line: i + 1,
          context: line.trim(),
          from: lineStart + match.index,
          to: lineStart + match.index + match[0].length,
          targetText: line.slice(match.index, match.index + match[0].length),
          linked: false,
        });
      }
    }
  }

  return results;
}

export function rewriteLinksOnRename(
  content: string,
  oldPath: string,
  newPath: string
): string {
  const oldTitle = getTitleFromPath(oldPath);
  const newTitle = getTitleFromPath(newPath);
  const oldWithoutExt = oldPath.replace(/\.(md|canvas)$/i, '');
  const newWithoutExt = newPath.replace(/\.(md|canvas)$/i, '');

  return content.replace(/(!?\[\[)([^\[\]\n]+)(\]\])/g, (full, open, inner, close) => {
    const pipeIdx = inner.indexOf('|');
    const targetAndFrag = pipeIdx === -1 ? inner : inner.slice(0, pipeIdx);
    const aliasPart = pipeIdx === -1 ? '' : inner.slice(pipeIdx);

    const hashIdx = targetAndFrag.indexOf('#');
    const target = (hashIdx === -1 ? targetAndFrag : targetAndFrag.slice(0, hashIdx)).trim();
    const fragPart = hashIdx === -1 ? '' : targetAndFrag.slice(hashIdx);

    const lowerTarget = target.toLowerCase();
    if (lowerTarget === oldTitle.toLowerCase()) {
      return `${open}${newTitle}${fragPart}${aliasPart}${close}`;
    }
    if (lowerTarget === oldWithoutExt.toLowerCase() || lowerTarget === oldPath.toLowerCase()) {
      return `${open}${newWithoutExt}${fragPart}${aliasPart}${close}`;
    }
    return full;
  });
}

export function searchVault(files: VaultFile[], options: SearchQueryOptions): SearchResultItem[] {
  const q = options.query.trim();
  const pathFilter = options.pathFilter.trim().toLowerCase();
  const tagFilter = options.tagFilter.trim().replace(/^#/, '').toLowerCase();

  let regex: RegExp | null = null;
  if (q) {
    try {
      regex = options.useRegex
        ? new RegExp(q, options.caseSensitive ? 'g' : 'gi')
        : new RegExp(escapeRegExp(q), options.caseSensitive ? 'g' : 'gi');
    } catch {
      return [];
    }
  }

  const results: SearchResultItem[] = [];

  for (const file of files) {
    if (pathFilter && !file.path.toLowerCase().includes(pathFilter)) {
      continue;
    }

    if (tagFilter) {
      const parsed = parseNote(file.path, file.content);
      const hasTag = parsed.tags.some(
        (t) =>
          t.tag.toLowerCase() === tagFilter ||
          t.tag.toLowerCase().startsWith(`${tagFilter}/`)
      );
      if (!hasTag) continue;
    }

    if (!regex) {
      results.push({
        path: file.path,
        title: getTitleFromPath(file.path),
        matches: [],
      });
      continue;
    }

    const lines = file.content.split(/\r?\n/);
    const matches: SearchResultItem['matches'] = [];

    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      regex.lastIndex = 0;
      const m = regex.exec(lineText);
      if (m) {
        matches.push({
          line: i + 1,
          lineText,
          matchStart: m.index,
          matchEnd: m.index + m[0].length,
        });
      }
      if (matches.length >= 25) break;
    }

    if (matches.length > 0 || file.path.toLowerCase().includes(q.toLowerCase())) {
      results.push({
        path: file.path,
        title: getTitleFromPath(file.path),
        matches,
      });
    }
  }

  return results;
}

export function fuzzyScore(query: string, candidate: string): number {
  const q = query.trim().toLowerCase();
  const c = candidate.toLowerCase();
  if (!q) return 1;
  if (c === q) return 1000;
  if (c.startsWith(q)) return 600 - (c.length - q.length);
  const idx = c.indexOf(q);
  if (idx !== -1) return 400 - idx;

  let qi = 0;
  let score = 0;
  let consecutive = 0;
  for (let ci = 0; ci < c.length && qi < q.length; ci++) {
    if (c[ci] === q[qi]) {
      score += 10 + consecutive * 6;
      consecutive++;
      qi++;
    } else {
      consecutive = 0;
    }
  }
  return qi === q.length ? score : -1;
}

export function getQuickSwitcherItems(
  query: string,
  files: VaultFile[],
  index: VaultIndex
): Array<{ file: VaultFile; title: string; subtitle: string; score: number }> {
  const items: Array<{ file: VaultFile; title: string; subtitle: string; score: number }> = [];
  for (const file of files) {
    const title = getTitleFromPath(file.path);
    const parsed = index.notesByPath.get(file.path);
    const aliases = parsed?.aliases ?? [];
    const baseScore = Math.max(
      fuzzyScore(query, title),
      fuzzyScore(query, file.path),
      ...aliases.map((a) => fuzzyScore(query, a))
    );
    if (baseScore >= 0) {
      items.push({
        file,
        title,
        subtitle: file.path,
        score: baseScore,
      });
    }
  }
  items.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return items;
}

import YAML from 'yaml';
import type {
  ParsedBlockDef,
  ParsedHeading,
  ParsedNote,
  ParsedTag,
  ParsedTask,
  ParsedWikilink,
  TaskKeyword,
  TaskPriority,
} from '../types/graphite';

export const TASK_CYCLE: TaskKeyword[] = ['TODO', 'DOING', 'DONE', 'LATER', 'NOW'];

export function getTitleFromPath(filePath: string): string {
  const parts = filePath.split('/');
  const filename = parts[parts.length - 1] ?? filePath;
  return filename.replace(/\.(md|canvas)$/i, '');
}

export function getFolderFromPath(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-');
}

export function normalizeTag(raw: string): string {
  return raw.replace(/^#+/, '').trim();
}

export function extractFrontmatter(content: string): {
  raw: string;
  properties: Record<string, unknown>;
  body: string;
  endOffset: number;
} {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return { raw: '', properties: {}, body: content, endOffset: 0 };
  }
  const rawYaml = match[1];
  let parsed: Record<string, unknown> = {};
  try {
    const res = YAML.parse(rawYaml);
    if (res && typeof res === 'object' && !Array.isArray(res)) {
      parsed = res as Record<string, unknown>;
    }
  } catch {
    parsed = {};
  }
  const endOffset = match[0].length;
  return {
    raw: rawYaml,
    properties: parsed,
    body: content.slice(endOffset),
    endOffset,
  };
}

export function serializeFrontmatter(properties: Record<string, unknown>, body: string): string {
  const keys = Object.keys(properties);
  if (keys.length === 0) {
    return body.replace(/^\r?\n+/, '');
  }
  const yamlStr = YAML.stringify(properties, { indent: 2 }).trimEnd();
  const cleanBody = body.startsWith('\n') ? body : `\n${body}`;
  return `---\n${yamlStr}\n---${cleanBody}`;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function parseWikilinkInner(inner: string): {
  target: string;
  heading?: string;
  blockRef?: string;
  alias?: string;
} {
  const pipeIdx = inner.indexOf('|');
  const targetPart = (pipeIdx === -1 ? inner : inner.slice(0, pipeIdx)).trim();
  const alias = pipeIdx === -1 ? undefined : inner.slice(pipeIdx + 1).trim();

  const hashIdx = targetPart.indexOf('#');
  if (hashIdx === -1) {
    return { target: targetPart, alias };
  }
  const target = targetPart.slice(0, hashIdx).trim();
  const frag = targetPart.slice(hashIdx + 1).trim();
  if (frag.startsWith('^')) {
    return { target, blockRef: frag.slice(1).trim(), alias };
  }
  return { target, heading: frag, alias };
}

export function parseNote(filePath: string, content: string): ParsedNote {
  const title = getTitleFromPath(filePath);
  const { raw: frontmatterRaw, properties, body, endOffset } = extractFrontmatter(content);

  const aliases = toStringArray(properties.aliases ?? properties.alias);
  const cssclasses = toStringArray(properties.cssclasses ?? properties.cssclass);
  const fmTags = toStringArray(properties.tags ?? properties.tag).map(normalizeTag);

  const headings: ParsedHeading[] = [];
  const links: ParsedWikilink[] = [];
  const embeds: ParsedWikilink[] = [];
  const tags: ParsedTag[] = [];
  const tasks: ParsedTask[] = [];
  const blockDefs: ParsedBlockDef[] = [];
  const blockRefs: Array<{ id: string; line: number; from: number; to: number }> = [];

  for (const tag of fmTags) {
    if (tag) {
      tags.push({ tag, line: 0, from: 0, to: 0 });
    }
  }

  const lines = content.split(/\r?\n/);
  const fmLineCount = endOffset === 0 ? 0 : content.slice(0, endOffset).split(/\r?\n/).length - 1;

  let inCodeFence = false;
  let offset = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const lineStart = offset;
    offset += line.length + 1;

    if (lineNum <= fmLineCount) {
      continue;
    }

    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) {
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (headingMatch) {
      const text = headingMatch[2].replace(/\s+#+$/, '').trim();
      headings.push({
        level: headingMatch[1].length,
        text,
        line: lineNum,
        slug: slugifyHeading(text),
      });
    }

    // Block ID definition at end of line: ^block-id
    const blockDefMatch = line.match(/\s\^([a-zA-Z0-9-]+)\s*$/);
    if (blockDefMatch) {
      blockDefs.push({
        id: blockDefMatch[1],
        line: lineNum,
        text: line.slice(0, blockDefMatch.index).trim(),
      });
    }

    // Tasks: checkbox or outliner TODO/DOING/DONE/LATER/NOW
    const checkMatch = line.match(/^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (checkMatch) {
      tasks.push({
        line: lineNum,
        indent: checkMatch[1].length,
        checked: checkMatch[2].toLowerCase() === 'x',
        text: checkMatch[3],
      });
    } else {
      const outlinerMatch = line.match(
        /^(\s*)[-*+]\s+(TODO|DOING|DONE|LATER|NOW)\s+(?:\[#([ABC])\]\s+)?(.*)$/
      );
      if (outlinerMatch) {
        tasks.push({
          line: lineNum,
          indent: outlinerMatch[1].length,
          keyword: outlinerMatch[2] as TaskKeyword,
          priority: outlinerMatch[3] as TaskPriority | undefined,
          text: outlinerMatch[4],
        });
      }
    }

    // Skip inline code spans when scanning links, embeds, tags, block refs
    const masked = line.replace(/`[^`]*`/g, (m) => ' '.repeat(m.length));

    // Embeds & wikilinks
    const linkRe = /(!?)\[\[([^\[\]\n]+)\]\]/g;
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(masked)) !== null) {
      const isEmbed = m[1] === '!';
      const parsed = parseWikilinkInner(m[2]);
      const entry: ParsedWikilink = {
        raw: line.slice(m.index, m.index + m[0].length),
        target: parsed.target,
        heading: parsed.heading,
        blockRef: parsed.blockRef,
        alias: parsed.alias,
        line: lineNum,
        from: lineStart + m.index,
        to: lineStart + m.index + m[0].length,
        isEmbed,
      };
      if (isEmbed) {
        embeds.push(entry);
      } else {
        links.push(entry);
      }
    }

    // Logseq-style ((block-ref))
    const refRe = /\(\(([a-zA-Z0-9-]+)\)\)/g;
    while ((m = refRe.exec(masked)) !== null) {
      blockRefs.push({
        id: m[1],
        line: lineNum,
        from: lineStart + m.index,
        to: lineStart + m.index + m[0].length,
      });
    }

    // Hierarchical tags (#tag or #parent/child), avoiding headings, hex colors, and URLs
    const tagRe = /(^|[\s(,])#([a-zA-Z][\w/-]*)/g;
    while ((m = tagRe.exec(masked)) !== null) {
      const prefix = m[1];
      const tagName = m[2];
      const startCol = m.index + prefix.length;
      tags.push({
        tag: tagName,
        line: lineNum,
        from: lineStart + startCol,
        to: lineStart + startCol + 1 + tagName.length,
      });
    }
  }

  const proseOnly = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/[#*_`>~-]/g, ' ');
  const words = proseOnly.trim() ? proseOnly.trim().split(/\s+/).filter(Boolean) : [];

  return {
    path: filePath,
    title,
    frontmatterRaw,
    frontmatterEndOffset: endOffset,
    properties,
    aliases,
    cssclasses,
    body,
    headings,
    links,
    embeds,
    tags,
    tasks,
    blockDefs,
    blockRefs,
    wordCount: words.length,
    charCount: body.length,
  };
}

export function extractSectionMarkdown(content: string, headingText: string): string | null {
  const { body } = extractFrontmatter(content);
  const lines = body.split(/\r?\n/);
  const targetSlug = slugifyHeading(headingText);
  let captureLevel = -1;
  const captured: string[] = [];

  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (match) {
      const level = match[1].length;
      const slug = slugifyHeading(match[2].replace(/\s+#+$/, '').trim());
      if (captureLevel === -1 && slug === targetSlug) {
        captureLevel = level;
        captured.push(line);
        continue;
      }
      if (captureLevel !== -1 && level <= captureLevel) {
        break;
      }
    }
    if (captureLevel !== -1) {
      captured.push(line);
    }
  }

  if (captured.length === 0) {
    return null;
  }
  return captured.join('\n').trim();
}

export function extractBlockText(content: string, blockId: string): string | null {
  const lines = content.split(/\r?\n/);
  const suffix = `^${blockId}`;
  for (const line of lines) {
    if (line.trim().endsWith(suffix)) {
      return line.replace(new RegExp(`\\s*\\^${escapeRegExp(blockId)}\\s*$`), '').trim();
    }
  }
  return null;
}

export function nextTaskKeyword(current: TaskKeyword): TaskKeyword {
  const idx = TASK_CYCLE.indexOf(current);
  return TASK_CYCLE[(idx + 1) % TASK_CYCLE.length];
}

export function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isImagePath(target: string): boolean {
  return /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(target.trim());
}

export function isCanvasPath(path: string): boolean {
  return /\.canvas$/i.test(path.trim());
}

export function extractOutlinerProperties(line: string): Array<{ key: string; value: string }> {
  const results: Array<{ key: string; value: string }> = [];
  const re = /^(\s*)([a-zA-Z][\w-]*)::\s*(.+)$/;
  const m = line.match(re);
  if (m) {
    results.push({ key: m[2], value: m[3].trim() });
  }
  return results;
}

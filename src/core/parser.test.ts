import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFrontmatter,
  extractSectionMarkdown,
  extractBlockText,
  nextTaskKeyword,
  parseNote,
  serializeFrontmatter,
} from './parser';

test('extractFrontmatter and serializeFrontmatter round-trip properties', () => {
  const input = `---\naliases:\n  - Home\ntags:\n  - knowledge/core\nstatus: evergreen\n---\n# Title\nBody text.`;
  const parsed = extractFrontmatter(input);
  assert.equal(parsed.properties.status, 'evergreen');
  assert.deepEqual(parsed.properties.aliases, ['Home']);
  assert.ok(parsed.body.startsWith('# Title'));

  const serialized = serializeFrontmatter(
    { ...parsed.properties, reviewed: true },
    parsed.body
  );
  const reparsed = extractFrontmatter(serialized);
  assert.equal(reparsed.properties.reviewed, true);
  assert.equal(reparsed.properties.status, 'evergreen');
});

test('parseNote extracts wikilinks, embeds, aliases, nested tags, headings, tasks, and block defs', () => {
  const md = `---
aliases: [Alpha]
tags: [project/graphite]
---
# Overview
See [[Beta Note#Section|Beta]] and ![[Gamma#Part]] and ![[diagram.png]].
Inline #research/notes tag here. Also skip \`[[CodeLink]]\`.
- TODO [#A] Ship editor ^ship-task
- [x] Verify index
Reference ((ship-task)).
`;
  const note = parseNote('Docs/Overview.md', md);
  assert.equal(note.title, 'Overview');
  assert.deepEqual(note.aliases, ['Alpha']);
  assert.equal(note.headings.length, 1);
  assert.equal(note.headings[0].text, 'Overview');
  assert.equal(note.links.length, 1);
  assert.equal(note.links[0].target, 'Beta Note');
  assert.equal(note.links[0].heading, 'Section');
  assert.equal(note.links[0].alias, 'Beta');
  assert.equal(note.embeds.length, 2);
  assert.equal(note.embeds[0].target, 'Gamma');
  assert.equal(note.embeds[0].heading, 'Part');
  assert.equal(note.embeds[1].target, 'diagram.png');
  assert.ok(note.tags.some((t) => t.tag === 'project/graphite'));
  assert.ok(note.tags.some((t) => t.tag === 'research/notes'));
  assert.equal(note.tasks.length, 2);
  assert.equal(note.tasks[0].keyword, 'TODO');
  assert.equal(note.tasks[0].priority, 'A');
  assert.equal(note.tasks[1].checked, true);
  assert.equal(note.blockDefs[0].id, 'ship-task');
  assert.equal(note.blockRefs[0].id, 'ship-task');
});

test('extractSectionMarkdown extracts target heading up to next sibling heading', () => {
  const md = `# Top\nIntro\n## Target\nLine 1\n### Sub\nSub line\n## Next\nOther`;
  const sec = extractSectionMarkdown(md, 'Target');
  assert.equal(sec, '## Target\nLine 1\n### Sub\nSub line');
  assert.equal(extractSectionMarkdown(md, 'Missing'), null);
});

test('extractBlockText strips block id suffix', () => {
  const md = `First line ^abc-1\nSecond line`;
  assert.equal(extractBlockText(md, 'abc-1'), 'First line');
  assert.equal(extractBlockText(md, 'nope'), null);
});

test('nextTaskKeyword cycles through TODO/DOING/DONE/LATER/NOW', () => {
  assert.equal(nextTaskKeyword('TODO'), 'DOING');
  assert.equal(nextTaskKeyword('NOW'), 'TODO');
});

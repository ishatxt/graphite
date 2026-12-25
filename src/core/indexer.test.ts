import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVaultIndex,
  findUnlinkedMentions,
  fuzzyScore,
  rewriteLinksOnRename,
  searchVault,
} from './indexer';
import type { VaultFile } from '../types/graphite';

const sampleFiles: VaultFile[] = [
  {
    path: 'Welcome.md',
    content: '# Welcome\nConnects to [[Architecture]] and mentions Outliner Guide plainly.\n#knowledge/root',
    mtime: 1,
    ctime: 1,
  },
  {
    path: 'Architecture.md',
    content: '---\naliases: [System Design]\n---\n# Architecture\nBack to [[Welcome]]. Also ![[Outliner Guide#Tasks]].',
    mtime: 2,
    ctime: 1,
  },
  {
    path: 'Outliner Guide.md',
    content: '# Outliner Guide\n## Tasks\n- TODO ship\nLinks to [[System Design]].',
    mtime: 3,
    ctime: 1,
  },
];

test('buildVaultIndex resolves aliases, backlinks, and nested tags', () => {
  const index = buildVaultIndex(sampleFiles);
  const archBacklinks = index.incomingByPath.get('Architecture.md') ?? [];
  assert.equal(archBacklinks.length, 2); // Welcome.md + Outliner Guide.md via alias System Design
  assert.ok(index.tagMap.has('knowledge/root'));
});

test('findUnlinkedMentions catches plain references while ignoring linked ones', () => {
  const index = buildVaultIndex(sampleFiles);
  const unlinked = findUnlinkedMentions('Outliner Guide.md', index);
  assert.equal(unlinked.length, 1);
  assert.equal(unlinked[0].sourcePath, 'Welcome.md');
});

test('rewriteLinksOnRename preserves heading fragments and aliases', () => {
  const raw = 'See [[Architecture|Arch]] and ![[Architecture#Core]] and [[Other]].';
  const updated = rewriteLinksOnRename(raw, 'Architecture.md', 'Core/System Spec.md');
  assert.equal(updated, 'See [[System Spec|Arch]] and ![[System Spec#Core]] and [[Other]].');
});

test('searchVault supports case sensitivity, regex, path, and tag filters', () => {
  const regexHits = searchVault(sampleFiles, {
    query: 'TODO\\s+ship',
    caseSensitive: true,
    useRegex: true,
    pathFilter: '',
    tagFilter: '',
  });
  assert.equal(regexHits.length, 1);
  assert.equal(regexHits[0].path, 'Outliner Guide.md');

  const tagHits = searchVault(sampleFiles, {
    query: '',
    caseSensitive: false,
    useRegex: false,
    pathFilter: '',
    tagFilter: '#knowledge',
  });
  assert.equal(tagHits.length, 1);
  assert.equal(tagHits[0].path, 'Welcome.md');
});

test('fuzzyScore ranks exact and prefix matches above loose matches', () => {
  assert.ok(fuzzyScore('wel', 'Welcome') > fuzzyScore('wel', 'Work Elevation'));
  assert.equal(fuzzyScore('zzz', 'Welcome'), -1);
});

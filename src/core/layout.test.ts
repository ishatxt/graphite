import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closeTabInLeaf,
  createLeaf,
  createTab,
  getAllLeaves,
  openPathInLeaf,
  splitPane,
  updateTabsForPathRename,
} from './layout';
import {
  buildBezierEdgePath,
  parseCanvasDocument,
  serializeCanvasDocument,
} from './canvas';

test('split pane tree supports splitting, opening, renaming, and collapsing empty panes', () => {
  const initialTab = createTab('Welcome.md');
  const rootLeaf = createLeaf([initialTab]);
  const split = splitPane(rootLeaf, rootLeaf.id, 'vertical', createTab('Outliner Guide.md'));
  assert.equal(getAllLeaves(split.root).length, 2);

  const opened = openPathInLeaf(split.root, split.newLeafId, 'New Note.md', { newTab: true });
  const leaves = getAllLeaves(opened.root);
  assert.equal(leaves[1].tabs.length, 2);

  const renamed = updateTabsForPathRename(opened.root, 'Outliner Guide.md', 'Guide v2.md');
  assert.equal(getAllLeaves(renamed)[1].tabs[0].path, 'Guide v2.md');
  assert.equal(getAllLeaves(renamed)[1].tabs[0].title, 'Guide v2');

  const closed1 = closeTabInLeaf(renamed, split.newLeafId, getAllLeaves(renamed)[1].tabs[0].id);
  const closed2 = closeTabInLeaf(closed1, split.newLeafId, getAllLeaves(closed1)[1].tabs[0].id);
  assert.equal(getAllLeaves(closed2).length, 1);
});

test('JSON Canvas v1.0 serialization and Bezier path generation', () => {
  const raw = serializeCanvasDocument({
    nodes: [{ id: 'a', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'Hi' }],
    edges: [{ id: 'e1', fromNode: 'a', fromSide: 'right', toNode: 'a', toSide: 'left', toEnd: 'arrow' }],
  });
  const parsed = parseCanvasDocument(raw);
  assert.equal(parsed.nodes.length, 1);
  assert.equal(parsed.edges[0].toEnd, 'arrow');

  const path = buildBezierEdgePath({ x: 0, y: 0 }, 'right', { x: 100, y: 50 }, 'left');
  assert.ok(path.startsWith('M 0 0 C'));
});

import { describe, expect, it } from 'vitest';
import { adjacentChangedFile, ancestorDirs, fileAfterReload, nextUnviewedFile, pruneToChanged } from './tree';
import type { TreeNode } from './ipc';

const file = (name: string, changes: { add: number; del: number } | null = null): TreeNode => ({
  type: 'file',
  name,
  path: name,
  changes: changes && { ...changes, fingerprint: name },
  renamedFrom: null,
});
const dir = (name: string, children: TreeNode[]): TreeNode => ({
  type: 'dir',
  name,
  path: name,
  children,
  ignored: false,
});

describe('pruneToChanged', () => {
  it('keeps only files that changed, and the dirs leading to them', () => {
    const tree = [
      dir('src', [
        dir('routes', [file('+page.svelte', { add: 3, del: 1 }), file('types.ts')]),
        dir('lib', [file('untouched.ts')]),
      ]),
      file('README.md'),
    ];
    expect(pruneToChanged(tree)).toEqual([
      dir('src', [dir('routes', [file('+page.svelte', { add: 3, del: 1 })])]),
    ]);
  });

  it('leaves the tree it was given alone', () => {
    const tree = [dir('src', [file('a.ts', { add: 1, del: 0 }), file('b.ts')])];
    pruneToChanged(tree);
    expect(tree[0].type === 'dir' && tree[0].children).toHaveLength(2);
  });
});

describe('fileAfterReload', () => {
  const tree = [
    dir('src', [file('a.ts', { add: 1, del: 0 }), file('b.ts', { add: 2, del: 0 })]),
    file('README.md'),
  ];

  it('keeps the reviewer on the file they were reading', () => {
    expect(fileAfterReload(tree, 'b.ts')).toBe('b.ts');
  });

  it('keeps it even when the agent reverted it and it has no changes left', () => {
    expect(fileAfterReload([file('a.ts'), file('b.ts', { add: 1, del: 0 })], 'a.ts')).toBe('a.ts');
  });

  it('falls back to the first changed file once that file is gone from the tree', () => {
    expect(fileAfterReload(tree, 'deleted.ts')).toBe('a.ts');
  });

  it('keeps a file in an ignored folder, which the tree has without its files', () => {
    const ignored: TreeNode = { type: 'dir', name: 'dist', path: 'app/dist', children: [], ignored: true };
    const nested: TreeNode = { type: 'dir', name: 'app', path: 'app', children: [ignored], ignored: false };
    expect(fileAfterReload([...tree, nested], 'app/dist/js/main.js')).toBe('app/dist/js/main.js');
    expect(fileAfterReload([...tree, nested], 'app/distant.js')).toBe('a.ts');
  });

  it('opens on the first changed file, not the first file, with nothing to keep', () => {
    expect(fileAfterReload(tree, null)).toBe('a.ts');
  });

  it('has nothing to open when the tree has no changed file left', () => {
    expect(fileAfterReload([file('README.md')], 'deleted.ts')).toBeNull();
  });
});

describe('adjacentChangedFile', () => {
  const tree = [
    dir('src', [file('a.ts', { add: 1, del: 0 }), file('b.ts'), file('c.ts', { add: 2, del: 0 })]),
    file('d.ts', { add: 1, del: 1 }),
  ];

  it('moves through changed files in sidebar order, skipping unchanged ones', () => {
    expect(adjacentChangedFile(tree, 'a.ts', 1)).toBe('c.ts');
    expect(adjacentChangedFile(tree, 'c.ts', 1)).toBe('d.ts');
    expect(adjacentChangedFile(tree, 'c.ts', -1)).toBe('a.ts');
  });

  it('stops at either end instead of wrapping', () => {
    expect(adjacentChangedFile(tree, 'd.ts', 1)).toBeNull();
    expect(adjacentChangedFile(tree, 'a.ts', -1)).toBeNull();
  });

  it('starts from the end it is heading away from when no changed file is open', () => {
    expect(adjacentChangedFile(tree, null, 1)).toBe('a.ts');
    expect(adjacentChangedFile(tree, null, -1)).toBe('d.ts');
    expect(adjacentChangedFile(tree, 'b.ts', 1)).toBe('a.ts');
  });

  it('has nowhere to go without changed files', () => {
    expect(adjacentChangedFile([file('README.md')], null, 1)).toBeNull();
  });
});

describe('nextUnviewedFile', () => {
  const tree = [
    dir('src', [file('a.ts', { add: 1, del: 0 }), file('b.ts'), file('c.ts', { add: 2, del: 0 })]),
    file('d.ts', { add: 1, del: 1 }),
  ];

  it('skips files already viewed and files with no changes', () => {
    expect(nextUnviewedFile(tree, 'a.ts', new Set(['a.ts', 'c.ts']))).toBe('d.ts');
  });

  it('goes back to one left above, so a file changed again is not missed', () => {
    expect(nextUnviewedFile(tree, 'd.ts', new Set(['a.ts', 'd.ts']))).toBe('c.ts');
  });

  it('has nowhere to go once every changed file is viewed', () => {
    expect(nextUnviewedFile(tree, 'd.ts', new Set(['a.ts', 'c.ts', 'd.ts']))).toBeNull();
  });
});

describe('ancestorDirs', () => {
  it('lists every folder above a nested file, outermost first', () => {
    expect(ancestorDirs('src/lib/util.ts')).toEqual(['src', 'src/lib']);
  });

  it('is empty for a file at the root', () => {
    expect(ancestorDirs('README.md')).toEqual([]);
  });
});

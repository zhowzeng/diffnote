<script>
  import { untrack } from 'svelte';
  import FileTreeRow from './FileTreeRow.svelte';
  import { ancestorDirs } from '../tree';


  /**
   * @typedef {Object} Props
   * @property {import('../ipc').TreeNode[]} tree
   * @property {ReadonlySet<string>} viewed
   * @property {string} [selected]
   * @property {(path: string) => void} onSelect
   * @property {(path: string) => void} onToggleViewed
   * @property {(path: string) => Promise<import('../ipc').TreeNode[]>} onListIgnoredDir
   * @property {string[]} [defaultExpanded]
   */

  /** @type {Props} */
  let { tree, viewed, selected, onSelect, onToggleViewed, onListIgnoredDir, defaultExpanded } = $props();

  // The reviewer's open folders, kept against the file selected when they last changed
  // them: selecting another file (click, j / k, Jump to file) opens its folders on top,
  // so the selection is never hidden, while the reviewer can still fold them afterwards.
  let expandedFor = $state.raw(
    untrack(() => ({
      selected: /** @type {string | undefined} */ (undefined),
      dirs: new Set(defaultExpanded || tree.filter((n) => n.type === 'dir').map((n) => n.path)),
    }))
  );
  let expanded = $derived(
    expandedFor.selected === selected || !selected
      ? expandedFor.dirs
      : new Set([...expandedFor.dirs, ...ancestorDirs(selected)])
  );

  /** @param {Set<string>} next */
  function setExpanded(next) {
    expandedFor = { selected, dirs: next };
  }

  /** @param {string} path */
  function onToggle(path) {
    const next = new Set(expanded);
    next.has(path) ? next.delete(path) : next.add(path);
    setExpanded(next);
  }

  // Read by the sidebar heading's Collapse folders button.
  export function anyExpanded() {
    return expanded.size > 0;
  }

  export function collapseAll() {
    setExpanded(new Set());
  }
</script>

<div style="font-family:var(--font-sans)">
  <!-- A folder can replace a tracked file of the same name, and the tree then has both. -->
  {#each tree as node (node.type + node.path)}
    <FileTreeRow {node} depth={0} {expanded} {onToggle} {viewed} {selected} {onSelect} {onToggleViewed} {onListIgnoredDir} />
  {/each}
</div>

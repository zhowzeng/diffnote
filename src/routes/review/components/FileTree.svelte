<script>
  import { untrack } from 'svelte';
  import FileTreeRow from './FileTreeRow.svelte';
  import { allDirPaths } from '../tree';


  /**
   * @typedef {Object} Props
   * @property {import('../ipc').TreeNode[]} tree
   * @property {string} [selected]
   * @property {(path: string) => void} onSelect
   * @property {string[]} [defaultExpanded]
   * @property {boolean} [filtering]
   */

  /** @type {Props} */
  let { tree, selected, onSelect, defaultExpanded, filtering = false } = $props();

  let expanded = $state(
    untrack(() => new Set(defaultExpanded || tree.filter((n) => n.type === 'dir').map((n) => n.path)))
  );
  // A filter opens every folder left holding a match, afresh on each keystroke, and keeps
  // its own set so clearing it returns the reviewer's `expanded` untouched.
  let filterExpanded = $derived(new Set(allDirPaths(tree)));
  let shownExpanded = $derived(filtering ? filterExpanded : expanded);

  /** @param {string} path */
  function onToggle(path) {
    const next = new Set(shownExpanded);
    next.has(path) ? next.delete(path) : next.add(path);
    if (filtering) filterExpanded = next;
    else expanded = next;
  }

  // Read by the sidebar heading's Collapse folders button.
  export function anyExpanded() {
    return shownExpanded.size > 0;
  }

  export function collapseAll() {
    if (filtering) filterExpanded = new Set();
    else expanded = new Set();
  }
</script>

<div style="font-family:var(--font-sans)">
  {#each tree as node (node.path)}
    <FileTreeRow {node} depth={0} expanded={shownExpanded} {onToggle} {selected} {onSelect} />
  {/each}
</div>

<script>
  import { untrack } from 'svelte';
  import FileTreeRow from './FileTreeRow.svelte';
  import { allDirPaths, ancestorDirs } from '../tree';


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
  // A filter opens every folder left holding a match, afresh on each keystroke, and keeps
  // its own set so clearing it returns the reviewer's `expanded` untouched.
  let filterExpanded = $derived(new Set(allDirPaths(tree)));
  let shownExpanded = $derived(filtering ? filterExpanded : expanded);

  /** @param {Set<string>} next */
  function setShown(next) {
    if (filtering) filterExpanded = next;
    else expandedFor = { selected, dirs: next };
  }

  /** @param {string} path */
  function onToggle(path) {
    const next = new Set(shownExpanded);
    next.has(path) ? next.delete(path) : next.add(path);
    setShown(next);
  }

  // Read by the sidebar heading's Collapse folders button.
  export function anyExpanded() {
    return shownExpanded.size > 0;
  }

  export function collapseAll() {
    setShown(new Set());
  }
</script>

<div style="font-family:var(--font-sans)">
  {#each tree as node (node.path)}
    <FileTreeRow {node} depth={0} expanded={shownExpanded} {onToggle} {selected} {onSelect} />
  {/each}
</div>

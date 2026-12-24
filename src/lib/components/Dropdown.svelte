<script>
  import Icon from './Icon.svelte';

  /**
   * @typedef {Object} DropdownOption
   * @property {string} value
   * @property {string} label
   * @property {string} [meta]
   */

  /**
   * @typedef {Object} OptionAction
   * @property {import('./Icon.svelte').IconName} icon
   * @property {string} title
   * @property {(value: string) => void} onAction
   */

  /**
   * @typedef {Object} Props
   * @property {import('./Icon.svelte').IconName} [icon]
   * @property {string} [label]
   * @property {string} [sublabel]
   * @property {DropdownOption[]} options
   * @property {string} value
   * @property {(value: string) => void} onChange
   * @property {number} [width]
   * @property {boolean} [block] fills its container, menu included, and is outlined like a field
   * @property {string} [placeholder]
   * @property {OptionAction} [optionAction]
   * @property {() => void} [onAddNew]
   * @property {string} [addNewLabel]
   */

  /** @type {Props} */
  let { icon, label, sublabel, options, value, onChange, width = 240, block = false, onAddNew, addNewLabel = 'Add new…', placeholder = '', optionAction } = $props();

  let open = $state(false);
  let root = $state();
  /** @type {HTMLButtonElement | undefined} */
  let trigger = $state();

  // While open: a mousedown outside closes it; Escape closes it and puts focus back on
  // the trigger, so keyboard users are not left on an option that just disappeared.
  $effect(() => {
    if (!open) return;
    /** @param {MouseEvent} e */
    function onDown(e) {
      if (root && !root.contains(/** @type {Node} */ (e.target))) open = false;
    }
    /** @param {KeyboardEvent} e */
    function onKey(e) {
      if (e.key !== 'Escape') return;
      open = false;
      trigger?.focus();
    }
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  });

  let current = $derived(options.find((o) => o.value === value));
</script>

<div bind:this={root} style="position:relative;min-width:0;flex-shrink:1" aria-label={label}>
  <button
    bind:this={trigger}
    onclick={() => (open = !open)}
    aria-haspopup="listbox"
    aria-expanded={open}
    style={`display:flex;align-items:center;gap:6px;height:28px;padding:0 8px;min-width:0;width:100%;
      border-radius:var(--radius-md);cursor:pointer;font-family:var(--font-sans);max-width:${block ? 'none' : '220px'}`}
    class="trigger"
    class:block
    class:open
  >
    {#if icon}
      <Icon name={icon} size={13} color="var(--text-tertiary)" />
    {/if}
    <span style="flex:{block ? 1 : 'initial'};text-align:left;font-size:var(--text-sm);font-weight:500;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
      {current ? current.label : placeholder}
    </span>
    <Icon name="chevron-down" size={12} color="var(--text-tertiary)" />
  </button>

  {#if open}
    <!-- Scrolls inside itself: body is overflow:hidden (global.css), so options past the
         window bottom could not be reached otherwise. The 64px assumes the trigger sits in
         the Topbar; a trigger lower on the page would still overflow. -->
    <div
      style={`position:absolute;top:100%;left:0;margin-top:4px;width:${block ? '100%' : `${width}px`};box-sizing:border-box;z-index:30;max-height:calc(100vh - 64px);overflow-y:auto;overflow-x:hidden;
        background:var(--bg-raised);border:1px solid var(--border-default);border-radius:var(--radius-lg);
        box-shadow:var(--shadow-lg);padding:4px;animation:z-pop var(--dur-base) var(--ease-out);transform-origin:top left`}
    >
      {#if sublabel}
        <div style="padding:4px 8px;font-family:var(--font-sans);font-size:var(--text-xs);color:var(--text-tertiary)">{sublabel}</div>
      {/if}
      {#each options as o (o.value)}
        <div
          class="option"
          class:selected={o.value === value}
          role="button"
          tabindex="0"
          onclick={() => {
            onChange(o.value);
            open = false;
          }}
          onkeydown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              onChange(o.value);
              open = false;
            }
          }}
          style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:var(--radius-sm);cursor:pointer"
        >
          <div style="width:14px;display:flex;justify-content:center;flex-shrink:0">
            {#if o.value === value}
              <Icon name="check" size={13} color="var(--accent-emphasis)" />
            {/if}
          </div>
          <div style="min-width:0">
            <div style="font-family:var(--font-sans);font-size:var(--text-sm);color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{o.label}</div>
            {#if o.meta}
              <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-tertiary)">{o.meta}</div>
            {/if}
          </div>
          {#if optionAction}
            <!-- The caller says what this does; the dropdown only gives it a place to sit. -->
            <button
              class="option-action"
              title={optionAction.title}
              onclick={(e) => {
                e.stopPropagation();
                open = false;
                optionAction.onAction(o.value);
              }}
              style="margin-left:auto;flex-shrink:0;display:flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:none;background:transparent;border-radius:var(--radius-sm);cursor:pointer"
            >
              <Icon name={optionAction.icon} size={13} color="var(--text-tertiary)" />
            </button>
          {/if}
        </div>
      {/each}
      {#if onAddNew}
        <div class="divider"></div>
        <div
          class="option add-new"
          role="button"
          tabindex="0"
          onclick={() => {
            open = false;
            onAddNew();
          }}
          onkeydown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              open = false;
              onAddNew();
            }
          }}
          style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:var(--radius-sm);cursor:pointer"
        >
          <div style="width:14px;display:flex;justify-content:center;flex-shrink:0">
            <Icon name="folder-plus" size={13} color="var(--accent-emphasis)" />
          </div>
          <div style="font-family:var(--font-sans);font-size:var(--text-sm);font-weight:500;color:var(--accent-emphasis)">{addNewLabel}</div>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .trigger {
    background: transparent;
    border: 1px solid transparent;
    transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
  }
  .trigger.block {
    background: var(--bg-raised);
    border-color: var(--border-default);
  }
  .trigger:hover,
  .trigger.open {
    background: var(--bg-inset);
  }
  .option {
    background: transparent;
  }
  .option:hover,
  .option.selected {
    background: var(--bg-subtle);
  }
  .option-action {
    opacity: 0;
  }
  .option:hover .option-action,
  .option-action:focus-visible {
    opacity: 1;
  }
  .option-action:hover {
    background: var(--border-default);
  }
  .divider {
    height: 1px;
    background: var(--border-default);
    margin: 4px 2px;
  }
</style>

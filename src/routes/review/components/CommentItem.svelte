<script>
  import { untrack } from 'svelte';
  import Button from '$lib/components/Button.svelte';
  import Textarea from '$lib/components/Textarea.svelte';
  import IconButton from '$lib/components/IconButton.svelte';
  import { submitShortcut } from '../shortcuts';

  /**
   * @typedef {Object} Props
   * @property {string} time
   * @property {string} text
   * @property {boolean} [editable]
   * @property {(text: string) => void} [onEdit]
   * @property {() => void} [onDelete]
   */

  /** @type {Props} */
  let { time, text, editable = false, onEdit, onDelete } = $props();

  let editing = $state(false);
  let draft = $state(untrack(() => text));

  function save() {
    onEdit?.(draft);
    editing = false;
  }
</script>

<div style="display:flex;gap:8px">
  <div style="flex:1;min-width:0">
    <div style="display:flex;align-items:center;gap:6px">
      <span style="font-family:var(--font-sans);font-size:var(--text-xs);color:var(--text-tertiary)">{time}</span>
      {#if editable && !editing}
        <div style="margin-left:auto;display:flex;gap:2px">
          <IconButton icon="pencil" title="Edit" size={22} onclick={() => (editing = true)} />
          <IconButton icon="trash-2" title="Delete" size={22} onclick={() => onDelete?.()} />
        </div>
      {/if}
    </div>
    {#if editing}
      <div style="margin-top:4px;display:flex;flex-direction:column;gap:6px">
        <Textarea
          rows={2}
          bind:value={draft}
          onkeydown={(/** @type {KeyboardEvent} */ e) => {
            if (!submitShortcut.matches(e)) return;
            e.preventDefault();
            save();
          }}
          {@attach (el) => el.focus()}
        />
        <div style="display:flex;gap:6px">
          <Button
            variant="secondary"
            size="sm"
            onclick={() => {
              draft = text;
              editing = false;
            }}
          >Cancel</Button>
          <Button
            variant="primary"
            size="sm"
            onclick={save}
          >
            Save
            <span style="font-family:var(--font-mono);font-size:11px;opacity:0.75">{submitShortcut.label}</span>
          </Button>
        </div>
      </div>
    {:else}
      <div style="font-family:var(--font-sans);font-size:var(--text-sm);color:var(--text-primary);margin-top:4px;line-height:var(--leading-normal)">
        {text}
      </div>
    {/if}
  </div>
</div>

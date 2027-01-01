import { openUrl } from '@tauri-apps/plugin-opener';
import { toast } from '$lib/toast/state.svelte';

/** Opens a link of the Rendered View in the system's own app, never in the main window
 *  (docs/adr/0023). */
export async function openLink(href: string) {
  try {
    await openUrl(href);
  } catch (err) {
    toast(`Couldn't open the link in your browser. Copy it from the code instead. ${err}`, { variant: 'danger' });
  }
}

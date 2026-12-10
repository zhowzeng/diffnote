// The frontend's one way into Rust. The commands themselves are generated, typed from
// their Rust signatures (docs/adr/0019); this module is what the state tests mock.
import { open } from '@tauri-apps/plugin-dialog';
import { commands } from './bindings';

export const {
  listRepos,
  addRepo,
  removeRepo,
  listBranches,
  getFileTree,
  getFileDiff,
  getFileContent,
  fetchRemote,
} = commands;

/** Native folder picker. Resolves to null when the reviewer cancels. */
export async function pickRepoFolder() {
  const picked = await open({ directory: true, multiple: false, title: 'Add repo' });
  return typeof picked === 'string' ? picked : null;
}

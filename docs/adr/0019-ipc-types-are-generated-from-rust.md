# The IPC commands and types are generated from Rust

`src-tauri/src/lib.rs` registers the Tauri commands through tauri-specta's `collect_commands!`, and
every type they take or return derives `specta::Type`. The `export_bindings` test writes
`src/routes/review/bindings.ts` from that same list: a typed `commands` object plus the types. The
file is committed, and CI fails when it differs from what `cargo test` just wrote. Rust is the one
source, so a command's name, its argument keys, its argument count and the type it returns can no
longer disagree with the call that reaches it. When the hand-written copy was replaced, the types had
already drifted: a File node's `changes` was typed as optional when serde always sends it, `null` for
an unchanged file.

serde reads and writes an `Option` field differently (it may be left out of what Rust receives, but is
always present in what it sends), so `bindings.ts` splits such a type into `_Serialize` and
`_Deserialize` shapes. The frontend imports those names as they are, with no alias layer: what Rust
sends is used as `TreeNode_Serialize`, the `DiffSpec` it receives as `DiffSpec_Deserialize`, so a name
in the frontend is always the name in `bindings.ts`. `api.ts` re-exports the generated commands: it
stays the module the state tests mock (ADR 0016). A failed command still rejects its promise, as a
plain `invoke` did (tauri-specta's default error handling).

tauri-specta and specta are release candidates, pinned with `=`; tauri-specta needs Tauri 2.13 or
newer, which is why that upgrade came with it.

## Considered Options

- **Keep hand-writing `types.ts` and the `invoke` calls**: rejected. Each IPC change had to be made
  twice, and nothing noticed when the two disagreed.
- **ts-rs, types only**: rejected. It fixes the types but leaves each command's name, arguments and
  return type as unchecked strings and generics in `api.ts`.
- **Alias the split types back to plain names** (`TreeNode` for `TreeNode_Serialize`): rejected. The
  names are shorter, but they are a second mapping to keep, and a name in the frontend stops matching
  the one in `bindings.ts`.
- **tauri-specta with `disable_serde_phases()`**: rejected. One shape per type, but every `Option`
  field becomes `?: T | null`, which loses exactly the `changes` precision above.

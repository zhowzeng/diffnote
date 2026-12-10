# The IPC commands and types are generated from Rust

`src-tauri/src/lib.rs` registers the Tauri commands through tauri-specta's `collect_commands!`, and
every type they take or return derives `specta::Type`. The `export_bindings` test writes
`src/routes/review/bindings.ts` from that same list: a typed `commands` object plus the types. The
file is committed, and CI fails when it differs from what `cargo test` just wrote. Rust is the one
source, so a command's name, its argument keys, its argument count and the type it returns can no
longer disagree with the call that reaches it. When the hand-written copy was replaced, it had already
drifted: a File node's `changes` was typed `Changes | undefined`, but serde sends `null` for an
unchanged file.

Each IPC type has one name, the same in `bindings.ts` and in the frontend, because the export uses
specta's unified serde mode (`disable_serde_phases()`). serde reads and writes an `Option` field
differently (the key may be missing on the way in, but is always written on the way out), and one
TypeScript shape can only cover both by widening: every `Option` field reads as `?: T | null`, though
Rust always sends the key. The frontend treats a missing value and `null` alike (`?? null`, a
`typeof` check), never `=== null` alone.

The frontend reaches Rust only through `bindings.ts`, for the commands and the types alike; there is
no hand-written wrapper in between. The state tests mock its `commands` (ADR 0016). A failed command
still rejects its promise, as a plain `invoke` did (tauri-specta's default error handling).

tauri-specta and specta are release candidates, pinned with `=`; tauri-specta needs Tauri 2.13 or
newer, which is why that upgrade came with it.

## Considered Options

- **Keep hand-writing `types.ts` and the `invoke` calls**: rejected. Each IPC change had to be made
  twice, and nothing noticed when the two disagreed.
- **ts-rs, types only**: rejected. It fixes the types but leaves each command's name, arguments and
  return type as unchecked strings and generics in a hand-written `api.ts`.
- **specta's default phased mode**: rejected. It is exact, but splits every type with an `Option` field
  into `TreeNode_Serialize` and `TreeNode_Deserialize`, so only some types carry a suffix, and the plain
  name that remains is the union of both, as loose as the unified shape.
- **Alias the split types back to plain names in a frontend `types.ts`**: rejected. A second mapping
  to keep, and a name in the frontend stops matching the one in `bindings.ts`.
- **Keep `api.ts` re-exporting the commands**: rejected. It added nothing the generated `commands`
  lacked, and split the imports: functions from `api.ts`, types from `bindings.ts`.
- **Hide `Option` from specta behind a type alias**, to get one exact shape: rejected. It works only
  because specta recognises `Option` by its syntax, which is an implementation detail of a release
  candidate.

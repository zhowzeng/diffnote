# The IPC commands and types are generated from Rust

`src-tauri/src/lib.rs` registers the Tauri commands through tauri-specta's `collect_commands!`, and
every type they take or return derives `specta::Type`. The `export_bindings` test writes
`src/routes/review/bindings.ts` from that same list: a typed `commands` object plus the types. The
file is committed, and CI fails when it differs from what `cargo test` just wrote. Rust is the one
source, so a command's name, its argument keys, its argument count and the type it returns can no
longer disagree with the call that reaches it. When the hand-written copy was replaced, the types had
already drifted: a File node's `changes` was typed as optional when serde always sends it, `null` for
an unchanged file.

Every IPC type has one name and one exact shape, the same in `bindings.ts` and in the frontend.
specta would otherwise split any type with an `Option` field into `_Serialize` and `_Deserialize`
shapes, because serde accepts that key missing on the way in but always writes it on the way out.
`types.rs` declares those fields as `Nullable<T>`, an alias of `Option<T>`: specta recognises `Option`
by its syntax, so through the alias the field is exported as a required `T | null`, which is exactly
what Rust sends. The one type the frontend sends, `DiffSpec`, then has to include `baseBranch`, as
`null` outside Branch mode. This leans on how specta reads syntax, so `export_bindings` fails if a
split name ever appears, whether from a plain `Option` field or a specta release that sees through the
alias.

`api.ts` re-exports the generated commands: it stays the module the state tests mock (ADR 0016). A failed command still rejects its promise, as a
plain `invoke` did (tauri-specta's default error handling).

tauri-specta and specta are release candidates, pinned with `=`; tauri-specta needs Tauri 2.13 or
newer, which is why that upgrade came with it.

## Considered Options

- **Keep hand-writing `types.ts` and the `invoke` calls**: rejected. Each IPC change had to be made
  twice, and nothing noticed when the two disagreed.
- **ts-rs, types only**: rejected. It fixes the types but leaves each command's name, arguments and
  return type as unchecked strings and generics in `api.ts`.
- **Keep the split names** (`TreeNode_Serialize`, `DiffSpec_Deserialize`): rejected. Exact, but the
  suffixes are long, and only types that happen to have an `Option` field carry one.
- **Alias the split types back to plain names in a frontend `types.ts`**: rejected. A second mapping
  to keep, and a name in the frontend stops matching the one in `bindings.ts`.
- **tauri-specta with `disable_serde_phases()`**: rejected. One shape per type, but every `Option`
  field becomes `?: T | null`, which loses exactly the `changes` precision above.

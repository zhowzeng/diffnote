# The IPC types are generated from Rust

Every type a Tauri command takes or returns lives in `src-tauri/src/types.rs` and derives
`ts_rs::TS`. `cargo test` writes their TypeScript to `src/routes/review/types.ts`, which is
committed and which the frontend imports; CI fails when that file differs from what `cargo test`
just wrote. Rust is the one source: serde decides the JSON shape, and ts-rs reads the same
`#[serde(...)]` attributes, so `Option<T>` reaches the frontend as `T | null` because that is what
serde sends. When the hand-written copy was replaced, it had drifted on exactly that point: it typed
a File node's `changes` as optional when it is always present, `null` when the file is unchanged.

Only the types are generated. `api.ts` stays hand-written: it is the seam the state module tests
mock (ADR 0016), and its eight `invoke` calls are short enough that a wrong command name fails the
first time the screen is used.

## Considered Options

- **Keep hand-writing `types.ts`**: rejected. Each IPC change had to be made twice, and nothing
  noticed when the two disagreed.
- **tauri-specta**: rejected for now. It would also type the command names and arguments, but it
  generates `api.ts` itself, takes over the commands' registration in `lib.rs`, and was still
  release-candidate for Tauri 2. The types are where the drift actually happened.

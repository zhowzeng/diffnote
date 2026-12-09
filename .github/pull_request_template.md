<!--
標題用英文、Conventional Commits 格式；內文用繁體中文，名詞對齊 GLOSSARY.md。
格式說明見 .claude/skills/pr/SKILL.md。不寫前言，文字盡量短。
-->

## Summary

<!-- 用最小的圖讓重點一眼看懂：pseudocode、call tree、component tree、file tree、Mermaid 或 diff sketch 擇一或數個。有 issue 就寫 Closes #N。 -->

## Evidence

<!-- 證明改動有效的 before / after。視覺改動放截圖；其他放實際跑過的指令與輸出，或從失敗變通過的測試。沒跑的直接說沒跑。
常用檢查：bun run check、bun run test；動到 src-tauri/ 時加跑 cargo fmt --check、cargo clippy --all-targets -- -D warnings、cargo test。 -->

- **Before:**
  **After:**

## Merge Danger

<!-- Door：可退回的 two-way door，或難反轉的 one-way door（難反轉的決定要有 docs/adr/ 的 ADR 背書）。
Blast Radius：一個詞描述影響範圍，必要時補上合併後可能的後果。 -->

**Door:**

**Blast Radius:**

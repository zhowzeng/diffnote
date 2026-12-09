---
name: commit
description: Write git commit messages. Use when committing, or drafting or amending a commit message.
---

Every commit message is written in English, follows [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/), and its body explains **why** as bullet points.

## Shape

```
<type>[(scope)][!]: <description>

- <why>
- <why>

[footers]
```

### Header

- **type**: `feat` (new capability) or `fix` (bug fix), as the spec defines them. Otherwise one of `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`, `revert`.
- **scope** (optional): a noun naming the area touched, in parentheses: `feat(parser):`.
- **description**: a short summary of the change, in the imperative mood, lowercase first letter, no trailing period.
- **`!`** before the colon marks a breaking change.

### Body: the why

Leave one blank line after the header, then write a bullet list. Each bullet gives a reason for the change: the problem it solves, the constraint it meets, or the decision behind the approach. The diff already shows *what* changed, so the body covers what the diff cannot: motivation and trade-offs.

### Footers

Leave one blank line after the body. Each footer is `Token: value` or `Token #value`, using `-` in place of spaces in the token (`Reviewed-by: ...`, `Refs #123`).

- A breaking change gets `BREAKING CHANGE: <what breaks and how to migrate>`, with or without the `!` in the header.
- Attribution trailers such as `Co-Authored-By:` go here, last.

## Example

```
feat(auth)!: replace session cookies with JWT

- mobile clients cannot share cookies across the API and web domains
- stateless tokens let the API scale horizontally without a session store
- 15-minute expiry limits exposure if a token leaks

BREAKING CHANGE: clients must send `Authorization: Bearer <token>`; the `sid` cookie is ignored.
```

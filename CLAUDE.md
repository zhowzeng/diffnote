# Coding Guideline

## Think before coding

- State your assumptions. When a request has more than one reading, present them instead of picking one silently; when something is unclear, name it and ask.
- When a simpler approach exists, say so and push back.

## Simplicity first

Write the minimum code the request needs. Leave out speculative features, single-use abstractions, unrequested configurability, and error handling for impossible states. If 200 lines could be 50, rewrite it.

## Surgical changes

Every changed line traces to the request. Match the existing style. Remove only the orphans your own change created; mention unrelated dead code instead of deleting it.

## Goal-driven execution

Turn each task into a verifiable goal, such as a test that goes red then green, and loop until it is verified. For multi-step work, state a brief plan with a check per step.

## Comments

Comment only what the code can't say: the why, a gotcha, a cross-file contract. Point to an ADR by number rather than restating it, and name symbols rather than line numbers.

# Project Docs

- `GLOSSARY.md` — domain glossary for Diffnote (canonical terms, what to avoid). Check it before naming new concepts.
- `docs/adr/` — ADRs recording hard-to-reverse or non-obvious decisions. Check it before revisiting an architectural or scope decision.

# User Preference

- Communicate with the user in Traditional Chinese; keep technical terms in English. Code comments should be written in English.
- Write PR and issue content in Traditional Chinese; keep technical terms in English.

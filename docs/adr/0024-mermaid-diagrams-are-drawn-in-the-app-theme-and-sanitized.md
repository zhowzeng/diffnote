# Mermaid diagrams are drawn in the app's theme, and sanitized separately from the text

A `mermaid` block in the [[Rendered View]] is drawn by the official `mermaid` package (`src/routes/review/diagram.ts`), because the plans and docs agents write often explain a flow with one. The text shows first and each diagram replaces its source when it is ready. The package only loads with the first diagram. A block that can't be drawn keeps its source, with Mermaid's own explanation above it.

**A diagram's colours are fixed when it is drawn, so a theme change draws it again.** Mermaid 13 can instead write `var(--mermaid-*)` references that a page recolours on its own, the way Shiki's colours work (ADR 0017). But it picks a readable text colour for a node the diagram coloured itself (`style A fill:#fdd`) only while drawing. Switching the variables to dark afterwards leaves light text on that light node, and agents colour nodes a lot. We read the design tokens and pass them in as plain colours, over Mermaid's `default` and `dark` themes. Its `base` and `redux` themes take fewer colours, but leave pie charts, git graphs and mind maps close to unreadable in dark.

**The SVG gets its own pass through DOMPurify**, for the reasons in ADR 0023. Mermaid's strictest `securityLevel` blocks scripts and other sites, but keeps links and images that resolve inside the app, and following such a link would reload it and lose the [[Comment Queue]]. So links and images are removed, and so are `class` and `style`, which plain colours leave unused. The Markdown allow-list stays as it is: a file's own `<svg>` is still dropped.

## Consequences

- An image in a diagram shows only its label.
- A diagram wider than the panel scrolls sideways, like a table or a code block. Shrunk to fit, a long flowchart's labels were too small to read.
- The build output grows by about 2.7 MB, in chunks that load per diagram type. The review page's own chunk grows by 2 KB.

## Considered Options

- **`pele`**: rejected, though it is about a quarter of Mermaid's size and has no dependencies. It reimplements Mermaid's syntax and follows version 12.1, and at the time of writing it had gone two months without a commit, with open bugs in emoji under WebKit, which is the webview on macOS and Linux, and in wrapping Chinese, Japanese and Korean text. It is the one to try if Mermaid itself becomes a problem.
- **A sandboxed `<iframe>`**: rejected for the same reasons as in ADR 0023.

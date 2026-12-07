# Technical Notepad — HLD

```mermaid
flowchart TB
    U[User / Browser]
    RP[Reverse Proxy / TLS\nNginx or Traefik]
    EP[Technical Notepad\nEtherpad v3.3.3 source\nCustom plugins]
    DB[(Managed PostgreSQL\nExternal / Cloud)]
    V[(Etherpad Persistent Volume\nvar / uploads / runtime data)]
    P[Technical Plugins\nMarkdown\nMermaid\nXML/JSON/HTTP/JS\nHighlight.js]
    F[Formatter & Highlight Libraries\njs-beautify / XML / highlight.js]
    M[Mermaid Renderer\nMermaid.js]
    AI[AI Development Layer\nRules / Skills / Prompts / ADRs]
    G[Git Repository]

    U -->|HTTPS| RP
    RP -->|HTTP :9001| EP
    EP --> P
    P --> F
    P --> M
    EP -->|ueberDB / PostgreSQL| DB
    EP --> V
    AI -. guides .-> G
    G -. source/versioning .-> EP

    subgraph Docker Host[On-Premise Docker Host]
      RP
      EP
      P
      F
      M
      V
    end

    subgraph External Services
      DB
    end
```

## Architectural decisions

1. Etherpad `v3.3.3` is treated as the pinned application source baseline.
2. The application image is built from the local Etherpad source; the runtime image is not the only source of truth.
3. PostgreSQL is external/managed. Credentials are injected through environment variables and are not committed to Git.
4. Redis is **not** required in the initial architecture. Etherpad supports Redis as a database backend, but it is not an automatic sidecar/cache included in the Etherpad container. If Redis is introduced later, it should be an explicitly designed separate service.
5. Custom capabilities are isolated as Etherpad plugins rather than modifying Etherpad core where possible.
6. Markdown and Mermaid are presentation capabilities; the stored source remains editable text.
7. Formatter functions operate on the current selection or document content and are implemented in the plugin layer.
8. Syntax highlighting uses locally bundled `highlight.js` (including `xml`, `json`, `http`, `javascript`, `sql`, `yaml`, `bash`, etc.) at both pad and block levels with manual selection or automatic language detection. In-editor highlighting uses the browser CSS Custom Highlight API (`CSS.highlights`) to avoid DOM mutations and preserve Etherpad collaborative changesets; preview highlighting renders semantic `.hljs-*` spans.
9. AI development assets live outside Etherpad runtime code: `.ai/rules`, `.ai/skills`, prompts and ADRs.

## Runtime boundary

- Browser: editing, preview and Mermaid rendering.
- Etherpad: collaborative editing, pad persistence, plugin lifecycle and API.
- PostgreSQL: persistent Etherpad database.
- Reverse proxy: TLS, hostname and future access-control boundary.
- Persistent volume: Etherpad runtime files that should survive container recreation.

## Initial scope

- Etherpad 3.3.3
- Markdown preview
- Mermaid preview
- XML formatter
- JavaScript formatter
- External PostgreSQL
- Docker Compose
- Build from source
- Extensible plugin structure
- External PostgreSQL
- Docker Compose
- Build from source
- Extensible plugin structure

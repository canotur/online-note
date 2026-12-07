# Skill: Etherpad Architecture

## Objective
Design and implement extensions around Etherpad 3.3.3 without unnecessary core modifications.

## Workflow
1. Inspect the current Etherpad source tree.
2. Identify the supported plugin hook/API.
3. Decide server-side, client-side, toolbar/UI, or configuration extension.
4. Prefer an isolated `ep_*` plugin.
5. Define data flow and failure modes.
6. Update architecture documentation when design changes.
7. Add tests before completion.
8. Build and run the Docker image locally.

## Phase 1 boundary
Do not implement Markdown, Mermaid, XML formatting, JavaScript formatting, Redis, attachments, object storage, or horizontal scaling in Phase 1.

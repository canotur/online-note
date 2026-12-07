# Development Rules

1. Use the Node.js/pnpm versions supported by Etherpad v3.3.3.
2. Keep custom code isolated in project-owned `ep_*` plugins.
3. Prefer small, independently testable plugins.
4. Do not add Phase 2 features to Phase 1 unless explicitly requested.
5. Update HLD/LLD/ADR documentation when architecture changes.
6. New plugins must document purpose, extension point, dependencies, configuration, and tests.
7. Build Docker from the local Etherpad source tree.
8. Verify the container starts before declaring deployment ready.

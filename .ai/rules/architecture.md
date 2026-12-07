# Architecture Rules

1. Keep Etherpad core as close to upstream as practical.
2. New capabilities must prefer Etherpad plugins over core modifications.
3. Phase 1 collaboration path: Browser -> Etherpad -> PostgreSQL.
4. Redis is not a Phase 1 dependency.
5. PostgreSQL is the persistence backend, not an attachment store.
6. Keep infrastructure configuration separate from application/plugin code.
7. Never commit secrets.
8. Document every architectural dependency.
9. Pin Etherpad to v3.3.3.

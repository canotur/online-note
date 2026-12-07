# Security Rules

1. Never commit PostgreSQL passwords, API keys, tokens, or certificates.
2. Keep `.env` out of source control; commit `.env.example`.
3. Pin Etherpad to an explicit release/tag.
4. Do not expose PostgreSQL publicly unless required.
5. Prefer TLS for managed PostgreSQL connections.
6. Do not enable TRUST_PROXY without a trusted reverse proxy.
7. Review upstream security releases before upgrading.
8. Treat shared Pad URLs as access credentials when anonymous access is enabled.

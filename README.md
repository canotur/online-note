# Technical Notepad — Phase 1

Phase 1 is the collaborative foundation.

## In scope
- Etherpad v3.3.3
- Custom Docker image built from local Etherpad source
- External/managed PostgreSQL
- Multiple users editing the same Pad URL concurrently
- Real-time collaboration
- Persistent Etherpad runtime volume
- AI rules and skill definitions

## Explicitly out of scope
- Redis
- File / Attachment
- Markdown
- Mermaid
- XML Format
- JS Format
- Object storage
- Horizontal scaling

## Bootstrap
Linux/macOS:
```bash
./scripts/bootstrap-etherpad.sh
```
Windows PowerShell:
```powershell
./scripts/bootstrap-etherpad.ps1
```

This checks out tag `v3.3.3` into `etherpad/`.

## Configure PostgreSQL
Copy `infra/.env.example` to `infra/.env` and set the managed PostgreSQL host, database, user and password. Do not commit `infra/.env`.

## Build and run
```bash
cd infra
docker compose up -d --build
```
Open `http://localhost:9001`.

## Collaboration test
Open the same Pad URL in two browser windows, for example:
`http://localhost:9001/p/architecture-001`

Type in one window and verify the change appears in the other.

See `architecture/HLD.md` for the Phase 1 HLD.

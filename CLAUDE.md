# LociAI — Engineering Conventions

- **Design System**: Focused Dark Graph Workspace (`#0B1016` canvas, `#141B24` surfaces, `#F1F5F9` foreground, `#F59E0B` amber focal accent) with `Outfit`, `Plus Jakarta Sans`, and `JetBrains Mono`.
- **Interactive Concept Graph**: Custom SVG + force-directed physics canvas (`src/components/Neo4jForceGraph.tsx`) with 10–16 circular nodes, mastery status rings, labeled relationships, and floating concept expansion (`src/components/ExpandedNodePanel.tsx`).
- **Cloud Run Production Runtime**: Single-container Node.js Express + WebSocket server (`server.ts`) serving the built Vite React SPA (`dist/`) on `0.0.0.0:${PORT:-8080}`.
- **API Endpoints**: Expose `/healthz`, `/api/config` (including `BADGE_TEXT`), `/api/classroom/courses`, `/api/graph/generate`, `/api/classify/check`, and WebSocket `/ws/tutor` (`gemini-4-live`).
- **Error Handling**: Return clean JSON status codes (`400`, `413`, `422`, `429`, `502`, `503`) with zero unhandled `500` stack traces.

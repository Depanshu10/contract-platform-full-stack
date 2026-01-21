# Contract Management Platform

End-to-end blueprint-driven contract manager with lifecycle enforcement.

## Tech Stack
- Backend: Node.js, Express 5, SQLite (better-sqlite3), Zod validation, CORS.
- Frontend: React + Vite + TypeScript, fetch-based API client.
- Data store: file-based SQLite (`server/data.db`).

## Setup

### Backend
```bash
cd server
npm install
cp env.example .env   # optional, defaults to PORT=4000
npm run dev           # start API with nodemon
# npm start           # run without reload
```

### Frontend
```bash
cd client
npm install
cp env.example .env   # set VITE_API_BASE (default http://localhost:4000)
npm run dev           # start Vite dev server
```

Visit http://localhost:5173 (Vite default). The UI expects the backend on `VITE_API_BASE`.

## Architecture Overview
- Express API enforces lifecycle transitions and validation.
- SQLite schema models blueprints, blueprint fields, contracts, and contract fields.
- Contracts inherit blueprint fields; values are stored per contract field.
- Frontend consumes REST APIs: blueprint creation, contract instantiation, lifecycle actions, and dashboard listing.

## API Design Summary
Base URL: `/api`

### Blueprints
- `POST /blueprints` – create blueprint `{ name, description?, fields: [{label,type,positionX,positionY}] }`
- `GET /blueprints` – list all blueprints with fields
- `GET /blueprints/:id` – retrieve one blueprint
- `PUT /blueprints/:id` – update name/description/fields (replaces fields)
- `DELETE /blueprints/:id` – remove blueprint (and its fields)

### Contracts
- `POST /contracts` – create from blueprint `{ name, blueprintId, values? }` (`values` keyed by blueprintFieldId)
- `GET /contracts?filter=pending|active|signed` – list with optional filter preset
- `GET /contracts/:id` – contract detail with fields + allowedTransitions
- `PUT /contracts/:id/fields` – update field values (blocked for Locked/Revoked)
- `POST /contracts/:id/transition` – move lifecycle `{ targetStatus }`

### Lifecycle Rules
`Created → Approved → Sent → Signed → Locked`  
`Revoked` allowed from `Created` or `Sent`; Locked and Revoked are terminal. Backend rejects invalid transitions and editing when locked/revoked.

## Data Model
- `blueprints(id, name, description, created_at, updated_at)`
- `blueprint_fields(id, blueprint_id, label, type, position_x, position_y)`
- `contracts(id, blueprint_id, name, status, created_at, updated_at)`
- `contract_fields(id, contract_id, blueprint_field_id, label, type, position_x, position_y, value)`

## UI Flows
- Create blueprint with dynamic fields.
- Instantiate contract from blueprint, fill field values.
- Dashboard lists contracts with filters (all/pending/active/signed), status badges, and view actions.
- Detail view shows lifecycle buttons (based on allowed transitions) and editable field values until locked or revoked.

## Assumptions & Trade-offs
- Authentication is omitted; APIs are open for the exercise.
- Values stored as text in SQLite for simplicity; checkbox values use `"true"/"false"`.
- Blueprint updates replace fields; existing contracts remain unchanged.
- File-based SQLite keeps setup simple; swap to hosted DB by replacing `server/db.js` connection.

## Running Tests
No automated tests included; run `npm run build` in `client` to type-check and bundle. Backend can be exercised via the UI or cURL/Postman.

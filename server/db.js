const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(path.join(__dirname, 'data.db'));

db.pragma('journal_mode = WAL');

function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS blueprints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS blueprint_fields (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      blueprint_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      type TEXT NOT NULL,
      position_x INTEGER DEFAULT 0,
      position_y INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (blueprint_id) REFERENCES blueprints(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contracts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      blueprint_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (blueprint_id) REFERENCES blueprints(id)
    );

    CREATE TABLE IF NOT EXISTS contract_fields (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contract_id INTEGER NOT NULL,
      blueprint_field_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      type TEXT NOT NULL,
      position_x INTEGER DEFAULT 0,
      position_y INTEGER DEFAULT 0,
      value TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contract_id) REFERENCES contracts(id) ON DELETE CASCADE,
      FOREIGN KEY (blueprint_field_id) REFERENCES blueprint_fields(id)
    );
  `);
}

migrate();

const getBlueprintStmt = db.prepare(`
  SELECT id, name, description, created_at AS createdAt, updated_at AS updatedAt
  FROM blueprints WHERE id = ?`);

function mapBlueprint(blueprint) {
  if (!blueprint) return null;
  const fields = db
    .prepare(
      `SELECT id, label, type, position_x AS positionX, position_y AS positionY
       FROM blueprint_fields
       WHERE blueprint_id = ?
       ORDER BY id ASC`,
    )
    .all(blueprint.id);
  return { ...blueprint, fields };
}

function createBlueprint({ name, description, fields }) {
  const tx = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO blueprints (name, description) VALUES (?, ?)`,
      )
      .run(name, description || '');
    const blueprintId = result.lastInsertRowid;
    const insertField = db.prepare(
      `INSERT INTO blueprint_fields (blueprint_id, label, type, position_x, position_y)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const field of fields) {
      insertField.run(
        blueprintId,
        field.label,
        field.type,
        field.positionX ?? 0,
        field.positionY ?? 0,
      );
    }
    return mapBlueprint(getBlueprintStmt.get(blueprintId));
  });

  return tx();
}

function updateBlueprint(id, { name, description, fields }) {
  const tx = db.transaction(() => {
    const existing = getBlueprintStmt.get(id);
    if (!existing) return null;

    db.prepare(
      `UPDATE blueprints
       SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    ).run(name ?? existing.name, description ?? existing.description, id);

    db.prepare(`DELETE FROM blueprint_fields WHERE blueprint_id = ?`).run(id);

    const insertField = db.prepare(
      `INSERT INTO blueprint_fields (blueprint_id, label, type, position_x, position_y)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const field of fields) {
      insertField.run(
        id,
        field.label,
        field.type,
        field.positionX ?? 0,
        field.positionY ?? 0,
      );
    }

    return mapBlueprint(getBlueprintStmt.get(id));
  });

  return tx();
}

function deleteBlueprint(id) {
  const result = db.prepare(`DELETE FROM blueprints WHERE id = ?`).run(id);
  return result.changes > 0;
}

function listBlueprints() {
  const blueprints = db
    .prepare(
      `SELECT id, name, description, created_at AS createdAt, updated_at AS updatedAt
       FROM blueprints
       ORDER BY created_at DESC`,
    )
    .all();
  return blueprints.map(mapBlueprint);
}

function getBlueprint(id) {
  return mapBlueprint(getBlueprintStmt.get(id));
}

function createContract({ name, blueprintId, values = {} }) {
  const blueprint = getBlueprint(blueprintId);
  if (!blueprint) return null;

  const tx = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO contracts (blueprint_id, name, status)
         VALUES (?, ?, 'Created')`,
      )
      .run(blueprintId, name);
    const contractId = result.lastInsertRowid;

    const insertField = db.prepare(
      `INSERT INTO contract_fields
       (contract_id, blueprint_field_id, label, type, position_x, position_y, value)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const field of blueprint.fields) {
      const fieldValue = values?.[field.id] ?? null;
      insertField.run(
        contractId,
        field.id,
        field.label,
        field.type,
        field.positionX ?? 0,
        field.positionY ?? 0,
        fieldValue != null ? String(fieldValue) : null,
      );
    }

    return getContract(contractId);
  });

  return tx();
}

function listContracts(filter) {
  let query = `
    SELECT c.id, c.name, c.status, c.created_at AS createdAt, c.updated_at AS updatedAt,
           b.id AS blueprintId, b.name AS blueprintName
    FROM contracts c
    JOIN blueprints b ON b.id = c.blueprint_id
  `;
  const where = [];
  const params = [];

  if (filter?.statuses?.length) {
    const placeholders = filter.statuses.map(() => '?').join(',');
    where.push(`c.status IN (${placeholders})`);
    params.push(...filter.statuses);
  }

  if (where.length) {
    query += ` WHERE ${where.join(' AND ')}`;
  }

  query += ' ORDER BY c.created_at DESC';

  return db.prepare(query).all(...params);
}

function getContract(id) {
  const contract = db
    .prepare(
      `SELECT c.id, c.name, c.status, c.created_at AS createdAt, c.updated_at AS updatedAt,
              b.id AS blueprintId, b.name AS blueprintName
       FROM contracts c
       JOIN blueprints b ON b.id = c.blueprint_id
       WHERE c.id = ?`,
    )
    .get(id);

  if (!contract) return null;

  const fields = db
    .prepare(
      `SELECT id, blueprint_field_id AS blueprintFieldId, label, type,
              position_x AS positionX, position_y AS positionY, value
       FROM contract_fields
       WHERE contract_id = ?
       ORDER BY id ASC`,
    )
    .all(id);

  return { ...contract, fields };
}

function updateContractValues(contractId, values = {}) {
  const tx = db.transaction(() => {
    const contract = getContract(contractId);
    if (!contract) return null;

    const update = db.prepare(
      `UPDATE contract_fields
       SET value = ?, updated_at = CURRENT_TIMESTAMP
       WHERE contract_id = ? AND blueprint_field_id = ?`,
    );

    for (const [blueprintFieldId, value] of Object.entries(values)) {
      update.run(
        value != null ? String(value) : null,
        contractId,
        Number(blueprintFieldId),
      );
    }

    return getContract(contractId);
  });

  return tx();
}

function setContractStatus(contractId, status) {
  const result = db
    .prepare(
      `UPDATE contracts
       SET status = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    )
    .run(status, contractId);
  if (!result.changes) return null;
  return getContract(contractId);
}

module.exports = {
  createBlueprint,
  updateBlueprint,
  deleteBlueprint,
  listBlueprints,
  getBlueprint,
  createContract,
  listContracts,
  getContract,
  updateContractValues,
  setContractStatus,
};

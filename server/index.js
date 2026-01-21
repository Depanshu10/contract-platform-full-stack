require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { z } = require('zod');

const db = require('./db');

const PORT = process.env.PORT || 4000;

const app = express();
app.use(cors());
app.use(express.json());

const allowedTransitions = {
  Created: ['Approved', 'Revoked'],
  Approved: ['Sent'],
  Sent: ['Signed', 'Revoked'],
  Signed: ['Locked'],
  Locked: [],
  Revoked: [],
};

const filterPresets = {
  active: ['Approved', 'Sent'],
  pending: ['Created', 'Approved'],
  signed: ['Signed', 'Locked'],
};

const fieldSchema = z.object({
  label: z.string().min(1),
  type: z.enum(['text', 'date', 'signature', 'checkbox']),
  positionX: z.coerce.number().int().nonnegative().default(0),
  positionY: z.coerce.number().int().nonnegative().default(0),
});

const blueprintSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().default(''),
  fields: z.array(fieldSchema).min(1),
});

const blueprintUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  fields: z.array(fieldSchema).min(1).optional(),
});

const transitionSchema = z.object({
  targetStatus: z.enum([
    'Created',
    'Approved',
    'Sent',
    'Signed',
    'Locked',
    'Revoked',
  ]),
});

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/blueprints', (req, res) => {
  const parsed = blueprintSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const blueprint = db.createBlueprint(parsed.data);
  res.status(201).json(blueprint);
});

app.get('/api/blueprints', (_req, res) => {
  res.json(db.listBlueprints());
});

app.get('/api/blueprints/:id', (req, res) => {
  const blueprint = db.getBlueprint(Number(req.params.id));
  if (!blueprint) return res.status(404).json({ error: 'Blueprint not found' });
  res.json(blueprint);
});

app.put('/api/blueprints/:id', (req, res) => {
  const parsed = blueprintUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const existing = db.getBlueprint(Number(req.params.id));
  if (!existing) return res.status(404).json({ error: 'Blueprint not found' });

  const updated = db.updateBlueprint(Number(req.params.id), {
    name: parsed.data.name ?? existing.name,
    description: parsed.data.description ?? existing.description,
    fields: parsed.data.fields ?? existing.fields,
  });
  res.json(updated);
});

app.delete('/api/blueprints/:id', (req, res) => {
  const removed = db.deleteBlueprint(Number(req.params.id));
  if (!removed) return res.status(404).json({ error: 'Blueprint not found' });
  res.status(204).send();
});

app.post('/api/contracts', (req, res) => {
  try {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const blueprintIdNum = Number(body.blueprintId);
    const values =
      body.values && typeof body.values === 'object' ? body.values : {};

    if (!name) {
      return res.status(400).json({ error: 'Contract name is required' });
    }
    if (!Number.isFinite(blueprintIdNum) || blueprintIdNum <= 0) {
      return res.status(400).json({ error: 'Valid blueprintId is required' });
    }

    const contract = db.createContract({
      name,
      blueprintId: blueprintIdNum,
      values,
    });
    if (!contract) {
      return res.status(404).json({ error: 'Blueprint not found' });
    }
    res.status(201).json(contractWithTransitions(contract));
  } catch (err) {
    console.error('Error creating contract', err);
    res.status(500).json({ error: 'Failed to create contract' });
  }
});

app.get('/api/contracts', (req, res) => {
  const filterKey = req.query.filter?.toString().toLowerCase();
  const statuses = filterKey && filterPresets[filterKey];
  const contracts = db.listContracts({ statuses });
  res.json(
    contracts.map((contract) => contractWithTransitions(contract)),
  );
});

app.get('/api/contracts/:id', (req, res) => {
  const contract = db.getContract(Number(req.params.id));
  if (!contract) return res.status(404).json({ error: 'Contract not found' });
  res.json(contractWithTransitions(contract));
});

app.put('/api/contracts/:id/fields', (req, res) => {
  const body = req.body || {};
  const values =
    body.values && typeof body.values === 'object' ? body.values : {};
  const current = db.getContract(Number(req.params.id));
  if (!current) return res.status(404).json({ error: 'Contract not found' });
  if (['Locked', 'Revoked'].includes(current.status)) {
    return res
      .status(400)
      .json({ error: 'Contract is not editable in its current state' });
  }

  const updated = db.updateContractValues(
    Number(req.params.id),
    values,
  );
  res.json(contractWithTransitions(updated));
});

app.post('/api/contracts/:id/transition', (req, res) => {
  const parsed = transitionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const contract = db.getContract(Number(req.params.id));
  if (!contract) return res.status(404).json({ error: 'Contract not found' });

  const allowed = allowedTransitions[contract.status] || [];
  if (!allowed.includes(parsed.data.targetStatus)) {
    return res.status(400).json({
      error: `Invalid transition from ${contract.status} to ${parsed.data.targetStatus}`,
      allowed,
    });
  }
  const updated = db.setContractStatus(
    contract.id,
    parsed.data.targetStatus,
  );
  res.json(contractWithTransitions(updated));
});

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});

function contractWithTransitions(contract) {
  if (!contract) return null;
  return {
    ...contract,
    allowedTransitions: allowedTransitions[contract.status] || [],
  };
}

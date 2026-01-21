import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import './App.css';
import { api } from './api';
import type { Blueprint, Contract, ContractField, FieldType } from './types';

type FilterKey = 'all' | 'active' | 'pending' | 'signed';

const emptyField = (): {
  label: string;
  type: FieldType;
  positionX: number;
  positionY: number;
} => ({
  label: '',
  type: 'text',
  positionX: 0,
  positionY: 0,
});

function App() {
  const [blueprintForm, setBlueprintForm] = useState({
    name: '',
    description: '',
    fields: [emptyField()],
  });
  const [blueprints, setBlueprints] = useState<Blueprint[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<number | null>(
    null,
  );
  const [contractForm, setContractForm] = useState<{
    name: string;
    values: Record<string, string | boolean>;
  }>({ name: '', values: {} });
  const [selectedContract, setSelectedContract] = useState<Contract | null>(
    null,
  );
  const [detailValues, setDetailValues] = useState<
    Record<string, string | boolean | null>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const selectedBlueprint = useMemo(
    () => blueprints.find((bp) => bp.id === selectedBlueprintId) || null,
    [blueprints, selectedBlueprintId],
  );

  useEffect(() => {
    void loadBlueprints();
  }, []);

  useEffect(() => {
    if (selectedContract?.fields) {
      const map: Record<string, string | boolean | null> = {};
      selectedContract.fields.forEach((f) => {
        if (f.type === 'checkbox') {
          map[f.blueprintFieldId] = f.value === 'true';
        } else {
          map[f.blueprintFieldId] = f.value ?? '';
        }
      });
      setDetailValues(map);
    }
  }, [selectedContract]);

  useEffect(() => {
    void loadContracts(filter);
  }, [filter]);

  async function loadBlueprints() {
    try {
      const data = await api.getBlueprints();
      setBlueprints(data);
      if (!selectedBlueprintId && data.length) {
        setSelectedBlueprintId(data[0].id);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function loadContracts(nextFilter: FilterKey) {
    try {
      setLoading(true);
      const data = await api.getContracts(nextFilter);
      setContracts(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function updateBlueprintField(
    index: number,
    key: 'label' | 'type' | 'positionX' | 'positionY',
    value: string,
  ) {
    const next = [...blueprintForm.fields];
    if (key === 'positionX' || key === 'positionY') {
      next[index][key] = Number(value) || 0;
    } else if (key === 'type') {
      next[index].type = value as FieldType;
    } else {
      next[index].label = value;
    }
    setBlueprintForm({ ...blueprintForm, fields: next });
  }

  function addBlueprintField() {
    setBlueprintForm((prev) => ({ ...prev, fields: [...prev.fields, emptyField()] }));
  }

  function removeBlueprintField(index: number) {
    setBlueprintForm((prev) => ({
      ...prev,
      fields: prev.fields.filter((_, i) => i !== index),
    }));
  }

  async function submitBlueprint(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        ...blueprintForm,
        fields: blueprintForm.fields.filter((f) => f.label.trim()),
      };
      if (!payload.fields.length) {
        setError('Add at least one field with a label.');
        return;
      }
      await api.createBlueprint(payload);
      setBlueprintForm({ name: '', description: '', fields: [emptyField()] });
      await loadBlueprints();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function handleContractValueChange(fieldId: number, value: string | boolean) {
    setContractForm((prev) => ({
      ...prev,
      values: { ...prev.values, [fieldId]: value },
    }));
  }

  async function createContract(e: FormEvent) {
    e.preventDefault();
    if (!selectedBlueprint) {
      setError('Select a blueprint before creating a contract.');
      return;
    }
    setError(null);
    try {
      const newContract = await api.createContract({
        name: contractForm.name || `${selectedBlueprint.name} Contract`,
        blueprintId: selectedBlueprint.id,
        values: contractForm.values,
      });
      setContractForm({ name: '', values: {} });
      await loadContracts(filter);
      setSelectedContract(newContract);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function openContract(id: number) {
    try {
      const detail = await api.getContract(id);
      setSelectedContract(detail);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function transition(contract: Contract, targetStatus: string) {
    try {
      const updated = await api.transitionContract(contract.id, targetStatus);
      setSelectedContract(updated);
      await loadContracts(filter);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveContractValues(contract: Contract | null) {
    if (!contract) return;
    try {
      const updated = await api.updateContractFields(contract.id, detailValues);
      setSelectedContract(updated);
      await loadContracts(filter);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function renderFieldInput(
    field: ContractField | { id: number; label: string; type: FieldType },
    value: string | boolean | null | undefined,
    onChange: (val: string | boolean) => void,
    disabled = false,
  ) {
    const commonProps = {
      id: `field-${field.id}`,
      value: typeof value === 'boolean' ? undefined : value ?? '',
      disabled,
    };
    switch (field.type) {
      case 'checkbox':
        return (
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
            disabled={disabled}
          />
        );
      case 'date':
        return (
          <input
            {...commonProps}
            type="date"
            onChange={(e) => onChange(e.target.value)}
          />
        );
      default:
        return (
          <input
            {...commonProps}
            type="text"
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.type === 'signature' ? 'Signer name or hash' : ''}
          />
        );
    }
  }

  return (
    <div className="page">
      <header className="header">
        <div>
          <p className="eyebrow">Contract Management Platform</p>
          <h1>Blueprints, Contracts, and Lifecycle</h1>
          <p className="subhead">
            Create templates, instantiate contracts, and enforce lifecycle transitions.
          </p>
        </div>
        <div className="meta">
          <span className="pill success">Backend: Express + SQLite</span>
          <span className="pill info">Frontend: React + Vite</span>
        </div>
      </header>

      {error && <div className="alert">{error}</div>}

      <section className="grid">
        <div className="card">
          <div className="card-header">
      <div>
              <p className="eyebrow">Blueprints</p>
              <h2>Create a blueprint</h2>
            </div>
          </div>
          <form onSubmit={submitBlueprint} className="stack">
            <label className="stack">
              <span>Blueprint name</span>
              <input
                type="text"
                required
                value={blueprintForm.name}
                onChange={(e) =>
                  setBlueprintForm({ ...blueprintForm, name: e.target.value })
                }
              />
            </label>
            <label className="stack">
              <span>Description</span>
              <textarea
                value={blueprintForm.description}
                onChange={(e) =>
                  setBlueprintForm({ ...blueprintForm, description: e.target.value })
                }
              />
            </label>

            <div className="fields-list">
              <div className="fields-header">
                <span>Fields</span>
                <button type="button" className="ghost" onClick={addBlueprintField}>
                  + Add field
                </button>
              </div>
              {blueprintForm.fields.map((field, idx) => (
                <div className="field-row" key={idx}>
                  <input
                    type="text"
                    placeholder="Label"
                    value={field.label}
                    onChange={(e) => updateBlueprintField(idx, 'label', e.target.value)}
                  />
                  <select
                    value={field.type}
                    onChange={(e) => updateBlueprintField(idx, 'type', e.target.value)}
                  >
                    <option value="text">Text</option>
                    <option value="date">Date</option>
                    <option value="signature">Signature</option>
                    <option value="checkbox">Checkbox</option>
                  </select>
                  <input
                    type="number"
                    value={field.positionX}
                    onChange={(e) =>
                      updateBlueprintField(idx, 'positionX', e.target.value)
                    }
                    title="Position X"
                  />
                  <input
                    type="number"
                    value={field.positionY}
                    onChange={(e) =>
                      updateBlueprintField(idx, 'positionY', e.target.value)
                    }
                    title="Position Y"
                  />
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => removeBlueprintField(idx)}
                    disabled={blueprintForm.fields.length === 1}
                    title="Remove field"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <button type="submit" className="primary">
              Save blueprint
            </button>
          </form>
      </div>

      <div className="card">
          <div className="card-header">
            <div>
              <p className="eyebrow">Contracts</p>
              <h2>Instantiate a contract</h2>
            </div>
          </div>
          <form className="stack" onSubmit={createContract}>
            <label className="stack">
              <span>Blueprint</span>
              <select
                value={selectedBlueprintId ?? ''}
                onChange={(e) =>
                  setSelectedBlueprintId(
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
              >
                <option value="">Select blueprint</option>
                {blueprints.map((bp) => (
                  <option key={bp.id} value={bp.id}>
                    {bp.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="stack">
              <span>Contract name</span>
              <input
                type="text"
                value={contractForm.name}
                onChange={(e) =>
                  setContractForm({ ...contractForm, name: e.target.value })
                }
                placeholder="Defaults to blueprint name"
              />
            </label>

            {selectedBlueprint && (
              <div className="stack">
                <p className="eyebrow">Field values</p>
                <div className="fields-list">
                  {selectedBlueprint.fields.map((field) => (
                    <div className="field-row" key={field.id}>
                      <label className="field-label" htmlFor={`create-${field.id}`}>
                        {field.label}
                      </label>
                      {renderFieldInput(
                        { ...field, id: field.id },
                        contractForm.values[field.id],
                        (val) => handleContractValueChange(field.id, val),
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button type="submit" className="primary" disabled={!selectedBlueprint}>
              Create contract
            </button>
          </form>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <p className="eyebrow">Dashboard</p>
            <h2>Contracts overview</h2>
          </div>
          <div className="filters">
            {(['all', 'pending', 'active', 'signed'] as FilterKey[]).map((key) => (
              <button
                key={key}
                className={filter === key ? 'pill primary' : 'pill ghost'}
                onClick={() => setFilter(key)}
              >
                {key.charAt(0).toUpperCase() + key.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p>Loading contracts…</p>
        ) : (
          <div className="table">
            <div className="table-head">
              <span>Name</span>
              <span>Blueprint</span>
              <span>Status</span>
              <span>Created</span>
              <span />
            </div>
            {contracts.map((contract) => (
              <div className="table-row" key={contract.id}>
                <span>{contract.name}</span>
                <span>{contract.blueprintName}</span>
                <span>
                  <span className={`status ${contract.status.toLowerCase()}`}>
                    {contract.status}
                  </span>
                </span>
                <span>{new Date(contract.createdAt).toLocaleString()}</span>
                <span>
                  <button className="ghost" onClick={() => openContract(contract.id)}>
                    View
        </button>
                </span>
              </div>
            ))}
            {!contracts.length && <p className="muted">No contracts yet.</p>}
          </div>
        )}
      </section>

      {selectedContract && (
        <section className="card">
          <div className="card-header">
            <div>
              <p className="eyebrow">Contract detail</p>
              <h2>{selectedContract.name}</h2>
              <p className="muted">
                Blueprint: {selectedContract.blueprintName} • Created{' '}
                {new Date(selectedContract.createdAt).toLocaleString()}
        </p>
      </div>
            <div className="status-actions">
              <span className={`status ${selectedContract.status.toLowerCase()}`}>
                {selectedContract.status}
              </span>
              {selectedContract.allowedTransitions?.map((status) => (
                <button
                  key={status}
                  className="pill primary"
                  onClick={() => transition(selectedContract, status)}
                >
                  Move to {status}
                </button>
              ))}
            </div>
          </div>
          <div className="stack">
            <div className="fields-list">
              {selectedContract.fields?.map((field) => (
                <div className="field-row" key={field.id}>
                  <label className="field-label" htmlFor={`detail-${field.id}`}>
                    {field.label}
                  </label>
                  {renderFieldInput(
                    field,
                    detailValues[field.blueprintFieldId],
                    (val) =>
                      setDetailValues((prev) => ({
                        ...prev,
                        [field.blueprintFieldId]: val,
                      })),
                    ['Locked', 'Revoked'].includes(selectedContract.status),
                  )}
                </div>
              ))}
            </div>
            <button
              className="primary"
              onClick={() => saveContractValues(selectedContract)}
              disabled={
                !selectedContract ||
                ['Locked', 'Revoked'].includes(selectedContract.status)
              }
            >
              Save field values
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

export default App;

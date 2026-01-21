import type { Blueprint, Contract } from './types';

const API_BASE =
  import.meta.env.VITE_API_BASE?.toString() || 'http://localhost:4000';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = Array.isArray(body.error) ? body.error.join(', ') : body.error.toString();
    } catch {
      // ignore parse errors
    }
    throw new Error(message);
  }
  return res.json();
}

export const api = {
  getBlueprints: () => request<Blueprint[]>('/api/blueprints'),
  createBlueprint: (payload: {
    name: string;
    description?: string;
    fields: Array<{
      label: string;
      type: string;
      positionX?: number;
      positionY?: number;
    }>;
  }) => request<Blueprint>('/api/blueprints', { method: 'POST', body: JSON.stringify(payload) }),
  createContract: (payload: {
    name: string;
    blueprintId: number;
    values?: Record<string, string | number | boolean | null>;
  }) => request<Contract>('/api/contracts', { method: 'POST', body: JSON.stringify(payload) }),
  getContracts: (filter?: string) =>
    request<Contract[]>(`/api/contracts${filter && filter !== 'all' ? `?filter=${filter}` : ''}`),
  getContract: (id: number) => request<Contract>(`/api/contracts/${id}`),
  updateContractFields: (id: number, values: Record<string, string | number | boolean | null>) =>
    request<Contract>(`/api/contracts/${id}/fields`, {
      method: 'PUT',
      body: JSON.stringify({ values }),
    }),
  transitionContract: (id: number, targetStatus: string) =>
    request<Contract>(`/api/contracts/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ targetStatus }),
    }),
};

export { API_BASE };

export type FieldType = 'text' | 'date' | 'signature' | 'checkbox';

export interface BlueprintField {
  id: number;
  label: string;
  type: FieldType;
  positionX: number;
  positionY: number;
}

export interface Blueprint {
  id: number;
  name: string;
  description?: string;
  fields: BlueprintField[];
}

export interface ContractField {
  id: number;
  blueprintFieldId: number;
  label: string;
  type: FieldType;
  positionX: number;
  positionY: number;
  value: string | null;
}

export interface Contract {
  id: number;
  name: string;
  status: string;
  createdAt: string;
  updatedAt?: string;
  blueprintId: number;
  blueprintName: string;
  fields?: ContractField[];
  allowedTransitions?: string[];
}

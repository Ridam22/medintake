import type { Sort } from "mongodb";

export type CollectionName =
  | "users"
  | "departments"
  | "doctors"
  | "patients"
  | "appointments"
  | "intake_forms"
  | "medical_histories"
  | "medications"
  | "allergies"
  | "triage_rules"
  | "triage_flags"
  | "patient_briefs"
  | "consents"
  | "audit_logs"
  | "questionnaire_configs"
  | "bootstrap_state";

export type DocumentRecord = Record<string, any>;
export type DocumentFilter = Record<string, any>;

export interface FindOptions {
  sort?: Sort;
  limit?: number;
}

export interface DbClient {
  readonly mode: "mongodb" | "memory";
  find<T extends DocumentRecord = DocumentRecord>(
    collection: CollectionName,
    filter?: DocumentFilter,
    options?: FindOptions
  ): Promise<T[]>;
  findOne<T extends DocumentRecord = DocumentRecord>(
    collection: CollectionName,
    filter: DocumentFilter
  ): Promise<T | null>;
  insertOne<T extends DocumentRecord = DocumentRecord>(
    collection: CollectionName,
    document: T
  ): Promise<void>;
  insertMany<T extends DocumentRecord = DocumentRecord>(
    collection: CollectionName,
    documents: T[]
  ): Promise<void>;
  updateOne<T extends DocumentRecord = DocumentRecord>(
    collection: CollectionName,
    filter: DocumentFilter,
    updates: Partial<T>
  ): Promise<boolean>;
  updateMany<T extends DocumentRecord = DocumentRecord>(
    collection: CollectionName,
    filter: DocumentFilter,
    updates: Partial<T>
  ): Promise<number>;
  deleteMany<T extends DocumentRecord = DocumentRecord>(
    collection: CollectionName,
    filter: DocumentFilter
  ): Promise<number>;
  count<T extends DocumentRecord = DocumentRecord>(
    collection: CollectionName,
    filter?: DocumentFilter
  ): Promise<number>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

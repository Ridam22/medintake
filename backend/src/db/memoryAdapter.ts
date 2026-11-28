import type { CollectionName, DbClient, DocumentRecord, FindOptions } from "./types";

type Store = Map<CollectionName, DocumentRecord[]>;

const COLLECTIONS: CollectionName[] = [
  "users",
  "departments",
  "doctors",
  "patients",
  "appointments",
  "intake_forms",
  "medical_histories",
  "medications",
  "allergies",
  "triage_rules",
  "triage_flags",
  "patient_briefs",
  "consents",
  "audit_logs",
  "questionnaire_configs",
  "bootstrap_state",
];

function freshStore(): Store {
  return new Map(COLLECTIONS.map((name) => [name, []]));
}

function compareValue(actual: unknown, expected: unknown): boolean {
  if (
    expected &&
    typeof expected === "object" &&
    !(expected instanceof RegExp) &&
    !Array.isArray(expected)
  ) {
    const operators = expected as Record<string, unknown>;
    return Object.entries(operators).every(([operator, value]) => {
      switch (operator) {
        case "$in":
          return Array.isArray(value) && value.includes(actual);
        case "$nin":
          return Array.isArray(value) && !value.includes(actual);
        case "$ne":
          return actual !== value;
        case "$exists":
          return (actual !== undefined) === Boolean(value);
        case "$gte":
          return (actual as any) >= value!;
        case "$gt":
          return (actual as any) > value!;
        case "$lte":
          return (actual as any) <= value!;
        case "$lt":
          return (actual as any) < value!;
        case "$regex": {
          const flags = typeof operators.$options === "string" ? operators.$options : "";
          return new RegExp(String(value), flags).test(String(actual ?? ""));
        }
        case "$options":
          return true;
        default:
          return false;
      }
    });
  }
  if (expected instanceof RegExp) return expected.test(String(actual ?? ""));
  if (Array.isArray(expected)) return JSON.stringify(actual) === JSON.stringify(expected);
  return actual === expected;
}

function matches(document: DocumentRecord, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") {
      return Array.isArray(expected) &&
        expected.some((part) => matches(document, part as Record<string, unknown>));
    }
    if (key === "$and") {
      return Array.isArray(expected) &&
        expected.every((part) => matches(document, part as Record<string, unknown>));
    }
    return compareValue(document[key], expected);
  });
}

class MemoryDbClient implements DbClient {
  readonly mode = "memory" as const;

  constructor(private readonly store: Store = freshStore()) {}

  async find<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, unknown> = {},
    options: FindOptions = {}
  ): Promise<T[]> {
    let rows = this.store.get(collection)!.filter((row) => matches(row, filter));
    if (options.sort) {
      const sortEntries = Object.entries(options.sort);
      rows = [...rows].sort((a, b) => {
        for (const [key, direction] of sortEntries) {
          const left = a[key];
          const right = b[key];
          if (left === right) continue;
          if (left === undefined) return direction === 1 ? -1 : 1;
          if (right === undefined) return direction === 1 ? 1 : -1;
          const comparison = String(left).localeCompare(String(right), undefined, {
            numeric: true,
          });
          if (comparison) return direction === 1 ? comparison : -comparison;
        }
        return 0;
      });
    }
    if (options.limit) rows = rows.slice(0, options.limit);
    return structuredClone(rows) as T[];
  }

  async findOne<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, unknown>
  ): Promise<T | null> {
    const row = this.store.get(collection)!.find((item) => matches(item, filter));
    return row ? (structuredClone(row) as T) : null;
  }

  async insertOne<T extends DocumentRecord>(
    collection: CollectionName,
    document: T
  ): Promise<void> {
    this.store.get(collection)!.push(structuredClone(document));
  }

  async insertMany<T extends DocumentRecord>(
    collection: CollectionName,
    documents: T[]
  ): Promise<void> {
    this.store.get(collection)!.push(...structuredClone(documents));
  }

  async updateOne<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, unknown>,
    updates: Partial<T>
  ): Promise<boolean> {
    const row = this.store.get(collection)!.find((item) => matches(item, filter));
    if (!row) return false;
    Object.assign(row, structuredClone(updates));
    return true;
  }

  async updateMany<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, unknown>,
    updates: Partial<T>
  ): Promise<number> {
    const rows = this.store.get(collection)!;
    let count = 0;
    for (const row of rows) {
      if (matches(row, filter)) {
        Object.assign(row, structuredClone(updates));
        count += 1;
      }
    }
    return count;
  }

  async deleteMany(
    collection: CollectionName,
    filter: Record<string, unknown>
  ): Promise<number> {
    const rows = this.store.get(collection)!;
    const kept = rows.filter((row) => !matches(row, filter));
    const deleted = rows.length - kept.length;
    this.store.set(collection, kept);
    return deleted;
  }

  async count(collection: CollectionName, filter: Record<string, unknown> = {}): Promise<number> {
    return this.store.get(collection)!.filter((row) => matches(row, filter)).length;
  }

  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    const snapshot = structuredClone(
      Object.fromEntries([...this.store].map(([name, docs]) => [name, docs]))
    ) as Record<CollectionName, DocumentRecord[]>;
    const transactionStore = new Map(
      COLLECTIONS.map((name) => [name, snapshot[name] ?? []])
    ) as Store;
    const result = await fn(new MemoryDbClient(transactionStore));
    for (const collection of COLLECTIONS) {
      this.store.set(collection, transactionStore.get(collection)!);
    }
    return result;
  }
}

export function createMemoryClient(): DbClient {
  return new MemoryDbClient();
}

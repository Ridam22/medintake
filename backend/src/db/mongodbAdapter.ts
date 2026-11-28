import {
  MongoClient,
  type ClientSession,
  type Db,
  type Filter,
  type OptionalUnlessRequiredId,
  type Sort,
} from "mongodb";
import type {
  CollectionName,
  DbClient,
  DocumentRecord,
  FindOptions,
} from "./types";

type MongoOptions = { session?: ClientSession };

function mongoFilter(filter: Record<string, any>): Filter<any> {
  const mapped: Record<string, any> = {};
  for (const [key, value] of Object.entries(filter)) {
    if (key === "id") {
      mapped._id = value;
    } else if (key === "$or" || key === "$and") {
      mapped[key] = Array.isArray(value)
        ? value.map((part) => mongoFilter(part))
        : value;
    } else {
      mapped[key] = value;
    }
  }
  return mapped;
}

function withoutMongoId<T extends DocumentRecord>(document: T): T {
  const { _id: _ignored, ...record } = document;
  return record as T;
}

class MongoDbClient implements DbClient {
  readonly mode = "mongodb" as const;

  constructor(
    private readonly database: Db,
    private readonly session?: ClientSession
  ) {}

  async find<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, any> = {},
    options: FindOptions = {}
  ): Promise<T[]> {
    let cursor = this.database.collection<T>(collection).find(
      mongoFilter(filter) as Filter<T>,
      this.options()
    );
    if (options.sort) cursor = cursor.sort(options.sort);
    if (options.limit) cursor = cursor.limit(options.limit);
    return (await cursor.toArray()).map((document) =>
      withoutMongoId(document as unknown as T)
    );
  }

  async findOne<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, any>
  ): Promise<T | null> {
    const document = await this.database.collection<T>(collection).findOne(
      mongoFilter(filter) as Filter<T>,
      this.options()
    );
    return document ? withoutMongoId(document as unknown as T) : null;
  }

  async insertOne<T extends DocumentRecord>(
    collection: CollectionName,
    document: T
  ): Promise<void> {
    await this.database.collection<T>(collection).insertOne(
      { ...document, _id: document.id } as OptionalUnlessRequiredId<T>,
      this.options()
    );
  }

  async insertMany<T extends DocumentRecord>(
    collection: CollectionName,
    documents: T[]
  ): Promise<void> {
    if (documents.length === 0) return;
    await this.database.collection<T>(collection).insertMany(
      documents.map((document) => ({
        ...document,
        _id: document.id,
      })) as OptionalUnlessRequiredId<T>[],
      { ...this.options(), ordered: true }
    );
  }

  async updateOne<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, any>,
    updates: Partial<T>
  ): Promise<boolean> {
    const result = await this.database.collection<T>(collection).updateOne(
      mongoFilter(filter) as Filter<T>,
      { $set: updates },
      this.options()
    );
    return result.matchedCount > 0;
  }

  async updateMany<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, any>,
    updates: Partial<T>
  ): Promise<number> {
    const result = await this.database.collection<T>(collection).updateMany(
      mongoFilter(filter) as Filter<T>,
      { $set: updates },
      this.options()
    );
    return result.modifiedCount;
  }

  async deleteMany<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, any>
  ): Promise<number> {
    const result = await this.database.collection<T>(collection).deleteMany(
      mongoFilter(filter) as Filter<T>,
      this.options()
    );
    return result.deletedCount;
  }

  count<T extends DocumentRecord>(
    collection: CollectionName,
    filter: Record<string, any> = {}
  ): Promise<number> {
    return this.database.collection<T>(collection).countDocuments(
      mongoFilter(filter) as Filter<T>,
      this.options()
    );
  }

  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    if (this.session) return fn(this);
    const session = this.database.client.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        result = await fn(new MongoDbClient(this.database, session));
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  private options(): MongoOptions {
    return this.session ? { session: this.session } : {};
  }
}

export async function createMongoClient(
  uri: string,
  databaseName: string
): Promise<{ client: DbClient; close: () => Promise<void> }> {
  const mongoClient = new MongoClient(uri, {
    appName: "medintake-backend",
    serverSelectionTimeoutMS: 10000,
  });
  try {
    await mongoClient.connect();
    const database = mongoClient.db(databaseName);
    await Promise.all([
      database.collection("users").createIndex({ email: 1 }, { unique: true }),
      database.collection("doctors").createIndex(
        { license_number_normalized: 1 },
        { unique: true, sparse: true }
      ),
      database.collection("doctors").createIndex({ user_id: 1 }, { unique: true }),
      database.collection("doctors").createIndex({ department_id: 1, is_active: 1 }),
      database.collection("departments").createIndex({ code: 1 }, { unique: true }),
      database.collection("patients").createIndex(
        { patient_code: 1 },
        { unique: true, sparse: true }
      ),
      database.collection("patients").createIndex(
        { user_id: 1 },
        { unique: true, partialFilterExpression: { user_id: { $type: "string" } } }
      ),
      database.collection("intake_forms").createIndex(
        { appointment_id: 1 },
        { unique: true, sparse: true }
      ),
      database.collection("medical_histories").createIndex(
        { intake_form_id: 1 },
        { unique: true }
      ),
      database.collection("medications").createIndex({ intake_form_id: 1, created_at: 1 }),
      database.collection("allergies").createIndex({ intake_form_id: 1, created_at: 1 }),
      database.collection("consents").createIndex({ intake_form_id: 1, consented_at: -1 }),
      database.collection("patient_briefs").createIndex(
        { appointment_id: 1, version: -1 },
        { unique: true }
      ),
      database.collection("appointments").createIndex({ patient_id: 1, appointment_date: -1 }),
      database.collection("appointments").createIndex({ doctor_id: 1, appointment_date: -1 }),
      database.collection("triage_flags").createIndex({ appointment_id: 1, created_at: 1 }),
      database.collection("triage_rules").createIndex({ is_active: 1, department_id: 1 }),
      database.collection("questionnaire_configs").createIndex({
        is_active: 1,
        department_id: 1,
        version: -1,
      }),
      database.collection("audit_logs").createIndex({ created_at: -1 }),
      database.collection("bootstrap_state").createIndex({ id: 1 }, { unique: true }),
    ]);
    return {
      client: new MongoDbClient(database),
      close: () => mongoClient.close(),
    };
  } catch {
    await mongoClient.close().catch(() => undefined);
    throw new Error(
      "Unable to connect to MongoDB or initialize its indexes. Verify MONGODB_URI, MONGODB_DATABASE, and network access."
    );
  }
}

export type { Sort };

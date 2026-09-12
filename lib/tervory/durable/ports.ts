/** Host-supplied ports. These are not authentication or cloud bindings. */
export type TervoryOwner = { id: string; email: string; displayName: string };
export type D1Result<T = Record<string, unknown>> = { results: T[]; success: boolean; meta: { changes: number } };
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  /** All statements must commit or roll back together. */
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}
export type TervoryStoredObject = {
  size: number; etag?: string;
  httpMetadata?: {contentType?: string};
  customMetadata?: Record<string, string>;
};
export type TervoryObjectStore = {
  head(key: string): Promise<TervoryStoredObject | null>;
  get(key: string): Promise<(TervoryStoredObject & {arrayBuffer(): Promise<ArrayBuffer>; body: ReadableStream<Uint8Array>}) | null>;
  put(key: string, value: Uint8Array, options: {
    httpMetadata: {contentType: string}; customMetadata: Record<string, string>;
  }): Promise<TervoryStoredObject | null>;
};

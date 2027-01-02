// The five requests that the app makes to OpenFGA. Its own SDK would bring axios and OpenTelemetry along for these.
export type Tuple = { user: string; relation: string; object: string };
export type FgaStore = { storeId: string; modelId: string };

export const fgaUrl = () => process.env.OPENFGA_URL;

export class FgaError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const key = process.env.OPENFGA_AUTHN_PRESHARED_KEYS?.split(",")[0];
  const response = await fetch(new URL(path, fgaUrl()), {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  }).catch((error: Error) => { throw new FgaError(`OpenFGA didn't answer: ${error.message}`); });
  const text = await response.text();
  if (!response.ok) throw new FgaError(`OpenFGA refused ${path.split("/").at(-1)}: ${response.status} ${text.slice(0, 500)}`, response.status);
  return (text ? JSON.parse(text) : {}) as T;
}

export const createStore = async (name: string) => (await call<{ id: string }>("stores", { name })).id;
export const writeModel = async (storeId: string, model: unknown) => (await call<{ authorization_model_id: string }>(`stores/${storeId}/authorization-models`, model)).authorization_model_id;

/** Writing what is there, or deleting what isn't, is fine, so the same change can be sent twice. At most 100 at a time. */
export const writeTuples = ({ storeId, modelId }: FgaStore, writes: Tuple[], deletes: Tuple[]) => call(`stores/${storeId}/write`, {
  authorization_model_id: modelId,
  ...(writes.length && { writes: { tuple_keys: writes, on_duplicate: "ignore" } }),
  ...(deletes.length && { deletes: { tuple_keys: deletes, on_missing: "ignore" } }),
});

// Answers aren't cached here, and this also asks OpenFGA to skip its own caches, in case someone turns those on. So what
// someone loses is gone with their next request.
const consistency = "HIGHER_CONSISTENCY";
export const check = async ({ storeId, modelId }: FgaStore, tuple: Tuple) =>
  (await call<{ allowed?: boolean }>(`stores/${storeId}/check`, { authorization_model_id: modelId, tuple_key: tuple, consistency })).allowed === true;

/** The ids of everything of a type that the user has this relation to. OpenFGA stops at 1000. */
export const listObjects = async ({ storeId, modelId }: FgaStore, user: string, relation: string, type: string) =>
  (await call<{ objects?: string[] }>(`stores/${storeId}/list-objects`, { authorization_model_id: modelId, user, relation, type, consistency })).objects?.map((object) => object.slice(type.length + 1)) ?? [];

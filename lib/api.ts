import { InputError, NotFoundError, errorMessage } from "./errors";

/** Runs a route handler body and maps errors to JSON responses. */
export async function handle(fn: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await fn());
  } catch (e) {
    if (e instanceof InputError) return Response.json({ error: e.message }, { status: 400 });
    if (e instanceof NotFoundError) return Response.json({ error: e.message }, { status: 404 });
    console.error(e);
    return Response.json({ error: errorMessage(e) }, { status: 500 });
  }
}

/** Reads a JSON body, treating an empty or invalid body as a 400. */
export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new InputError("Request body must be JSON");
  }
}

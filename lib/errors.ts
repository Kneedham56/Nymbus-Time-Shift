/** A bad request from the user. API routes return these as HTTP 400. */
export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InputError";
  }
}

/** API routes return these as HTTP 404. */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/** A scheduled job failed. The day was rolled back. */
export class JobError extends Error {
  constructor(
    public readonly jobName: string,
    public readonly date: string,
    public readonly accountNumber: string | null,
    public readonly detail: string
  ) {
    super(`Job ${jobName} failed on ${date}${accountNumber ? ` for ${accountNumber}` : ""}: ${detail}`);
    this.name = "JobError";
  }
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

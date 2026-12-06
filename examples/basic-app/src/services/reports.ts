export type ReportFormat = "csv" | "pdf";

export interface ReportInput {
  title: string;
  format: ReportFormat;
}

export interface ReportArtifact {
  id: string;
  key: string;
  title: string;
  format: ReportFormat;
}

/** The storage facet as the route receives it from `withStorage`. */
export interface ReportStorage {
  put: (key: string, body: unknown) => Promise<string>;
}

/**
 * Domain logic for building a report artifact.
 *
 * Takes plain values rather than the route's facets, so a background job or another route can call it
 * without synthesising a `req`. The handler that calls this stays a translation: validate, delegate,
 * reply.
 */
export async function createReport(
  storage: ReportStorage,
  requestId: string,
  input: ReportInput,
): Promise<ReportArtifact> {
  const key = await storage.put(`reports/${requestId}.${input.format}`, input);

  return { id: requestId, key, title: input.title, format: input.format };
}

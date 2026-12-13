export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, options);
  if (!response.ok) {
    const body = await response
      .json()
      .catch(() => ({ detail: `Request failed (${response.status})` }));
    throw new ApiError(
      typeof body.detail === "string"
        ? body.detail
        : JSON.stringify(body.detail),
      response.status,
    );
  }
  return response.json();
}
export const json = (value: unknown, method = "POST"): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(value),
});
export async function exportBlob(
  project: unknown,
  format: string,
  paper = "letter",
  part = "concert",
  style: {
    nashville?: boolean;
    simple?: boolean;
    simpleStyle?: string;
    rhythm?: boolean;
    firstBar?: number;
    arrangement?: boolean;
    condensed?: boolean;
  } = {},
) {
  const query = new URLSearchParams({ paper, part });
  if (style.simple) {
    query.set("simple", "true");
    query.set("simple_style", style.simpleStyle ?? "numbers");
  }
  if (style.nashville) query.set("nashville", "true");
  if (style.rhythm) query.set("rhythm", "true");
  if (style.arrangement) query.set("arrangement", "true");
  if (style.condensed) query.set("condensed", "true");
  if (style.firstBar && style.firstBar > 1)
    query.set("first_bar", String(style.firstBar));
  const response = await fetch(`/api/export/${format}?${query}`, json(project));
  if (!response.ok) {
    const body = await response.json();
    throw new Error(body.detail || "Export failed");
  }
  return response.blob();
}

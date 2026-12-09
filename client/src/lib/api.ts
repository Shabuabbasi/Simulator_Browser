import type {
  HistoryPage,
  Person,
  PreviewResult,
  PublishInput,
  PublishResult,
  SessionView,
  SiteSummary,
  Via,
} from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const text = await res.text();
  const body = text ? safeJson(text) : null;
  if (!res.ok) {
    const raw = (body as { message?: string | string[] } | null)?.message;
    const message = Array.isArray(raw) ? raw.join(", ") : (raw ?? `Request failed (${res.status})`);
    throw new ApiError(res.status, message);
  }
  return body as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const person = (id: string) => `/people/${encodeURIComponent(id)}`;

export const api = {
  people: () => request<Person[]>("/people"),
  sites: () => request<SiteSummary[]>("/sites"),
  session: (id: string) => request<SessionView>(`${person(id)}/session`),
  navigate: (id: string, address: string, via: Via, rev?: number) =>
    request<SessionView>(`${person(id)}/navigate`, { method: "POST", body: JSON.stringify({ address, via, rev }) }),
  search: (id: string, q: string, rev?: number) =>
    request<SessionView>(`${person(id)}/search`, { method: "POST", body: JSON.stringify({ q, rev }) }),
  back: (id: string, rev?: number) =>
    request<SessionView>(`${person(id)}/back`, { method: "POST", body: JSON.stringify({ rev }) }),
  forward: (id: string, rev?: number) =>
    request<SessionView>(`${person(id)}/forward`, { method: "POST", body: JSON.stringify({ rev }) }),
  saveScroll: (id: string, entryId: string, y: number, keepalive = false) =>
    request<{ saved: boolean }>(`${person(id)}/session/scroll`, {
      method: "PATCH",
      body: JSON.stringify({ entryId, y }),
      keepalive,
    }),
  history: (id: string, before?: string, limit = 40) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (before) qs.set("before", before);
    return request<HistoryPage>(`${person(id)}/history?${qs}`);
  },
  publish: (input: PublishInput) => request<PublishResult>("/sites", { method: "POST", body: JSON.stringify(input) }),
  preview: (input: Pick<PublishInput, "address" | "html" | "title">) =>
    request<PreviewResult>("/sites/preview", { method: "POST", body: JSON.stringify(input) }),
};

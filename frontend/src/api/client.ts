const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
const TOKEN_KEY = 'hirerank-token';

export type Requirement = { skill: string; weight: number; must_have: boolean };

export type Job = {
  id: number;
  title: string;
  location: string;
  remote_ok: boolean;
  min_years: number;
  ideal_years: number;
  weight_skills: number;
  weight_experience: number;
  weight_location: number;
  requirements: Requirement[];
  created_at: string;
  updated_at: string;
};
export type JobInput = Omit<Job, 'id' | 'created_at' | 'updated_at'>;

export type Candidate = {
  id: number;
  name: string;
  email: string;
  location: string;
  years_experience: number;
  open_to_remote: boolean;
  skills: string[];
};
export type CandidateInput = Omit<Candidate, 'id'>;

export type Weights = { skills: number; experience: number; location: number };
export type ComponentScore = { score: number; points: number; max_points: number };
export type RankResult = {
  id: number;
  name: string;
  total: number;
  disqualified: boolean;
  components: Record<keyof Weights, ComponentScore>;
  matched_skills: string[];
  missing_skills: string[];
  reasons: string[];
};
export type Ranking = {
  results: RankResult[];
  meta: { cache: 'hit' | 'miss'; ms: number; count: number; weights: Weights };
};
export type Page<T> = { count: number; next: string | null; previous: string | null; results: T[] };
export type ImportResult = {
  created: number;
  updated: number;
  errors: { row: number; errors: Record<string, string[]> }[];
};
export type Skill = { id: number; name: string };

export type FieldErrors = Record<string, unknown>;

export class ApiError extends Error {
  status: number;
  data: FieldErrors;

  constructor(status: number, data: FieldErrors) {
    const detail = typeof data.detail === 'string' ? data.detail : undefined;
    super(detail ?? (status === 400 ? 'Please check the highlighted fields.' : `Request failed (${status}).`));
    this.status = status;
    this.data = data;
  }
}

/** First error message for a field, from DRF's {field: ["msg"]} shape. */
export function fieldError(err: unknown, field: string): string | undefined {
  if (!(err instanceof ApiError)) return undefined;
  const value = err.data[field];
  return Array.isArray(value) && typeof value[0] === 'string' ? value[0] : undefined;
}

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set('Authorization', `Token ${token}`);
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json');

  const res = await fetch(`${BASE}/api${path}`, { ...init, headers });
  if (res.status === 401) {
    clearToken();
    if (window.location.pathname !== '/') window.location.assign('/');
  }
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({})));
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const api = {
  guest: () => request<{ token: string }>('/auth/guest/', { method: 'POST' }),
  skills: (search: string) => request<Skill[]>(`/skills/?${new URLSearchParams({ search })}`),

  jobs: () => request<Job[]>('/jobs/'),
  job: (id: number) => request<Job>(`/jobs/${id}/`),
  createJob: (data: JobInput) => request<Job>('/jobs/', json('POST', data)),
  updateJob: (id: number, data: Partial<JobInput>) => request<Job>(`/jobs/${id}/`, json('PATCH', data)),
  ranking: (id: number, w: Weights) =>
    request<Ranking>(`/jobs/${id}/ranking/?${new URLSearchParams(Object.entries(w).map(([k, v]) => [k, String(v)]))}`),

  candidates: (params: { page: number; search: string; ordering: string }) =>
    request<Page<Candidate>>(
      `/candidates/?${new URLSearchParams({ page: String(params.page), search: params.search, ordering: params.ordering })}`,
    ),
  createCandidate: (data: CandidateInput) => request<Candidate>('/candidates/', json('POST', data)),
  updateCandidate: (id: number, data: CandidateInput) => request<Candidate>(`/candidates/${id}/`, json('PATCH', data)),
  deleteCandidate: (id: number) => request<void>(`/candidates/${id}/`, { method: 'DELETE' }),
  importCandidates: (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return request<ImportResult>('/candidates/import/', { method: 'POST', body });
  },
};

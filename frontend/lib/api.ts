import axios, { isAxiosError } from "axios";
import type { Message } from "@/lib/ask";

// Normal JSON calls to the backend. The streaming one is in ask.ts.

// NEXT_PUBLIC_: Next.js only puts variables with this prefix in browser code
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// withCredentials: the backend is on another port, so the browser only sends and
// stores our sign-in cookies when asked to
const api = axios.create({ baseURL: API_URL, withCredentials: true });

let refreshing: Promise<boolean> | null = null;

/** Get a new access token after a 401; false when the user has to sign in again.
 * Requests that fail together share one refresh. */
export function refreshAccessToken() {
  // axios, not api: a 401 from the refresh itself must not start another refresh
  refreshing ??= axios
    .post(`${API_URL}/auth/refresh`, null, { withCredentials: true })
    .then(
      () => true,
      () => false,
    )
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// The access token lasts 15 minutes. On a 401, renew it and send the request again,
// once: the second try goes through axios, which doesn't have this interceptor.
api.interceptors.response.use(undefined, async (error) => {
  if (
    isAxiosError(error) &&
    error.config &&
    error.response?.status === 401 &&
    (await refreshAccessToken())
  ) {
    return axios.request(error.config);
  }
  throw error;
});

// Same shape as RepoResponse in backend/schemas.py
export type Repo = {
  repository_id: string;
  owner: string;
  name: string;
  default_branch: string;
  snapshot_id: string;
  commit_sha: string;
  job_id: string;
  state: "queued" | "processing" | "completed" | "failed";
  // Waiting for tomorrow's embedding quota. Its chat is open: see worker.py's pause()
  paused: boolean;
};

// Every backend response is wrapped: { success, message, data }
type ApiResponse<T> = { success: boolean; message: string; data: T };

// Same shape as UserResponse in backend/schemas.py
export type User = { id: string; username: string; avatar_url: string };

// A page to visit, not a request to send: the user has to see GitHub's own page
export const SIGN_IN_URL = `${API_URL}/auth/github`;

/** Who is signed in, or null for nobody. The cookies can't be read here, so we ask. */
export async function getMe() {
  try {
    const response = await api.get<ApiResponse<User>>("/auth/me");
    return response.data.data;
  } catch (error) {
    // Still a 401 after trying to renew the access token: a normal answer here
    if (isAxiosError(error) && error.response?.status === 401) return null;
    throw error;
  }
}

export async function signOut() {
  await api.post("/auth/sign-out");
}

export async function listRepos() {
  const response = await api.get<ApiResponse<Repo[]>>("/repos");
  return response.data.data;
}

export async function getRepo(owner: string, name: string) {
  const response = await api.get<ApiResponse<Repo>>(`/repos/${owner}/${name}`);
  return response.data.data;
}

export async function addRepo(url: string) {
  const response = await api.post<ApiResponse<Repo>>("/repos", { url });
  return response.data.data;
}

// Same shape as ConversationResponse in backend/schemas.py
export type Conversation = { id: string; title: string; created_at: string };

/** A repo's chats, newest first: the sidebar. */
export async function listConversations(owner: string, name: string) {
  const response = await api.get<ApiResponse<Conversation[]>>(
    `/repos/${owner}/${name}/conversations`,
  );
  return response.data.data;
}

/** A saved chat's messages, oldest first. */
export async function getMessages(conversationId: string) {
  const response = await api.get<ApiResponse<Message[]>>(
    `/conversations/${conversationId}/messages`,
  );
  return response.data.data;
}

/** Worth waiting for. Not when paused: that takes until tomorrow. */
export function isIndexing(repo: Repo) {
  return (
    !repo.paused && (repo.state === "queued" || repo.state === "processing")
  );
}

export function repoPath(repo: Pick<Repo, "owner" | "name">) {
  return `/repos/${repo.owner}/${repo.name}`;
}

/** The backend's own message when it sent one ("That's not a repository URL…"). */
export function errorMessage(error: unknown) {
  if (isAxiosError(error) && error.response?.data?.message) {
    return String(error.response.data.message);
  }
  return "Can't reach the server. Check your connection, then try again.";
}

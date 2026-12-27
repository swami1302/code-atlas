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

/** Get a new access token after a 401; false when the user has to sign in again. Throws
 * when the server can't answer: that says nothing about who is signed in.
 * Requests that fail together share one refresh. */
export function refreshAccessToken() {
  // axios, not api: a 401 from the refresh itself must not start another refresh
  refreshing ??= axios
    .post(`${API_URL}/auth/refresh`, null, { withCredentials: true })
    .then(
      () => true,
      (error) => {
        if (isAxiosError(error) && error.response?.status === 401) return false;
        throw error;
      },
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
  state: "queued" | "processing" | "completed" | "failed" | "cancelled";
  // Waiting for tomorrow's embedding quota. Its chat is open: see worker.py's pause()
  paused: boolean;
  // Its chat is open. Also while a newer commit is being indexed.
  searchable: boolean;
  indexed_at: string | null; // only when completed
  chats: number | null; // only counted in the list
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

// Same shape as UsageResponse in backend/schemas.py
export type Usage = {
  questions: number;
  questions_limit: number;
  repos: number;
  repos_limit: number;
};

/** What the user did in the last 24 hours, and how much is allowed. */
export async function getUsage() {
  const response = await api.get<ApiResponse<Usage>>("/usage");
  return response.data.data;
}

export async function listRepos() {
  const response = await api.get<ApiResponse<Repo[]>>("/repos");
  return response.data.data;
}

export async function getRepo(owner: string, name: string) {
  const response = await api.get<ApiResponse<Repo>>(`/repos/${owner}/${name}`);
  return response.data.data;
}

// Same shape as GitHubRepo in backend/github.py
export type GitHubRepo = {
  owner: string;
  name: string;
  description: string | null;
  language: string | null;
  pushed_at: string | null;
};

/** The signed-in user's own public repos on GitHub, last pushed first. */
export async function listGitHubRepos() {
  const response = await api.get<ApiResponse<GitHubRepo[]>>("/github-repos");
  return response.data.data;
}

/** Add a repo to the user's list, by its URL or as owner/name. */
export async function addRepo(url: string) {
  const response = await api.post<ApiResponse<Repo>>("/repos", { url });
  return response.data.data;
}

/** Stop a repo's indexing. Adding the repo again continues it. */
export async function cancelRepo(repo: Repo) {
  const response = await api.post<ApiResponse<Repo>>(
    `/repos/${repo.owner}/${repo.name}/cancel`,
  );
  return response.data.data;
}

/** Take a repo out of the user's list, and erase their chats about it. */
export async function deleteRepo(repo: Repo) {
  await api.delete(`/repos/${repo.owner}/${repo.name}`);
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

/** Erase a chat for good. Its questions still count towards the daily limit. */
export async function deleteConversation(conversationId: string) {
  await api.delete(`/conversations/${conversationId}`);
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

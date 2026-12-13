import axios, { isAxiosError } from "axios";
import type { Message } from "@/lib/ask";

// Normal JSON calls to the backend. The streaming one is in ask.ts.

// NEXT_PUBLIC_: Next.js only puts variables with this prefix in browser code
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const api = axios.create({ baseURL: API_URL });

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
};

// Every backend response is wrapped: { success, message, data }
type ApiResponse<T> = { success: boolean; message: string; data: T };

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

export function isIndexing(repo: Repo) {
  return repo.state === "queued" || repo.state === "processing";
}

export function repoPath(repo: Pick<Repo, "owner" | "name">) {
  return `/repos/${repo.owner}/${repo.name}`;
}

/** The backend's own message when it sent one ("Not a GitHub repository URL"). */
export function errorMessage(error: unknown) {
  if (isAxiosError(error) && error.response?.data?.message) {
    return String(error.response.data.message);
  }
  return "Can't reach the server.";
}

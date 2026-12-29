import type { BatchDraft, DashboardData } from "../model";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");
export const CONTRACT_PENDING =
  "Backend integration pending: API_CONTRACT.md is not available. No live request has been made.";

// Intentionally no guessed URLs or wire payloads. Implement this boundary using
// API_CONTRACT.md, mapping documented responses to the UI models in model.ts.
export interface BackendAdapter {
  loadDashboard(signal?: AbortSignal): Promise<DashboardData>;
  registerBatch(draft: BatchDraft, signal?: AbortSignal): Promise<void>;
  uploadImage(batchId: string, file: File, signal?: AbortSignal): Promise<void>;
}

export const backend: BackendAdapter = {
  async loadDashboard() {
    throw new Error(CONTRACT_PENDING);
  },
  async registerBatch() {
    throw new Error(CONTRACT_PENDING);
  },
  async uploadImage() {
    throw new Error(CONTRACT_PENDING);
  },
};

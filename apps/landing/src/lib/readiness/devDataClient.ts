import { getDevOsSession } from "./devKanbanClient";

export async function fetchDevData<T>(signal: AbortSignal, search = ""): Promise<T> {
  const session = await getDevOsSession();
  if (!session) throw new Error("Login admin diperlukan.");

  const response = await fetch(`/api/admin/dev-data${search}`, {
    cache: "no-store", signal, headers: { Authorization: `Bearer ${session.token}` },
  }).catch(() => null);
  if (!response) throw new Error("Tidak dapat terhubung ke Developer OS.");
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) throw new Error(body?.error || "Data Developer OS gagal dimuat.");
  return body;
}

import { getSupabaseClient } from "@/lib/supabase/client";
import { createDevOsClient } from "../../../../../packages/dev-os/src/client";

export async function getDevOsSession() {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session ? { id: data.session.user.id, token: data.session.access_token } : null;
}

export function createDevKanbanClient(data: Pick<Parameters<typeof createDevOsClient>[0], "modules" | "snapshot" | "reports">) {
  return createDevOsClient({
    ...data,
    url: "",
    session: getDevOsSession,
    verify: async () => {
      const current = await getDevOsSession();
      const client = getSupabaseClient();
      if (!current || !client) return null;
      const { data } = await client.rpc("is_super_admin");
      return data === true ? current : null;
    },
  });
}

"use client";

import { useEffect, useState } from "react";
import type { CommandCenterData } from "@/lib/readiness/commandCenter";
import { fetchDevData } from "@/lib/readiness/devDataClient";
import DeveloperCommandCenter from "./DeveloperCommandCenter";

export default function DeveloperCommandCenterLoader() {
  const [data, setData] = useState<CommandCenterData>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    fetchDevData<{ data: CommandCenterData }>(request.signal).then(result => {
      if (!request.signal.aborted) setData(result.data);
    }).catch(reason => {
      if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : "Data Developer OS gagal dimuat.");
    });
    return () => request.abort();
  }, [attempt]);

  if (data) return <DeveloperCommandCenter data={data} />;
  return <section className="dev-os grid h-full place-content-center p-6 text-center" aria-label="Developer Command Center">
    {error ? <div>
      <p role="alert">{error}</p>
      <button type="button" className="dev-os-primary mt-3" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Coba lagi</button>
    </div> : <p role="status">Memuat data Developer OS…</p>}
  </section>;
}

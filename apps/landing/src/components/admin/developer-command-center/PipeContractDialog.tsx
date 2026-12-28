import * as Dialog from "@radix-ui/react-dialog";
import React from "react";
import { appArtboards, type AppConnection } from "../../../../../../packages/dev-os/src/pipeGraph";
import type { FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { connectionStatus, statusLabel, type CanvasTarget } from "./pipeCanvasLayout";

export default function PipeContractDialog({ target, onChange, onRestoreFocus, connections, onFix, onKanban, onCopy, pending }: {
  target: CanvasTarget;
  onChange: (target?: CanvasTarget) => void;
  onRestoreFocus: () => void;
  connections: readonly AppConnection[];
  onFix?: (target: FixTarget) => void;
  onKanban?: (connection?: AppConnection, artboardId?: string) => Promise<boolean>;
  onCopy?: (value: string, label: string) => Promise<void>;
  pending: boolean;
}) {
  const connection = target.type === "connection" ? target.item : undefined;
  const board = target.type === "artboard" ? target.item : undefined;

  function openPrompt(fix: FixTarget) {
    onChange();
    onFix?.(fix);
  }

  async function sendToKanban(item?: AppConnection, artboardId?: string) {
    if (await onKanban?.(item, artboardId)) onChange();
  }

  return <Dialog.Root open onOpenChange={open => { if (!open) onChange(); }}>
    <Dialog.Overlay className="dev-os-contract-backdrop" />
    <Dialog.Content className="dev-os-contract pipe-contract" onCloseAutoFocus={event => {
      event.preventDefault();
      onRestoreFocus();
    }}>
      <header><div>
        <Dialog.Title>{connection ? "Kontrak integrasi FE dan BE" : "Inspeksi modul dan sambungan"}</Dialog.Title>
        <Dialog.Description>{connection ? `${connection.from} → ${connection.to} · ${connection.protocol}` : board?.route}</Dialog.Description>
      </div><Dialog.Close type="button" aria-label="Tutup">×</Dialog.Close></header>
      {connection && <>
        <div className="dev-os-contract-columns">
          <article><h3>Frontend (FE) · {statusLabel[connection.feStatus]}</h3><p>{connection.evidence}</p>
            <ul>{connection.paths.map(path => <li key={path}><code>{path}</code>
              {onCopy && <button type="button" onClick={() => void onCopy(path, "Lokasi berkas")}>Salin</button>}
            </li>)}</ul><p>Data yang dikirim dan status mengikuti bukti pada protokol sumber.</p>
          </article>
          <article><h3>Backend, basis data dan tes (BE / RLS) · {statusLabel[connection.beStatus]}</h3>
            <p>Indeks sistem mencatat titik akses, tabel, dan migrasi yang tersedia.</p>
            <p>Kendala terkait: {connection.blockers.length ? connection.blockers.join(", ") : "tidak terpetakan"}</p>
            <p>Indeks kode belum memastikan status peluncuran.</p>
          </article>
        </div>
        <footer>
          {onKanban && <button type="button" disabled={pending} onClick={() => void sendToKanban(connection)}>Masuk Kanban</button>}
          {onCopy && <>
            <button type="button" onClick={() => void onCopy(`Periksa FE ${connection.title}: ${connection.paths.join(", ") || "Telusuri komponen dan catat bukti koneksi langsung terlebih dahulu."}`, "Prompt perbaikan FE")}>Salin prompt FE</button>
            <button type="button" onClick={() => void onCopy(`Periksa BE/DB ${connection.title}: ${connection.protocol}. Jika belum ada bukti langsung, telusuri layanan, tabel, atau kebijakan terkait sebelum mengubah kode.`, "Prompt perbaikan BE/DB")}>Salin prompt BE/DB</button>
          </>}
          {onFix && <button type="button" onClick={() => openPrompt({ selection: { kind: "pipe", item: {
            id: connection.id, title: connection.title, description: connection.evidence, moduleCode: appArtboards.find(item => item.id === connection.from)?.moduleCode,
            checks: [], codePaths: connection.paths, docPaths: [], group: "Kanvas", status: connectionStatus(connection), nodes: [], edges: [],
          } } })}>Buka penyunting prompt FE dan BE</button>}
        </footer>
      </>}
      {board && <>
        <div className="dev-os-contract-columns">
          <article><h3>{board.label} · {board.route}</h3><p>Modul {board.moduleCode} · folder dan berkas sumber mengikuti indeks sistem.</p>
            <ul>{board.features.map(item => <li key={item}>{item}</li>)}</ul><p>Skor lima lapisan mengikuti catatan kesiapan modul.</p>
          </article>
          <article><h3>Sambungan masuk dan keluar</h3>
            {connections.filter(item => item.from === board.id || item.to === board.id).map(item =>
              <button type="button" className="dev-os-port-row" key={item.id} onClick={() => onChange({ type: "connection", item })}>
                {item.from} → {item.to} · FE {statusLabel[item.feStatus]} / BE {statusLabel[item.beStatus]}
              </button>)}
          </article>
        </div>
        <footer>
          {onKanban && <button type="button" disabled={pending} onClick={() => void sendToKanban(undefined, board.id)}>Masuk Kanban</button>}
          {onFix && <button type="button" onClick={() => openPrompt({ selection: { kind: "feature", moduleCode: board.moduleCode,
            item: { id: board.moduleCode, name: board.title, level: "L2", moduleCode: board.moduleCode },
          } })}>Buat prompt modul</button>}
        </footer>
      </>}
    </Dialog.Content>
  </Dialog.Root>;
}

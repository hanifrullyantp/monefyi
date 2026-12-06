import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AgentId } from '@agent-core/agentSpec';
import type { AgentNodeStatus, AgentNodeVisualState } from '../../services/agentOfficeService';

interface AgentOfficeAtomCanvasProps {
  agents: AgentNodeStatus[];
  selectedAgentId: AgentId;
  onSelectAgent: (id: AgentId) => void;
  killSwitch: boolean;
}

const STATE_COLORS: Record<AgentNodeVisualState, { hex: number; css: string; badge: string; label: string }> = {
  working: {
    hex: 0x059669,
    css: '#059669',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
    label: 'Bekerja',
  },
  alert: {
    hex: 0xd97706,
    css: '#D97706',
    badge: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
    label: 'Butuh Pemilik',
  },
  idle: {
    hex: 0x0284c7,
    css: '#0284C7',
    badge: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
    label: 'Siaga',
  },
  killed: {
    hex: 0xdc2626,
    css: '#DC2626',
    badge: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
    label: 'Dimatikan',
  },
};

const SPOKE_ORDER: AgentId[] = ['project', 'finance', 'hr', 'purchasing', 'cs'];

function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

function nodeShortLabel(id: AgentId): string {
  switch (id) {
    case 'manager': return 'GM';
    case 'project': return 'Proyek';
    case 'finance': return 'Keuangan';
    case 'hr': return 'HR';
    case 'purchasing': return 'Purchasing';
    case 'cs': return 'CS';
  }
}

export default function AgentOfficeAtomCanvas({
  agents,
  selectedAgentId,
  onSelectAgent,
  killSwitch,
}: AgentOfficeAtomCanvasProps) {
  const [webglCapable] = useState<boolean>(() => detectWebGLSupport());
  const [mode, setMode] = useState<'3d' | '2d'>(() => (detectWebGLSupport() ? '3d' : '2d'));
  const [webglFailed, setWebglFailed] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelectAgent);
  onSelectRef.current = onSelectAgent;

  const effectiveMode = mode === '3d' && webglCapable && !webglFailed ? '3d' : '2d';

  const agentMap = useMemo(() => {
    const map = new Map<AgentId, AgentNodeStatus>();
    for (const a of agents) map.set(a.id, a);
    return map;
  }, [agents]);

  useEffect(() => {
    if (effectiveMode !== '3d') return;
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglFailed(true);
      setMode('2d');
      return;
    }

    const width = Math.max(280, container.clientWidth || 560);
    const height = Math.max(240, container.clientHeight || 320);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 3.6, 8.8);
    camera.lookAt(0, 0, 0);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0xe2f8f0, 1.35);
    dirLight.position.set(5, 8, 6);
    scene.add(dirLight);

    const disposables: Array<{ dispose: () => void }> = [];
    const pickableMeshes: THREE.Mesh[] = [];
    const spokeEntries: Array<{
      id: AgentId;
      mesh: THREE.Mesh;
      ring: THREE.Mesh;
      line: THREE.Line;
      baseAngle: number;
    }> = [];

    // Cincin orbit statis
    const orbitGeo = new THREE.TorusGeometry(3.2, 0.025, 12, 96);
    const orbitMat = new THREE.MeshBasicMaterial({
      color: killSwitch ? 0x991b1b : 0x334155,
      transparent: true,
      opacity: 0.7,
    });
    const orbitRing = new THREE.Mesh(orbitGeo, orbitMat);
    orbitRing.rotation.x = Math.PI / 2;
    scene.add(orbitRing);
    disposables.push(orbitGeo, orbitMat);

    // Inti Hub General Manager
    const managerNode = agentMap.get('manager');
    const managerState: AgentNodeVisualState = killSwitch ? 'killed' : (managerNode?.state ?? 'idle');
    const hubGeo = new THREE.SphereGeometry(selectedAgentId === 'manager' ? 0.92 : 0.8, 28, 28);
    const hubMat = new THREE.MeshStandardMaterial({
      color: STATE_COLORS[managerState].hex,
      emissive: STATE_COLORS[managerState].hex,
      emissiveIntensity: selectedAgentId === 'manager' ? 0.45 : 0.22,
      roughness: 0.3,
      metalness: 0.25,
    });
    const hubMesh = new THREE.Mesh(hubGeo, hubMat);
    hubMesh.userData.agentId = 'manager' satisfies AgentId;
    scene.add(hubMesh);
    pickableMeshes.push(hubMesh);
    disposables.push(hubGeo, hubMat);

    const haloGeo = new THREE.TorusGeometry(1.18, 0.03, 12, 64);
    const haloMat = new THREE.MeshBasicMaterial({
      color: selectedAgentId === 'manager' ? 0xfbbf24 : STATE_COLORS[managerState].hex,
      transparent: true,
      opacity: selectedAgentId === 'manager' ? 0.95 : 0.45,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.rotation.x = Math.PI / 2.6;
    scene.add(haloMesh);
    disposables.push(haloGeo, haloMat);

    // 5 Spesialis Orbit
    const radius = 3.2;
    SPOKE_ORDER.forEach((id, idx) => {
      const node = agentMap.get(id);
      const state: AgentNodeVisualState = killSwitch ? 'killed' : (node?.state ?? 'idle');
      const baseAngle = (idx / SPOKE_ORDER.length) * Math.PI * 2 - Math.PI / 2;
      const isSelected = selectedAgentId === id;

      const sphereGeo = new THREE.SphereGeometry(isSelected ? 0.54 : 0.44, 22, 22);
      const sphereMat = new THREE.MeshStandardMaterial({
        color: STATE_COLORS[state].hex,
        emissive: STATE_COLORS[state].hex,
        emissiveIntensity: isSelected ? 0.55 : 0.22,
        roughness: 0.35,
        metalness: 0.2,
      });
      const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
      sphereMesh.userData.agentId = id;
      const x = Math.cos(baseAngle) * radius;
      const z = Math.sin(baseAngle) * radius;
      sphereMesh.position.set(x, 0, z);
      scene.add(sphereMesh);
      pickableMeshes.push(sphereMesh);
      disposables.push(sphereGeo, sphereMat);

      const selRingGeo = new THREE.TorusGeometry(0.68, 0.03, 10, 48);
      const selRingMat = new THREE.MeshBasicMaterial({
        color: isSelected ? 0xfbbf24 : STATE_COLORS[state].hex,
        transparent: true,
        opacity: isSelected ? 0.95 : 0.25,
      });
      const selRing = new THREE.Mesh(selRingGeo, selRingMat);
      selRing.rotation.x = Math.PI / 2;
      selRing.position.copy(sphereMesh.position);
      scene.add(selRing);
      disposables.push(selRingGeo, selRingMat);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(x, 0, z),
      ]);
      const lineMat = new THREE.LineBasicMaterial({
        color: isSelected ? 0xfbbf24 : STATE_COLORS[state].hex,
        transparent: true,
        opacity: killSwitch ? 0.2 : isSelected ? 0.85 : 0.45,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      scene.add(line);
      disposables.push(lineGeo, lineMat);

      spokeEntries.push({ id, mesh: sphereMesh, ring: selRing, line, baseAngle });
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const handlePointerDown = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      const picked = hits[0]?.object?.userData?.agentId as AgentId | undefined;
      if (picked) {
        onSelectRef.current(picked);
      }
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(280, Math.round(entry.contentRect.width));
      const h = Math.max(240, Math.round(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let phase = 0;
    const renderFrame = () => {
      if (!killSwitch) {
        phase += 0.0045;
        haloMesh.rotation.z += 0.008;
        hubMesh.scale.setScalar(1 + Math.sin(phase * 3) * 0.03);
        for (const entry of spokeEntries) {
          const angle = entry.baseAngle + phase * 0.35;
          const x = Math.cos(angle) * radius;
          const z = Math.sin(angle) * radius;
          const y = Math.sin(angle * 2 + phase * 2) * 0.16;
          entry.mesh.position.set(x, y, z);
          entry.ring.position.set(x, y, z);
          const posAttr = entry.line.geometry.getAttribute('position') as THREE.BufferAttribute;
          posAttr.setXYZ(1, x, y, z);
          posAttr.needsUpdate = true;
        }
      }
      renderer.render(scene, camera);
      if (!killSwitch) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [agentMap, effectiveMode, killSwitch, selectedAgentId]);

  const managerNode = agentMap.get('manager');
  const managerState: AgentNodeVisualState = killSwitch ? 'killed' : (managerNode?.state ?? 'idle');

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950 text-white overflow-hidden shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/80 bg-slate-900/70">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <span>⚛️ Kantor Agen Froyek (Hub &amp; Spoke)</span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${STATE_COLORS[managerState].badge}`}>
              {killSwitch ? 'KILL SWITCH AKTIF' : `${agents.length} Agen Aktif`}
            </span>
          </h2>
          <p className="text-[11px] text-slate-400">
            Klik inti GM atau salah satu dari 5 agen spesialis untuk memeriksa status &amp; antrean kerjanya.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!webglCapable || webglFailed}
            onClick={() => setMode('3d')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
              effectiveMode === '3d'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 disabled:opacity-40'
            }`}
          >
            Mode 3D
          </button>
          <button
            type="button"
            onClick={() => setMode('2d')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
              effectiveMode === '2d'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
            }`}
          >
            Mode 2D
          </button>
        </div>
      </div>

      {effectiveMode === '3d' ? (
        <div
          ref={containerRef}
          data-testid="agent-office-3d-canvas"
          className="w-full h-[270px] sm:h-[330px] cursor-pointer relative bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950"
          aria-label="Kanvas 3D Kantor Agen"
        />
      ) : (
        <div
          data-testid="agent-office-2d-canvas"
          className="w-full h-[270px] sm:h-[330px] flex items-center justify-center bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 px-2"
        >
          <svg
            viewBox="0 0 560 320"
            className="w-full h-full max-w-[560px]"
            role="img"
            aria-label="Diagram Orbit Kantor Agen 2D"
          >
            <circle
              cx="280"
              cy="160"
              r="112"
              fill="none"
              stroke={killSwitch ? '#7F1D1D' : '#334155'}
              strokeWidth="1.5"
              strokeDasharray="5 5"
            />
            {SPOKE_ORDER.map((id, idx) => {
              const angle = (idx / SPOKE_ORDER.length) * Math.PI * 2 - Math.PI / 2;
              const x = 280 + Math.cos(angle) * 112;
              const y = 160 + Math.sin(angle) * 112;
              const node = agentMap.get(id);
              const state: AgentNodeVisualState = killSwitch ? 'killed' : (node?.state ?? 'idle');
              const isSelected = selectedAgentId === id;
              const color = STATE_COLORS[state].css;
              return (
                <g
                  key={id}
                  onClick={() => onSelectAgent(id)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                >
                  <line
                    x1="280"
                    y1="160"
                    x2={x}
                    y2={y}
                    stroke={isSelected ? '#FBBF24' : color}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                    strokeOpacity={killSwitch ? 0.3 : 0.7}
                  />
                  {isSelected && (
                    <circle cx={x} cy={y} r="31" fill="none" stroke="#FBBF24" strokeWidth="2.5" />
                  )}
                  <circle cx={x} cy={y} r="24" fill={color} fillOpacity={0.92} />
                  <text
                    x={x}
                    y={y + 4}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="10"
                    fontWeight="700"
                  >
                    {nodeShortLabel(id)}
                  </text>
                  {(node?.pendingInboxCount ?? 0) > 0 && (
                    <g>
                      <circle cx={x + 18} cy={y - 18} r="9" fill="#F59E0B" />
                      <text x={x + 18} y={y - 15} textAnchor="middle" fill="#0F172A" fontSize="9" fontWeight="800">
                        {node?.pendingInboxCount}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            <g
              onClick={() => onSelectAgent('manager')}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
            >
              {selectedAgentId === 'manager' && (
                <circle cx="280" cy="160" r="42" fill="none" stroke="#FBBF24" strokeWidth="3" />
              )}
              <circle
                cx="280"
                cy="160"
                r="34"
                fill={STATE_COLORS[managerState].css}
                fillOpacity={0.95}
              />
              <text x="280" y="157" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="800">
                GM
              </text>
              <text x="280" y="170" textAnchor="middle" fill="#E2E8F0" fontSize="8">
                Hub Inti
              </text>
            </g>
          </svg>
        </div>
      )}

      {/* Pill Selector Aksesibel untuk Semua 6 Agen */}
      <div className="px-3 py-2.5 border-t border-slate-800/80 bg-slate-900/90 flex items-center gap-1.5 overflow-x-auto">
        {agents.map((agent) => {
          const state: AgentNodeVisualState = killSwitch ? 'killed' : agent.state;
          const selected = selectedAgentId === agent.id;
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => onSelectAgent(agent.id)}
              className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                selected
                  ? 'bg-amber-400/20 border-amber-400 text-amber-200 shadow-sm'
                  : 'bg-slate-800/70 border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: STATE_COLORS[state].css }}
              />
              <span>{nodeShortLabel(agent.id)}</span>
              {agent.pendingInboxCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500/25 text-amber-200 text-[10px] font-bold">
                  {agent.pendingInboxCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

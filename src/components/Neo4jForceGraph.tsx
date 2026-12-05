import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent,
} from 'react';
import { Maximize2, Minus, Pause, Play, Plus, Search, UploadCloud } from 'lucide-react';
import {
  CLUSTER_META,
  MASTERY_META,
  RELATIONSHIP_LABELS,
  SOURCE_ORIGIN_META,
  type ConceptEdge,
  type ConceptNode,
  type StudyGraph,
} from '../shared/studyGraphSchema';

interface Neo4jForceGraphProps {
  graph: StudyGraph;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  tutorHighlightNote: string | null;
  onSelectNode: (nodeId: string) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onOpenIntake: () => void;
}

interface SimNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export function Neo4jForceGraph({
  graph,
  selectedNodeId,
  selectedEdgeId,
  tutorHighlightNote,
  onSelectNode,
  onSelectEdge,
  onOpenIntake,
}: Neo4jForceGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [physicsRunning, setPhysicsRunning] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  const simRef = useRef<Map<string, SimNode>>(new Map());
  const hoveredNodeRef = useRef<string | null>(null);
  const lastDragMovedRef = useRef(false);
  const [, setRenderTick] = useState(0);

  useEffect(() => {
    hoveredNodeRef.current = hoveredNodeId;
  }, [hoveredNodeId]);

  const dragRef = useRef<{
    kind: 'pan' | 'node';
    nodeId?: string;
    startClientX: number;
    startClientY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  } | null>(null);

  const degreeMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const n of graph.nodes) map.set(n.id, 0);
    for (const e of graph.edges) {
      map.set(e.sourceId, (map.get(e.sourceId) || 0) + 1);
      map.set(e.targetId, (map.get(e.targetId) || 0) + 1);
    }
    return map;
  }, [graph.nodes, graph.edges]);

  const getNodeRadius = useCallback(
    (nodeId: string) => {
      const deg = degreeMap.get(nodeId) || 0;
      return Math.min(44, 32 + deg * 2.1);
    },
    [degreeMap],
  );

  const fitGraphToViewport = useCallback(() => {
    const el = containerRef.current;
    if (!el || graph.nodes.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 120) return;

    const positions = [...simRef.current.values()];
    if (positions.length === 0) return;

    const minX = Math.min(...positions.map((p) => p.x - 90));
    const maxX = Math.max(...positions.map((p) => p.x + 90));
    const minY = Math.min(...positions.map((p) => p.y - 90));
    const maxY = Math.max(...positions.map((p) => p.y + 90));

    const spanW = Math.max(320, maxX - minX);
    const spanH = Math.max(260, maxY - minY);
    const nextZoom = Math.min(1.18, Math.max(0.55, Math.min((rect.width - 56) / spanW, (rect.height - 96) / spanH)));

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: Math.round(rect.width / 2 - cx * nextZoom),
      y: Math.round((rect.height + 16) / 2 - cy * nextZoom),
    });
  }, [graph.nodes.length]);

  useEffect(() => {
    const nextMap = new Map<string, SimNode>();
    graph.nodes.forEach((n) => {
      nextMap.set(n.id, { x: n.x, y: n.y, vx: 0, vy: 0 });
    });
    simRef.current = nextMap;
    setRenderTick((t) => t + 1);
    const id = window.setTimeout(fitGraphToViewport, 45);
    return () => window.clearTimeout(id);
  }, [graph.id, graph.nodes, fitGraphToViewport]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => fitGraphToViewport());
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitGraphToViewport]);

  // 60fps force-directed physics loop with hover stabilization for effortless clicking
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!physicsRunning || reducedMotion) return;

    let rafId = 0;
    let frame = 0;

    const stepPhysics = () => {
      frame++;
      const sim = simRef.current;
      const ids = graph.nodes.map((n) => n.id);
      const pinnedId = dragRef.current?.kind === 'node' ? dragRef.current.nodeId : undefined;
      const hoveredId = hoveredNodeRef.current;

      for (let i = 0; i < ids.length; i++) {
        const a = sim.get(ids[i]);
        if (!a) continue;
        for (let j = i + 1; j < ids.length; j++) {
          const b = sim.get(ids[j]);
          if (!b) continue;
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          let distSq = dx * dx + dy * dy;
          if (distSq < 1) {
            dx = (Math.random() - 0.5) * 4;
            dy = (Math.random() - 0.5) * 4;
            distSq = dx * dx + dy * dy + 1;
          }
          if (distSq < 68000) {
            const dist = Math.sqrt(distSq);
            const repulsion = Math.min(4.0, 1650 / (distSq + 160));
            const fx = (dx / dist) * repulsion;
            const fy = (dy / dist) * repulsion;
            if (ids[i] !== pinnedId && ids[i] !== hoveredId) {
              a.vx += fx;
              a.vy += fy;
            }
            if (ids[j] !== pinnedId && ids[j] !== hoveredId) {
              b.vx -= fx;
              b.vy -= fy;
            }
          }
        }
      }

      for (const edge of graph.edges) {
        const src = sim.get(edge.sourceId);
        const tgt = sim.get(edge.targetId);
        if (!src || !tgt) continue;
        const dx = tgt.x - src.x;
        const dy = tgt.y - src.y;
        const dist = Math.hypot(dx, dy) || 1;
        const restLength = 162;
        const springForce = (dist - restLength) * 0.014;
        const fx = (dx / dist) * springForce;
        const fy = (dy / dist) * springForce;
        if (edge.sourceId !== pinnedId && edge.sourceId !== hoveredId) {
          src.vx += fx;
          src.vy += fy;
        }
        if (edge.targetId !== pinnedId && edge.targetId !== hoveredId) {
          tgt.vx -= fx;
          tgt.vy -= fy;
        }
      }

      const timePhase = frame * 0.016;
      ids.forEach((id, idx) => {
        const node = sim.get(id);
        if (!node) return;
        if (id === pinnedId || id === hoveredId) {
          node.vx = 0;
          node.vy = 0;
          return;
        }
        node.vx += (520 - node.x) * 0.0028;
        node.vy += (340 - node.y) * 0.0028;
        node.vx += Math.sin(timePhase + idx * 1.3) * 0.038;
        node.vy += Math.cos(timePhase + idx * 1.7) * 0.038;

        node.vx *= 0.85;
        node.vy *= 0.85;
        node.x += node.vx;
        node.y += node.vy;
      });

      setRenderTick((t) => (t + 1) % 100000);
      rafId = window.requestAnimationFrame(stepPhysics);
    };

    rafId = window.requestAnimationFrame(stepPhysics);
    return () => window.cancelAnimationFrame(rafId);
  }, [physicsRunning, graph.id, graph.nodes, graph.edges]);

  const activeFocusId = hoveredNodeId || selectedNodeId;

  const connectedToFocus = useMemo(() => {
    if (!activeFocusId) return null;
    const set = new Set<string>([activeFocusId]);
    for (const edge of graph.edges) {
      if (edge.sourceId === activeFocusId) set.add(edge.targetId);
      if (edge.targetId === activeFocusId) set.add(edge.sourceId);
    }
    return set;
  }, [graph.edges, activeFocusId]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return new Set(
      graph.nodes
        .filter((n) => n.label.toLowerCase().includes(q) || n.summaryDefinition.toLowerCase().includes(q))
        .map((n) => n.id),
    );
  }, [graph.nodes, searchQuery]);

  const activeEdge: ConceptEdge | null = useMemo(() => {
    const id = hoveredEdgeId || selectedEdgeId;
    return id ? graph.edges.find((e) => e.id === id) || null : null;
  }, [graph.edges, hoveredEdgeId, selectedEdgeId]);

  const nodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-neo-interactive="true"]')) return;
    onSelectEdge(null);
    lastDragMovedRef.current = false;
    dragRef.current = {
      kind: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
      moved: false,
    };
  };

  const handleNodePointerDown = (e: ReactPointerEvent<SVGGElement>, node: ConceptNode) => {
    e.stopPropagation();
    lastDragMovedRef.current = false;
    dragRef.current = {
      kind: 'node',
      nodeId: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (Math.hypot(dx, dy) > 10) {
      drag.moved = true;
      lastDragMovedRef.current = true;
    }
    if (!drag.moved) return;

    if (drag.kind === 'pan') {
      setPan({ x: drag.origPanX + dx, y: drag.origPanY + dy });
    } else if (drag.kind === 'node' && drag.nodeId && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const worldX = (e.clientX - rect.left - pan.x) / zoom;
      const worldY = (e.clientY - rect.top - pan.y) / zoom;
      const simNode = simRef.current.get(drag.nodeId);
      if (simNode) {
        simNode.x = worldX;
        simNode.y = worldY;
        simNode.vx = 0;
        simNode.vy = 0;
        setRenderTick((t) => (t + 1) % 100000);
      }
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const factor = e.deltaY < 0 ? 1.06 : 0.94;
    setZoom((prev) => Number(Math.min(1.65, Math.max(0.45, prev * factor)).toFixed(2)));
  };

  const originMeta = SOURCE_ORIGIN_META[graph.sourceOrigin];

  return (
    <div className="relative flex flex-col h-full min-h-[560px] bg-[#0B1016] text-[#F1F5F9] overflow-hidden select-none">
      {/* Minimalist Workspace Header Strip */}
      <div className="px-4 sm:px-6 py-3 border-b border-[#243040] bg-[#10161F]/95 flex flex-wrap items-center justify-between gap-3 z-10">
        <div className="min-w-0 flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="text-amber-400 font-medium">{originMeta.badge}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[240px]">{graph.sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {graph.nodes.length} nodes
            </span>
          </div>
          <h1 className="font-display text-base sm:text-lg font-semibold text-white truncate">{graph.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter nodes..."
              className="pl-8 pr-2.5 py-1.5 w-36 sm:w-44 rounded-lg border border-[#263242] bg-[#0B1016] text-xs text-white placeholder:text-slate-500"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#263242] bg-[#141B24] p-1">
            <button
              type="button"
              onClick={() => setPhysicsRunning((p) => !p)}
              className="px-2 py-1 rounded text-[11px] font-medium text-slate-200 hover:bg-[#1E293B] flex items-center gap-1 whitespace-nowrap"
              title={physicsRunning ? 'Pause motion' : 'Resume motion'}
            >
              {physicsRunning ? <Pause className="w-3 h-3 text-amber-400" /> : <Play className="w-3 h-3 text-emerald-400" />}
              <span className="hidden sm:inline">{physicsRunning ? 'Motion' : 'Paused'}</span>
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Number(Math.max(0.45, z - 0.1).toFixed(2)))}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#1E293B]"
              aria-label="Zoom out"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono tabular-nums text-slate-300 px-1">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Number(Math.min(1.65, z + 0.1).toFixed(2)))}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#1E293B]"
              aria-label="Zoom in"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={fitGraphToViewport}
              className="p-1 rounded text-slate-300 hover:text-white hover:bg-[#1E293B]"
              title="Fit to screen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenIntake}
            className="px-3 py-1.5 rounded-lg border border-[#2C3A4E] bg-[#141B24] text-xs font-semibold text-white hover:border-amber-500/60 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <UploadCloud className="w-3.5 h-3.5 text-amber-400" />
            <span>New Material</span>
          </button>
        </div>
      </div>

      {/* Interactive Circular SVG Canvas */}
      <div
        ref={containerRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing"
        style={{
          backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      >
        <svg className="w-full h-full block">
          <defs>
            <marker
              id="neo-arrow-default"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#475569" />
            </marker>
            <marker
              id="neo-arrow-active"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#F59E0B" />
            </marker>
            <filter id="node-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Directed Relationship Edges */}
            {graph.edges.map((edge, idx) => {
              const sPos = simRef.current.get(edge.sourceId);
              const tPos = simRef.current.get(edge.targetId);
              if (!sPos || !tPos) return null;

              const dx = tPos.x - sPos.x;
              const dy = tPos.y - sPos.y;
              const dist = Math.hypot(dx, dy) || 1;
              const sRadius = getNodeRadius(edge.sourceId) + 3;
              const tRadius = getNodeRadius(edge.targetId) + 8;

              const sx = sPos.x + (dx / dist) * sRadius;
              const sy = sPos.y + (dy / dist) * sRadius;
              const ex = tPos.x - (dx / dist) * tRadius;
              const ey = tPos.y - (dy / dist) * tRadius;

              const mx = (sx + ex) / 2;
              const my = (sy + ey) / 2;
              const curve = (idx % 2 === 0 ? 1 : -1) * Math.min(26, dist * 0.08);
              const cx = mx - (dy / dist) * curve;
              const cy = my + (dx / dist) * curve;

              const labelX = 0.25 * sx + 0.5 * cx + 0.25 * ex;
              const labelY = 0.25 * sy + 0.5 * cy + 0.25 * ey;

              const isConnectedToFocus =
                !activeFocusId || edge.sourceId === activeFocusId || edge.targetId === activeFocusId;
              const isHighlighted = activeEdge?.id === edge.id || (Boolean(activeFocusId) && isConnectedToFocus);

              return (
                <g
                  key={edge.id}
                  data-neo-interactive="true"
                  style={{ opacity: isConnectedToFocus ? 1 : 0.18 }}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredEdgeId(edge.id)}
                  onMouseLeave={() => setHoveredEdgeId((prev) => (prev === edge.id ? null : prev))}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectEdge(edge.id);
                  }}
                >
                  <path
                    d={`M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`}
                    fill="none"
                    stroke={isHighlighted ? '#F59E0B' : '#334155'}
                    strokeWidth={isHighlighted ? 2.4 : 1.5}
                    markerEnd={isHighlighted ? 'url(#neo-arrow-active)' : 'url(#neo-arrow-default)'}
                  />
                  <rect
                    x={labelX - 34}
                    y={labelY - 9}
                    width="68"
                    height="18"
                    rx="9"
                    fill={isHighlighted ? '#291D0B' : '#0F172A'}
                    stroke={isHighlighted ? '#F59E0B' : '#263242'}
                    strokeWidth="1"
                  />
                  <text
                    x={labelX}
                    y={labelY + 3.5}
                    textAnchor="middle"
                    className="font-mono"
                    fontSize="9"
                    fill={isHighlighted ? '#FCD34D' : '#94A3B8'}
                  >
                    {RELATIONSHIP_LABELS[edge.relationship]}
                  </text>
                </g>
              );
            })}

            {/* Dynamic Circular Nodes */}
            {graph.nodes.map((node) => {
              const pos = simRef.current.get(node.id) || { x: node.x, y: node.y };
              const r = getNodeRadius(node.id);
              const cluster = CLUSTER_META[node.cluster];
              const mastery = MASTERY_META[node.masteryStatus];
              const isSelected = selectedNodeId === node.id;
              const isHovered = hoveredNodeId === node.id;
              const isNeighbor = !connectedToFocus || connectedToFocus.has(node.id);
              const isSearchHit = !searchMatches || searchMatches.has(node.id);
              const opacity = !isSearchHit ? 0.16 : isNeighbor ? 1 : 0.34;

              return (
                <g
                  key={node.id}
                  data-neo-interactive="true"
                  transform={`translate(${pos.x}, ${pos.y})`}
                  style={{ opacity, cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
                  onPointerDown={(e) => handleNodePointerDown(e, node)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!lastDragMovedRef.current) {
                      onSelectEdge(null);
                      onSelectNode(node.id);
                    }
                  }}
                >
                  {/* Outer Mastery Ring */}
                  <circle
                    r={r + 6}
                    fill="none"
                    stroke={isSelected || isHovered ? '#F59E0B' : mastery.ringColor}
                    strokeWidth={isSelected || isHovered ? 3.2 : 2.2}
                    strokeDasharray={node.masteryStatus === 'unassessed' ? '4 4' : undefined}
                    filter={isSelected || isHovered ? 'url(#node-glow)' : undefined}
                  />

                  {/* Main Circular Node Body */}
                  <circle
                    r={r}
                    fill={cluster.fillHex}
                    stroke={isSelected || isHovered ? '#FDE68A' : cluster.strokeHex}
                    strokeWidth={isSelected || isHovered ? 2.5 : 1.75}
                  />

                  {/* Inner Mastery Glyph & Question Count */}
                  <text
                    x="0"
                    y="-4"
                    textAnchor="middle"
                    fontSize="12"
                    fill={mastery.ringColor === '#475569' ? cluster.textHex : mastery.ringColor}
                    fontWeight="700"
                  >
                    {mastery.glyph}
                  </text>
                  <text
                    x="0"
                    y="11"
                    textAnchor="middle"
                    className="font-mono"
                    fontSize="9.5"
                    fill="#CBD5E1"
                  >
                    {node.questions.length} Qs
                  </text>

                  {/* Node Label Capsule */}
                  <rect
                    x={-Math.min(82, Math.max(46, node.label.length * 3.8 + 12))}
                    y={r + 10}
                    width={Math.min(164, Math.max(92, node.label.length * 7.6 + 24))}
                    height="22"
                    rx="6"
                    fill="#0F151E"
                    fillOpacity="0.92"
                    stroke={isSelected || isHovered ? '#F59E0B' : '#263242'}
                    strokeWidth="1"
                  />
                  <text
                    x="0"
                    y={r + 24.5}
                    textAnchor="middle"
                    className="font-display"
                    fontSize="11.5"
                    fontWeight="600"
                    fill={isSelected || isHovered ? '#FDE68A' : '#F8FAFC'}
                  >
                    {node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {activeEdge && (
          <div className="absolute bottom-3 right-3 max-w-sm rounded-xl border border-amber-500/40 bg-[#141B24]/95 px-3.5 py-2.5 shadow-lg z-10 pointer-events-none">
            <div className="text-[11px] font-mono text-amber-400 font-semibold">
              {nodeMap.get(activeEdge.sourceId)?.label} {RELATIONSHIP_LABELS[activeEdge.relationship]}{' '}
              {nodeMap.get(activeEdge.targetId)?.label}
            </div>
            <p className="text-xs text-slate-200 mt-0.5 leading-snug">{activeEdge.explanation}</p>
          </div>
        )}

        {tutorHighlightNote && (
          <div className="absolute top-3 left-3 max-w-xs rounded-lg border border-amber-500/40 bg-[#141B24]/95 px-3 py-2 text-xs text-slate-100 z-10">
            <span className="font-semibold text-amber-400">Tutor Focus:</span> {tutorHighlightNote}
          </div>
        )}

        {/* Quiet Bottom-Left Mastery Legend */}
        <div className="absolute bottom-3 left-3 rounded-xl border border-[#243040] bg-[#141B24]/90 px-3 py-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-300 z-10">
          {(['unassessed', 'needs_review', 'developing', 'proficient'] as const).map((status) => (
            <span key={status} className="inline-flex items-center gap-1.5">
              <span style={{ color: MASTERY_META[status].ringColor }}>{MASTERY_META[status].glyph}</span>
              <span>{MASTERY_META[status].label}</span>
            </span>
          ))}
          <span className="hidden lg:inline text-slate-500">· Click any node to expand</span>
        </div>
      </div>
    </div>
  );
}

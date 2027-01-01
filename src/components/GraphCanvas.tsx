'use client'

import '@xyflow/react/dist/style.css'
import { ArrowSquareOut } from '@phosphor-icons/react/dist/ssr/ArrowSquareOut'
import { ArrowUpRight } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { ChatCircleDots } from '@phosphor-icons/react/dist/ssr/ChatCircleDots'
import { CheckCircle } from '@phosphor-icons/react/dist/ssr/CheckCircle'
import { CornersOut } from '@phosphor-icons/react/dist/ssr/CornersOut'
import { Crosshair } from '@phosphor-icons/react/dist/ssr/Crosshair'
import { ImageSquare } from '@phosphor-icons/react/dist/ssr/ImageSquare'
import { LinkBreak } from '@phosphor-icons/react/dist/ssr/LinkBreak'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { MapTrifold } from '@phosphor-icons/react/dist/ssr/MapTrifold'
import { Minus } from '@phosphor-icons/react/dist/ssr/Minus'
import { Plus } from '@phosphor-icons/react/dist/ssr/Plus'
import { X } from '@phosphor-icons/react/dist/ssr/X'
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type EdgeTypes,
  type Node,
  type NodeProps,
  type NodeTypes,
  type OnNodeDrag,
} from '@xyflow/react'
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { chrome, chromeLang, shown } from '../chrome.ts'
import { cn } from '../lib/cn.ts'
import {
  GRAPH_NODE_HEIGHT,
  GRAPH_NODE_WIDTH,
  GRAPH_PORTAL_HEIGHT,
  GRAPH_PORTAL_WIDTH,
  isPortalNodeId,
  layoutGraphTopology,
  type LayoutNode,
} from '../tree/graph-layout.ts'
import type {
  BubbleShapeConfig,
  CanvasPosition,
  ExternalThemePreview,
  GraphTopology,
  GraphTopologyExternalTarget,
  GraphTopologyNode,
  NodeId,
} from '../tree/types.ts'
import { BubbleShapeMiniature } from './BubbleShape.tsx'
import { externalThemeVars } from './cross-tree.ts'

export interface CanvasNodePeer {
  readonly name: string
  readonly typing: boolean
}

export interface GraphCanvasProps {
  topology: GraphTopology
  lang: string
  activeNodeId: NodeId
  editable?: boolean
  unavailableRefs?: ReadonlySet<string>
  presenceByNode?: Readonly<Record<string, readonly CanvasNodePeer[]>>
  onNodeSelect: (nodeId: NodeId) => void
  onExternalPortalSelect?: (target: GraphTopologyExternalTarget) => void
  onNodePositionCommit?: (nodeId: NodeId, position: CanvasPosition) => void
  onNodeDragStart?: (nodeId: NodeId) => void
  onNodeDragEnd?: () => void
  className?: string
}

interface StepNodeData extends Record<string, unknown> {
  localNode: GraphTopologyNode
  title: string
  titleLang?: string
  terminalLabel?: string
  terminalLang?: string
  isRoot: boolean
  isActive: boolean
  isHighlighted: boolean
  bubbleShape?: BubbleShapeConfig
  sideBubblesHint?: string
  peers?: readonly CanvasNodePeer[]
  editable: boolean
  onSelect: (nodeId: NodeId) => void
}

interface PortalNodeData extends Record<string, unknown> {
  portalTarget: GraphTopologyExternalTarget
  status: 'available' | 'unavailable'
  treeTitle: string
  nodeTitle: string
  portalLabel: string
  unavailableLabel: string
  relationHint: string
  themeColours?: ExternalThemePreview
  isHighlighted: boolean
  onSelectPortal?: (target: GraphTopologyExternalTarget) => void
}

interface RelationEdgeData extends Record<string, unknown> {
  label: string
  labelLang?: string
  isExternal: boolean
  targetThemeColours?: ExternalThemePreview
  isActiveSource: boolean
  isSelfLoop: boolean
  isBidirectional: boolean
  parallelIndex: number
  parallelCount: number
}

type GraphStepFlowNode = Node<StepNodeData, 'graphStep'>
type GraphPortalFlowNode = Node<PortalNodeData, 'graphPortal'>
type GraphFlowNode = GraphStepFlowNode | GraphPortalFlowNode
type GraphRelationFlowEdge = Edge<RelationEdgeData, 'relationEdge'>

interface SearchItem {
  id: string
  kind: 'local' | 'portal'
  title: string
  subtitle?: string
  nodeId?: NodeId
}

const GraphStepNode = memo(function GraphStepNode({ data }: NodeProps<GraphStepFlowNode>) {
  const {
    localNode,
    title,
    titleLang,
    terminalLabel,
    terminalLang,
    isRoot,
    isActive,
    isHighlighted,
    bubbleShape,
    sideBubblesHint,
    peers,
    editable,
    onSelect,
  } = data

  const isTerminal = localNode.kind === 'terminal'
  const isDraftEmpty = localNode.kind === 'draft-empty'
  const hasBottomChips = localNode.optionCount > 0 || localNode.hasMainImage
  const hasTopBadge = Boolean(isTerminal && terminalLabel)
  const titleClamp = hasTopBadge && hasBottomChips ? 'line-clamp-2' : 'line-clamp-3'

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(localNode.id)
    }
  }

  return (
    <div
      className={cn(
        'elsa-graph-node group relative select-none',
        editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
      )}
      data-graph-node={localNode.id}
      data-node-kind={localNode.kind}
      data-active={isActive ? 'true' : undefined}
      data-highlighted={isHighlighted ? 'true' : undefined}
      role="button"
      tabIndex={0}
      aria-current={isActive ? 'location' : undefined}
      aria-label={title}
      onKeyDown={handleKeyDown}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="elsa-graph-handle"
        isConnectable={false}
      />
      {peers && peers.length > 0 ? (
        <span
          className="editor-canvas-presence pointer-events-none"
          data-editor-ui=""
          data-node-presence={localNode.id}
          data-typing={peers.some((peer) => peer.typing) ? 'true' : undefined}
        >
          <span
            className={cn(
              'editor-presence-dot',
              peers.some((peer) => peer.typing) && 'editor-presence-dot--typing',
            )}
            aria-hidden="true"
          />
          <span className="truncate">
            {peers.length > 1 ? `${peers[0]!.name} +${peers.length - 1}` : peers[0]!.name}
          </span>
        </span>
      ) : null}
      <BubbleShapeMiniature
        shape={bubbleShape}
        width={GRAPH_NODE_WIDTH}
        height={GRAPH_NODE_HEIGHT}
        active={isActive || isHighlighted}
        terminal={isTerminal}
        points={96}
        className={cn(
          'elsa-graph-node-shell transition-transform duration-200 ease-elsa-tactile group-hover:-translate-y-0.5',
          isDraftEmpty && 'elsa-graph-node-shell--draft-empty',
        )}
      >
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center">
          {isTerminal && terminalLabel ? (
            <span
              className="inline-flex max-w-full shrink-0 items-center gap-1 rounded-full border border-elsa-accent/35 bg-elsa-wash px-2 py-0.5 font-elsa-body text-[10px] font-medium leading-none text-elsa-accent-read"
              lang={terminalLang}
            >
              <CheckCircle size={10} weight="light" aria-hidden="true" className="shrink-0" />
              <span className="truncate">{terminalLabel}</span>
            </span>
          ) : isRoot ? (
            <span
              className="inline-flex size-1.5 shrink-0 rounded-full bg-elsa-accent-secondary"
              aria-hidden="true"
            />
          ) : null}

          <span
            className={cn(
              titleClamp,
              'font-elsa-heading text-[12px] leading-[1.24] font-semibold text-elsa-text',
            )}
            lang={titleLang}
          >
            {title}
          </span>

          {hasBottomChips ? (
            <div className="flex shrink-0 items-center justify-center gap-1.5 text-[10px] text-elsa-text-muted">
              {localNode.optionCount > 0 ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full border border-elsa-rule-soft bg-elsa-bezel-shell px-1.5 py-0.5 leading-none"
                  title={sideBubblesHint}
                  aria-label={sideBubblesHint}
                >
                  <ChatCircleDots size={11} weight="light" aria-hidden="true" />
                  <span>{localNode.optionCount}</span>
                </span>
              ) : null}
              {localNode.hasMainImage ? (
                <span
                  className="inline-flex items-center justify-center rounded-full border border-elsa-rule-soft bg-elsa-bezel-shell p-0.5"
                  aria-hidden="true"
                >
                  <ImageSquare size={11} weight="light" />
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </BubbleShapeMiniature>
      <Handle
        type="source"
        position={Position.Bottom}
        className="elsa-graph-handle"
        isConnectable={false}
      />
    </div>
  )
})

const GraphPortalNode = memo(function GraphPortalNode({ data }: NodeProps<GraphPortalFlowNode>) {
  const {
    portalTarget,
    status,
    treeTitle,
    nodeTitle,
    portalLabel,
    unavailableLabel,
    relationHint,
    themeColours,
    isHighlighted,
    onSelectPortal,
  } = data

  const available = status === 'available'
  const themed = available && themeColours !== undefined

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!available || !onSelectPortal) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelectPortal(portalTarget)
    }
  }

  return (
    <div
      style={{
        width: GRAPH_PORTAL_WIDTH,
        minHeight: GRAPH_PORTAL_HEIGHT,
        ...(themed ? externalThemeVars(themeColours) : undefined),
      }}
      className={cn(
        'elsa-graph-portal group relative select-none',
        available ? 'cursor-pointer' : 'cursor-not-allowed',
      )}
      data-graph-portal={portalTarget.ref}
      data-portal-status={status}
      data-external-theme={themed ? '' : undefined}
      data-highlighted={isHighlighted ? 'true' : undefined}
      role="button"
      tabIndex={available ? 0 : -1}
      aria-disabled={available ? undefined : 'true'}
      aria-label={available ? relationHint : `${unavailableLabel}: ${portalTarget.ref}`}
      onKeyDown={handleKeyDown}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="elsa-graph-handle"
        isConnectable={false}
      />
      <div
        className={cn(
          'elsa-graph-portal-bezel rounded-panel-outer p-1 transition-[transform,box-shadow] duration-200 ease-elsa-tactile',
          available
            ? 'shadow-elsa-soft group-hover:-translate-y-0.5'
            : 'border border-dashed border-elsa-rule bg-elsa-bezel-shell/75 opacity-75',
          isHighlighted && 'ring-2 ring-elsa-accent-secondary',
        )}
      >
        <div
          className={cn(
            'elsa-graph-portal-card flex min-h-[102px] flex-col justify-between gap-2 rounded-panel-inner border px-3 py-2.5',
            available
              ? 'shadow-[inset_0_1px_0_var(--bezel-highlight)]'
              : 'border-dashed border-elsa-rule bg-elsa-surface/75 text-elsa-text-muted',
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                'elsa-graph-portal-pill inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-elsa-body text-[10px] font-semibold tracking-[0.12em] uppercase',
                !available && 'bg-elsa-bezel-shell text-elsa-text-muted',
              )}
            >
              {available ? (
                <ArrowSquareOut size={11} weight="light" aria-hidden="true" />
              ) : (
                <LinkBreak size={11} weight="light" aria-hidden="true" />
              )}
              <span>{available ? portalLabel : unavailableLabel}</span>
            </span>

            {available ? (
              <span
                aria-hidden="true"
                className="elsa-graph-portal-arrow inline-flex size-6 shrink-0 items-center justify-center rounded-full transition-transform duration-200 ease-elsa-tactile group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              >
                <ArrowUpRight size={13} weight="light" />
              </span>
            ) : null}
          </div>

          {available ? (
            <div className="min-w-0 text-left">
              <div className="elsa-graph-portal-tree truncate font-elsa-body text-[11px] font-medium">
                {treeTitle}
              </div>
              <div className="elsa-graph-portal-node mt-0.5 line-clamp-2 font-elsa-heading text-[13px] leading-snug font-semibold">
                {nodeTitle}
              </div>
            </div>
          ) : (
            <div className="min-w-0 text-left">
              <div className="truncate font-elsa-body text-xs text-elsa-text-muted">
                {portalTarget.ref}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
})

const RelationEdge = memo(function RelationEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<GraphRelationFlowEdge>) {
  const label = data?.label ?? ''
  const labelLang = data?.labelLang
  const isExternal = data?.isExternal ?? false
  const targetThemeColours = data?.targetThemeColours
  const isActiveSource = data?.isActiveSource ?? false
  const isSelfLoop = data?.isSelfLoop ?? false
  const parallelIndex = data?.parallelIndex ?? 0
  const parallelCount = data?.parallelCount ?? 1

  let edgePath: string
  let labelX: number
  let labelY: number

  if (isSelfLoop) {
    const spread = 68 + parallelIndex * 32
    const verticalLoop = 54 + parallelIndex * 18
    edgePath = `M ${sourceX} ${sourceY} C ${sourceX + spread} ${sourceY + verticalLoop}, ${targetX + spread} ${targetY - verticalLoop}, ${targetX} ${targetY}`
    labelX = Math.max(sourceX, targetX) + spread * 0.85
    labelY = (sourceY + targetY) / 2
  } else if (parallelCount > 1) {
    const forwardCanonical = source < target
    const ax = forwardCanonical ? sourceX : targetX
    const ay = forwardCanonical ? sourceY : targetY
    const bx = forwardCanonical ? targetX : sourceX
    const by = forwardCanonical ? targetY : sourceY
    const dx = bx - ax
    const dy = by - ay
    const dist = Math.hypot(dx, dy) || 1
    const nx = -dy / dist
    const ny = dx / dist
    const offset = (parallelIndex - (parallelCount - 1) / 2) * 124
    const midX = (sourceX + targetX) / 2
    const midY = (sourceY + targetY) / 2
    const cx = midX + nx * offset
    const cy = midY + ny * offset
    edgePath = `M ${sourceX} ${sourceY} Q ${cx} ${cy} ${targetX} ${targetY}`
    const t = Math.max(0.26, Math.min(0.74, 0.5 + (parallelIndex - (parallelCount - 1) / 2) * 0.2))
    const inv = 1 - t
    labelX = inv * inv * sourceX + 2 * inv * t * cx + t * t * targetX
    labelY = inv * inv * sourceY + 2 * inv * t * cy + t * t * targetY
  } else {
    const [bezier, lx, ly] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      curvature: 0.26,
    })
    edgePath = bezier
    labelX = lx
    labelY = ly
  }

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={isExternal && targetThemeColours ? { stroke: targetThemeColours['accent-secondary'] } : undefined}
        className={cn(
          'elsa-graph-edge-path',
          isExternal && 'elsa-graph-edge-path--external',
          isActiveSource && !isExternal && 'elsa-graph-edge-path--active',
        )}
      />
      {label ? (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan"
          >
            <span
              data-edge-label={id}
              data-edge-external={isExternal ? 'true' : undefined}
              style={isExternal && targetThemeColours ? externalThemeVars(targetThemeColours) : undefined}
              title={label}
              lang={labelLang}
              className={cn(
                'inline-block max-w-[172px] truncate rounded-full border px-2.5 py-0.5 font-elsa-body text-[11px] leading-tight font-medium shadow-elsa-soft',
                isExternal && targetThemeColours
                  ? 'elsa-graph-edge-pill--themed'
                  : isExternal
                    ? 'border-elsa-accent-secondary/50 bg-elsa-wash-secondary text-elsa-accent-secondary-read'
                    : isActiveSource
                      ? 'border-elsa-accent-secondary/45 bg-elsa-surface text-elsa-text'
                      : 'border-elsa-rule bg-elsa-surface text-elsa-text',
              )}
            >
              {label}
            </span>
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  )
})

const NODE_TYPES: NodeTypes = {
  graphStep: GraphStepNode,
  graphPortal: GraphPortalNode,
}

const EDGE_TYPES: EdgeTypes = {
  relationEdge: RelationEdge,
}

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100
}

function GraphCanvasInner({
  topology,
  lang,
  activeNodeId,
  editable = false,
  unavailableRefs,
  presenceByNode,
  onNodeSelect,
  onExternalPortalSelect,
  onNodePositionCommit,
  onNodeDragStart,
  onNodeDragEnd,
  className,
}: GraphCanvasProps) {
  const ui = chrome(lang)
  const uiLang = chromeLang(lang)
  const { fitView, setCenter, zoomIn, zoomOut, getNode } = useReactFlow<GraphFlowNode, GraphRelationFlowEdge>()

  const [showMiniMap, setShowMiniMap] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchIndex, setSearchIndex] = useState(0)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const searchContainerRef = useRef<HTMLDivElement | null>(null)
  const initializedRef = useRef(false)
  const prevActiveRef = useRef<NodeId>(activeNodeId)
  const draggingNodeIdRef = useRef<string | null>(null)

  const layoutResult = useMemo(() => layoutGraphTopology(topology), [topology])

  const initialFlowNodes = useMemo<GraphFlowNode[]>(() => {
    return layoutResult.nodes.map((item: LayoutNode) => {
      if (item.kind === 'local' && item.localNode) {
        const localNode = item.localNode
        const titleShown = shown(localNode.title, lang, `${localNode.id}.title`)
        const title = titleShown.value || localNode.id
        const terminalShown = localNode.terminalLabel
          ? shown(localNode.terminalLabel, lang, `${localNode.id}.terminal.label`)
          : null

        return {
          id: item.id,
          type: 'graphStep',
          position: { x: item.x, y: item.y },
          draggable: editable,
          data: {
            localNode,
            title,
            titleLang: titleShown.lang,
            terminalLabel: terminalShown?.value || undefined,
            terminalLang: terminalShown?.lang,
            isRoot: localNode.id === topology.root,
            isActive: localNode.id === activeNodeId,
            isHighlighted: highlightedId === item.id,
            bubbleShape: topology.bubbleShape,
            sideBubblesHint:
              localNode.optionCount > 0 ? ui.sideBubblesCount(localNode.optionCount) : undefined,
            peers: presenceByNode?.[localNode.id],
            editable,
            onSelect: onNodeSelect,
          },
        } satisfies GraphStepFlowNode
      }

      const portalTarget = item.portalTarget!
      const isLive =
        portalTarget.status === 'available' && !unavailableRefs?.has(portalTarget.ref)
      const status = isLive ? 'available' : 'unavailable'
      const treeTitle =
        portalTarget.status === 'available'
          ? shown(portalTarget.treeTitle, lang, `${portalTarget.ref}.treeTitle`).value || portalTarget.treeId
          : portalTarget.treeId
      const nodeTitle =
        portalTarget.status === 'available'
          ? shown(portalTarget.nodeTitle, lang, `${portalTarget.ref}.nodeTitle`).value || portalTarget.nodeId
          : portalTarget.nodeId
      const themeColours = isLive ? portalTarget.themeColours : undefined

      return {
        id: item.id,
        type: 'graphPortal',
        position: { x: item.x, y: item.y },
        draggable: false,
        data: {
          portalTarget,
          status,
          treeTitle,
          nodeTitle,
          portalLabel: ui.graphPortalLabel,
          unavailableLabel: ui.crossTreeUnavailable,
          relationHint: ui.crossTreeRelationHint(treeTitle),
          themeColours,
          isHighlighted: highlightedId === item.id,
          onSelectPortal: onExternalPortalSelect,
        },
      } satisfies GraphPortalFlowNode
    })
  }, [
    layoutResult.nodes,
    lang,
    editable,
    topology.root,
    topology.bubbleShape,
    activeNodeId,
    highlightedId,
    ui,
    onNodeSelect,
    onExternalPortalSelect,
    unavailableRefs,
    presenceByNode,
  ])

  const initialFlowEdges = useMemo<GraphRelationFlowEdge[]>(() => {
    return layoutResult.edges.map((entry) => {
      const labelShown = shown(entry.edge.label, lang, `${entry.edge.source}.relations[${entry.edge.index}].label`)
      const isActiveSource = entry.source === activeNodeId
      const targetThemeColours =
        entry.edge.target.kind === 'external' &&
        entry.edge.target.status === 'available' &&
        !unavailableRefs?.has(entry.edge.target.ref)
          ? entry.edge.target.themeColours
          : undefined
      const markerColor = targetThemeColours
        ? targetThemeColours['accent-secondary']
        : entry.isExternal || isActiveSource
          ? 'var(--elsa-accent-secondary)'
          : 'var(--elsa-text-muted)'
      return {
        id: entry.id,
        source: entry.source,
        target: entry.target,
        type: 'relationEdge',
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 16,
          height: 16,
          color: markerColor,
        },
        data: {
          label: labelShown.value,
          labelLang: labelShown.lang,
          isExternal: entry.isExternal,
          targetThemeColours,
          isActiveSource,
          isSelfLoop: entry.isSelfLoop,
          isBidirectional: entry.isBidirectional,
          parallelIndex: entry.parallelIndex,
          parallelCount: entry.parallelCount,
        },
      } satisfies GraphRelationFlowEdge
    })
  }, [layoutResult.edges, lang, activeNodeId, unavailableRefs])

  const [nodes, setNodes, onNodesChange] = useNodesState<GraphFlowNode>(initialFlowNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<GraphRelationFlowEdge>(initialFlowEdges)

  useEffect(() => {
    setNodes((current) => {
      const draggingId = draggingNodeIdRef.current
      if (!draggingId) return initialFlowNodes
      const activeDrag = current.find((candidate) => candidate.id === draggingId)
      if (!activeDrag) return initialFlowNodes
      return initialFlowNodes.map((candidate) =>
        candidate.id === draggingId ? { ...candidate, position: activeDrag.position } : candidate,
      )
    })
  }, [initialFlowNodes, setNodes])

  useEffect(() => {
    setEdges(initialFlowEdges)
  }, [initialFlowEdges, setEdges])

  const centerOnId = useCallback(
    (targetId: string, zoom = 0.95, duration = 320) => {
      const liveNode = getNode(targetId)
      const fallback = layoutResult.nodeMap.get(targetId)
      const pos = liveNode?.position ?? (fallback ? { x: fallback.x, y: fallback.y } : null)
      if (!pos) return
      const width = fallback?.width ?? GRAPH_NODE_WIDTH
      const height = fallback?.height ?? GRAPH_NODE_HEIGHT
      void setCenter(pos.x + width / 2, pos.y + height / 2, { zoom, duration })
    },
    [getNode, layoutResult.nodeMap, setCenter],
  )

  const handleInit = useCallback(() => {
    initializedRef.current = true
    if (layoutResult.nodes.length <= 20) {
      void fitView({ padding: 0.17, maxZoom: 0.95, minZoom: 0.25, duration: 0 })
    } else {
      centerOnId(activeNodeId, 0.78, 0)
    }
  }, [layoutResult.nodes.length, fitView, centerOnId, activeNodeId])

  useEffect(() => {
    if (!initializedRef.current) return
    if (prevActiveRef.current === activeNodeId) return
    prevActiveRef.current = activeNodeId
    centerOnId(activeNodeId, 0.92, 280)
  }, [activeNodeId, centerOnId])

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        event.target instanceof Node &&
        !searchContainerRef.current.contains(event.target)
      ) {
        setSearchOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  const searchItems = useMemo<SearchItem[]>(() => {
    const items: SearchItem[] = []
    for (const node of initialFlowNodes) {
      if (node.type === 'graphStep') {
        items.push({
          id: node.id,
          kind: 'local',
          title: node.data.title,
          subtitle: node.data.terminalLabel ?? node.id,
          nodeId: node.data.localNode.id,
        })
      } else if (node.type === 'graphPortal' && node.data.status === 'available') {
        items.push({
          id: node.id,
          kind: 'portal',
          title: node.data.nodeTitle,
          subtitle: node.data.treeTitle,
        })
      }
    }
    const needle = searchQuery.trim().toLowerCase()
    if (!needle) return items
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(needle) ||
        item.id.toLowerCase().includes(needle) ||
        (item.subtitle?.toLowerCase().includes(needle) ?? false),
    )
  }, [initialFlowNodes, searchQuery])

  const jumpToSearchItem = useCallback(
    (item: SearchItem) => {
      setHighlightedId(item.id)
      centerOnId(item.id, 1, 320)
      setSearchOpen(false)
      setSearchQuery(item.title)
    },
    [centerOnId],
  )

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSearchOpen(true)
      setSearchIndex((prev) => (searchItems.length === 0 ? 0 : (prev + 1) % searchItems.length))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSearchOpen(true)
      setSearchIndex((prev) =>
        searchItems.length === 0 ? 0 : (prev - 1 + searchItems.length) % searchItems.length,
      )
    } else if (event.key === 'Enter' && searchItems[searchIndex]) {
      event.preventDefault()
      jumpToSearchItem(searchItems[searchIndex]!)
    } else if (event.key === 'Escape') {
      setSearchOpen(false)
    }
  }

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: GraphFlowNode) => {
      if (node.type === 'graphStep') {
        onNodeSelect(node.data.localNode.id)
      } else if (node.type === 'graphPortal' && node.data.status === 'available') {
        onExternalPortalSelect?.(node.data.portalTarget)
      }
    },
    [onNodeSelect, onExternalPortalSelect],
  )

  const handleNodeDragStart: OnNodeDrag<GraphFlowNode> = useCallback(
    (_event, node) => {
      if (!editable || isPortalNodeId(node.id)) return
      draggingNodeIdRef.current = node.id
      onNodeDragStart?.(node.id as NodeId)
    },
    [editable, onNodeDragStart],
  )

  const handleNodeDragStop: OnNodeDrag<GraphFlowNode> = useCallback(
    (_event, node) => {
      draggingNodeIdRef.current = null
      onNodeDragEnd?.()
      if (!editable || !onNodePositionCommit || isPortalNodeId(node.id)) return
      onNodePositionCommit(node.id as NodeId, {
        x: roundCoord(node.position.x),
        y: roundCoord(node.position.y),
      })
    },
    [editable, onNodeDragEnd, onNodePositionCommit],
  )

  return (
    <div
      className={cn('elsa-graph-canvas relative h-full w-full overflow-hidden', className)}
      data-graph-canvas=""
      data-tree-id={topology.treeId}
      data-active-node={activeNodeId}
    >
      <ReactFlow<GraphFlowNode, GraphRelationFlowEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        onNodeDragStart={handleNodeDragStart}
        onNodeDragStop={handleNodeDragStop}
        onInit={handleInit}
        nodesDraggable={editable}
        nodesConnectable={false}
        elementsSelectable
        minZoom={0.15}
        maxZoom={2.2}
        fitViewOptions={{ padding: 0.17, maxZoom: 0.95 }}
        panOnDrag
        zoomOnPinch
        zoomOnScroll
        defaultEdgeOptions={{ type: 'relationEdge' }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.25} className="elsa-graph-bg" />
        {showMiniMap ? (
          <MiniMap<GraphFlowNode>
            pannable
            zoomable
            className="elsa-graph-minimap"
            nodeColor={(node) => {
              if (node.type === 'graphPortal') {
                return node.data.themeColours?.['accent-secondary'] ?? 'var(--elsa-accent-secondary)'
              }
              if (node.id === activeNodeId) return 'var(--elsa-accent-secondary)'
              return 'var(--elsa-accent)'
            }}
            maskColor="var(--graph-minimap-mask)"
          />
        ) : null}
      </ReactFlow>

      <div
        ref={searchContainerRef}
        className="pointer-events-auto absolute top-3 left-3 z-30 w-[min(18rem,calc(100vw-24px))]"
        data-graph-search=""
        lang={uiLang}
      >
        <div className="rounded-panel-outer bg-elsa-bezel-shell/92 p-1 shadow-elsa-float ring-1 ring-elsa-bezel-ring backdrop-blur-md">
          <div className="flex items-center gap-2 rounded-panel-inner border border-elsa-rule-soft bg-elsa-surface px-2.5 py-1.5 shadow-[inset_0_1px_0_var(--bezel-highlight)]">
            <MagnifyingGlass
              size={15}
              weight="light"
              aria-hidden="true"
              className="shrink-0 text-elsa-text-muted"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value)
                setSearchIndex(0)
                setSearchOpen(true)
              }}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={handleSearchKeyDown}
              placeholder={ui.searchInGraph}
              aria-label={ui.searchInGraph}
              aria-expanded={searchOpen}
              aria-autocomplete="list"
              role="combobox"
              className="w-full min-w-0 bg-transparent font-elsa-body text-xs text-elsa-text placeholder:text-elsa-text-muted focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setHighlightedId(null)
                  setSearchIndex(0)
                }}
                aria-label={ui.close}
                className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-elsa-text-muted transition-colors duration-150 ease-elsa-tactile hover:bg-elsa-wash-secondary hover:text-elsa-text"
              >
                <X size={12} weight="light" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {searchOpen ? (
          <div
            role="listbox"
            className="mt-1.5 max-h-64 overflow-y-auto rounded-panel-outer bg-elsa-bezel-shell/95 p-1 shadow-elsa-float ring-1 ring-elsa-bezel-ring backdrop-blur-md"
          >
            <div className="rounded-panel-inner border border-elsa-rule-soft bg-elsa-surface p-1">
              {searchItems.length === 0 ? (
                <p className="px-2.5 py-2 font-elsa-body text-xs text-elsa-text-muted">
                  {ui.graphNoResults}
                </p>
              ) : (
                searchItems.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={idx === searchIndex}
                    onMouseEnter={() => setSearchIndex(idx)}
                    onClick={() => jumpToSearchItem(item)}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left font-elsa-body text-xs transition-colors duration-150 ease-elsa-tactile',
                      idx === searchIndex
                        ? 'bg-elsa-wash-secondary text-elsa-text'
                        : 'text-elsa-text hover:bg-elsa-wash',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.title}</span>
                      {item.subtitle ? (
                        <span className="block truncate text-[11px] text-elsa-text-muted">
                          {item.subtitle}
                        </span>
                      ) : null}
                    </span>
                    {item.kind === 'portal' ? (
                      <ArrowSquareOut
                        size={13}
                        weight="light"
                        aria-hidden="true"
                        className="shrink-0 text-elsa-accent-secondary-read"
                      />
                    ) : null}
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div
        className="pointer-events-auto absolute bottom-3 left-3 z-30"
        data-graph-controls=""
        lang={uiLang}
      >
        <div className="rounded-full bg-elsa-bezel-shell/92 p-1 shadow-elsa-float ring-1 ring-elsa-bezel-ring backdrop-blur-md">
          <div className="flex items-center gap-0.5 rounded-full border border-elsa-rule-soft bg-elsa-surface p-0.5 shadow-[inset_0_1px_0_var(--bezel-highlight)]">
            <HudIconButton
              label={ui.zoomIn}
              control="zoom-in"
              onClick={() => void zoomIn({ duration: 220 })}
            >
              <Plus size={16} weight="light" aria-hidden="true" />
            </HudIconButton>
            <HudIconButton
              label={ui.zoomOut}
              control="zoom-out"
              onClick={() => void zoomOut({ duration: 220 })}
            >
              <Minus size={16} weight="light" aria-hidden="true" />
            </HudIconButton>
            <span className="mx-0.5 h-4 w-px bg-elsa-rule-soft" aria-hidden="true" />
            <HudIconButton
              label={ui.fitGraph}
              control="fit-view"
              onClick={() => void fitView({ padding: 0.14, maxZoom: 1.05, duration: 300 })}
            >
              <CornersOut size={16} weight="light" aria-hidden="true" />
            </HudIconButton>
            <HudIconButton
              label={ui.centerCurrentNode}
              control="center-active"
              onClick={() => {
                setHighlightedId(null)
                centerOnId(activeNodeId, 1, 300)
              }}
            >
              <Crosshair size={16} weight="light" aria-hidden="true" />
            </HudIconButton>
            <span className="mx-0.5 h-4 w-px bg-elsa-rule-soft" aria-hidden="true" />
            <HudIconButton
              label={ui.toggleMinimap}
              control="toggle-minimap"
              pressed={showMiniMap}
              onClick={() => setShowMiniMap((prev) => !prev)}
            >
              <MapTrifold size={16} weight="light" aria-hidden="true" />
            </HudIconButton>
          </div>
        </div>
      </div>
    </div>
  )
}

function HudIconButton({
  label,
  control,
  pressed,
  onClick,
  children,
}: {
  label: string
  control: string
  pressed?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      data-graph-control={control}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      className={cn(
        'elsa-motion inline-flex size-8 cursor-pointer items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-elsa-tactile active:scale-95',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
        pressed
          ? 'bg-elsa-wash-secondary text-elsa-accent-secondary-read'
          : 'text-elsa-text-muted hover:bg-elsa-wash-secondary hover:text-elsa-text',
      )}
    >
      {children}
    </button>
  )
}

export function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner {...props} />
    </ReactFlowProvider>
  )
}

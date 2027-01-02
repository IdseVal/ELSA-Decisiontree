'use client'

import '@xyflow/react/dist/style.css'
import { ArrowSquareOut } from '@phosphor-icons/react/dist/ssr/ArrowSquareOut'
import { ArrowUpRight } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { ChatCircleDots } from '@phosphor-icons/react/dist/ssr/ChatCircleDots'
import { CheckCircle } from '@phosphor-icons/react/dist/ssr/CheckCircle'
import { CornersOut } from '@phosphor-icons/react/dist/ssr/CornersOut'
import { Crosshair } from '@phosphor-icons/react/dist/ssr/Crosshair'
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
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useInternalNode,
  useNodesState,
  useOptionsStore,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type EdgeTypes,
  type Node,
  type NodeProps,
  type NodeTypes,
  type OnMove,
  type OnNodeDrag,
} from '@xyflow/react'
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { chrome, chromeLang, shown, type Chrome } from '../chrome.ts'
import type { EditMode } from '../editor/mode.ts'
import { cn } from '../lib/cn.ts'
import {
  isPortalNodeId,
  layoutGraphTopology,
  SPATIAL_NODE_HEIGHT,
  SPATIAL_NODE_WIDTH,
  SPATIAL_PORTAL_HEIGHT,
  SPATIAL_PORTAL_WIDTH,
  SPATIAL_WORLD_SCALE,
  type LayoutNode,
} from '../tree/graph-layout.ts'
import {
  placeSideBubbles,
  type PlacedSideBubble,
  type Point2D,
} from '../tree/side-bubble-placement.ts'
import {
  linksOf,
  type BubbleShapeConfig,
  type CanvasPosition,
  type CrossTreeResolution,
  type DraftNode,
  type ExplanationNode,
  type ExternalThemePreview,
  type GraphTopology,
  type GraphTopologyExternalTarget,
  type GraphTopologyNode,
  type GraphTopologyOption,
  type NodeDetailPayload,
  type NodeId,
} from '../tree/types.ts'
import {
  followAddress,
  PUBLIC_LINKS,
  trailEntriesOf,
  type Links,
  type PageAddress,
} from '../url.ts'
import { Branch } from './Branch.tsx'
import { Bubble, Interior, marked, sheetWords } from './Bubble.tsx'
import { BubbleShape } from './BubbleShape.tsx'
import { Carousel } from './Carousel.tsx'
import { externalThemeVars } from './cross-tree.ts'
import { RelationTray, type RelationTrayItem } from './RelationTray.tsx'
import { Sheet } from './Sheet.tsx'
import type { CanvasViewportSize } from './SpatialContext.tsx'
import {
  nextCameraMode,
  shouldScrollCaptureWheel,
  WheelBoundaryTracker,
  type CameraMode,
} from './spatial-wheel.ts'

export interface CanvasNodePeer {
  readonly name: string
  readonly typing: boolean
}

export interface SpatialBackTarget {
  readonly href: string
  readonly title: string
}

export interface SpatialTreeCanvasProps {
  topology: GraphTopology
  initialNodePayload: NodeDetailPayload
  lang: string
  activeNodeId: NodeId
  initialCameraMode?: CameraMode
  initialViewport?: CanvasViewportSize
  editable?: boolean
  deferLinkNavigation?: boolean
  address: PageAddress
  links?: Links
  initialOpenAside?: ExplanationNode | null
  initialOpenAsideUnbuttoned?: boolean
  backTarget?: SpatialBackTarget | null
  startAgainTarget?: { href: string; title: string } | null
  unavailableRefs?: ReadonlySet<string>
  presenceByNode?: Readonly<Record<string, readonly CanvasNodePeer[]>>
  editMode?: EditMode
  onActiveNodeChange: (nodeId: NodeId, viaRelation?: boolean) => void
  onExternalTargetSelect: (
    target: Extract<GraphTopologyExternalTarget, { status: 'available' }>,
  ) => Promise<void>
  onNodePositionCommit?: (nodeId: NodeId, position: CanvasPosition) => void
  onNodeDragStart?: (nodeId: NodeId) => void
  onNodeDragEnd?: () => void
  onUpArrowSelect?: () => void
  onCameraModeChange?: (mode: CameraMode) => void
  className?: string
}

interface SpatialStepData extends Record<string, unknown> {
  localNode: GraphTopologyNode
  treeId: string
  lang: string
  ui: Chrome
  uiLang: string | undefined
  title: string
  titleLang?: string
  terminalLabel?: string
  terminalLang?: string
  isRoot: boolean
  isActive: boolean
  isHighlighted: boolean
  cameraMode: CameraMode
  nodeWidth: number
  nodeHeight: number
  compactViewport: boolean
  bubbleShape?: BubbleShapeConfig
  placedOptions: readonly PlacedSideBubble[]
  overviewOptions: readonly GraphTopologyOption[]
  overflowOptionCount: number
  renderOverviewImages: boolean
  canvasReady: boolean
  imageHref: (file: string) => string
  peers?: readonly CanvasNodePeer[]
  editable: boolean
  focusedContent: ReactNode | null
  onSelect: (nodeId: NodeId) => void
  boundaryTracker: WheelBoundaryTracker
}

interface SpatialPortalData extends Record<string, unknown> {
  portalTarget: GraphTopologyExternalTarget
  status: 'available' | 'unavailable'
  treeTitle: string
  nodeTitle: string
  portalLabel: string
  unavailableLabel: string
  relationHint: string
  themeColours?: ExternalThemePreview
  isHighlighted: boolean
  cameraMode: CameraMode
  onSelectPortal?: (target: Extract<GraphTopologyExternalTarget, { status: 'available' }>) => void
}

interface SpatialEdgeData extends Record<string, unknown> {
  label: string
  labelLang?: string
  isExternal: boolean
  externalTarget?: GraphTopologyExternalTarget
  targetNodeId?: NodeId
  targetTreeTitle?: string
  targetThemeColours?: ExternalThemePreview
  unavailableLabel: string
  isActiveSource: boolean
  cameraMode: CameraMode
  isSelfLoop: boolean
  parallelIndex: number
  parallelCount: number
  sourceIsPortal: boolean
  targetIsPortal: boolean
  editable: boolean
  onSelectLocal?: (nodeId: NodeId) => void
  onSelectExternal?: (target: Extract<GraphTopologyExternalTarget, { status: 'available' }>) => void
}

type SpatialStepFlowNode = Node<SpatialStepData, 'spatialStep'>
type SpatialPortalFlowNode = Node<SpatialPortalData, 'spatialPortal'>
type SpatialFlowNode = SpatialStepFlowNode | SpatialPortalFlowNode
type SpatialRelationFlowEdge = Edge<SpatialEdgeData, 'spatialEdge'>

interface FocusedCanvasContextValue {
  readonly activeNodeId: NodeId
  readonly cameraMode: CameraMode
  readonly focusedContent: ReactNode | null
  readonly focusedWidth: number
  readonly focusedHeight: number
}

const FocusedCanvasContext = createContext<FocusedCanvasContextValue | null>(null)

interface SearchItem {
  id: string
  kind: 'local' | 'portal'
  title: string
  subtitle?: string
  nodeId?: NodeId
}

const OPTION_TITLE_LIMIT = { characters: 120 }
const RELATION_LABEL_LIMIT = { characters: 80 }
const MAX_OVERVIEW_SATELLITES = 8
const OVERVIEW_SIDE_RADIUS = 44
const FOCUSED_SIDE_RADIUS = 30
const FOCUSED_EDGE_CLEARANCE_RAD = Math.PI / 12
const FOCUSED_RING_STEP_X = 248
const CAMERA_ANIM_MS = 420
const FOCUSED_BLOCKED_SECTORS: ReadonlyArray<readonly [number, number]> = [
  [-Math.PI * 0.7, -Math.PI * 0.3],
  [Math.PI * 0.3, Math.PI * 0.7],
]

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100
}

function ellipseRadiusAt(rx: number, ry: number, angleRad: number): number {
  const c = Math.cos(angleRad)
  const s = Math.sin(angleRad)
  const denom = Math.hypot(ry * c, rx * s)
  return denom > 1e-6 ? (rx * ry) / denom : Math.min(rx, ry)
}

function rectRadiusAt(rx: number, ry: number, angleRad: number): number {
  const ac = Math.abs(Math.cos(angleRad))
  const as = Math.abs(Math.sin(angleRad))
  const tx = ac > 1e-6 ? rx / ac : Infinity
  const ty = as > 1e-6 ? ry / as : Infinity
  return Math.min(tx, ty)
}

function perimeterPoint(
  center: Point2D,
  width: number,
  height: number,
  angleRad: number,
  rectangular: boolean,
): Point2D {
  const rx = width / 2
  const ry = height / 2
  const dist = rectangular ? rectRadiusAt(rx, ry, angleRad) : ellipseRadiusAt(rx, ry, angleRad)
  return {
    x: center.x + Math.cos(angleRad) * dist,
    y: center.y + Math.sin(angleRad) * dist,
  }
}

function radialAnchorOnEllipse(
  rx: number,
  ry: number,
  angleRad: number,
  stemLength: number,
): { rimX: number; rimY: number; anchorX: number; anchorY: number } {
  const ux = Math.cos(angleRad)
  const uy = Math.sin(angleRad)
  const rRim = ellipseRadiusAt(rx, ry, angleRad)
  return {
    rimX: roundCoord(rx + ux * rRim),
    rimY: roundCoord(ry + uy * rRim),
    anchorX: roundCoord(rx + ux * (rRim + stemLength)),
    anchorY: roundCoord(ry + uy * (rRim + stemLength)),
  }
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const DEFAULT_INITIAL_VIEWPORT: CanvasViewportSize = { width: 1280, height: 548, windowHeight: 640 }

function computeActiveNodeLayout(
  viewport: CanvasViewportSize,
  topology: GraphTopology,
  nodePayload: NodeDetailPayload,
  activeNodeId: NodeId,
  lang: string,
  editMode: EditMode | undefined,
  startAgainTarget: { href: string; title: string } | null | undefined,
) {
  const activeNode = nodePayload.node.id === activeNodeId ? nodePayload.node : null
  const optionCount = activeNode
    ? activeNode.options.filter((option, index) => {
        if (editMode !== undefined) return true
        return shown(option.title, lang, `${activeNodeId}.options[${index}].title`, false).value !== ''
      }).length
    : (topology.nodes.find((n) => n.id === activeNodeId)?.optionCount ?? 0)
  const sideAdd = activeNode ? (editMode?.slots.sideAdd?.(activeNode) ?? null) : null
  const hasSideBubbles = optionCount > 0 || sideAdd !== null
  const sideAddBelow =
    viewport.width < 792 && viewport.windowHeight > 743 && optionCount === 0 && sideAdd !== null
  const answerRows = (() => {
    if (!activeNode) return 1
    const has = linksOf(activeNode)
    const structureCount = editMode?.slots.structure?.(activeNode).length ?? 0
    const count =
      has.terminal !== undefined
        ? startAgainTarget
          ? 1
          : 0
        : has.relations.length + structureCount
    if (count <= 0) return 0
    if (count <= 2) return 1
    return 2
  })()
  const collapsedMode = optionsCollapsedMode(viewport.width, viewport.windowHeight, optionCount)
  const focusedBox = computeFocusedBox(
    viewport.width,
    viewport.height,
    viewport.windowHeight,
    hasSideBubbles && collapsedMode === 'none',
    collapsedMode === 'below',
    sideAddBelow,
    answerRows,
  )
  return {
    optionCount,
    sideAdd,
    hasSideBubbles,
    sideAddBelow,
    answerRows,
    collapsedMode,
    focusedBox,
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function optionsCollapsedMode(
  viewportW: number,
  windowH: number,
  optionCount: number,
): 'none' | 'left' | 'below' {
  if (optionCount <= 0) return 'none'
  const collapsed =
    viewportW < 792 ||
    (viewportW < 1200 && windowH <= 743) ||
    (windowH <= 639 && optionCount >= 7) ||
    (windowH <= 549 && optionCount >= 5) ||
    (viewportW < 1200 && optionCount >= 5) ||
    (viewportW < 1000 && optionCount >= 4) ||
    (viewportW < 770 && optionCount >= 3) ||
    (viewportW < 520 && optionCount >= 2)
  if (!collapsed) return 'none'
  return viewportW >= 1200 && windowH <= 639 ? 'left' : 'below'
}

function computeFocusedBox(
  viewportW: number,
  viewportH: number,
  windowH: number,
  hasSideBubbles: boolean,
  optionsCollapsedBelow = false,
  sideAddBelow = false,
  answerRows = 1,
): { width: number; height: number; topBand: number; compact: boolean; shortWindow: boolean } {
  const compact = viewportW < 792
  const shortWindow = windowH < 640
  const width = compact
    ? Math.max(296, Math.min(SPATIAL_NODE_WIDTH, viewportW - 24))
    : hasSideBubbles && viewportW < 1200
      ? Math.max(540, Math.min(SPATIAL_NODE_WIDTH, viewportW - 432))
      : SPATIAL_NODE_WIDTH
  if (compact) {
    const upAllowance = shortWindow ? 42 : 58
    const stripAllowance = shortWindow || viewportW <= 479 ? 20 : 43
    const answersAllowance = answerRows <= 0 ? 8 : answerRows === 1 ? 68 : 140
    const belowSlotAllowance = optionsCollapsedBelow ? 34 : sideAddBelow ? 46 : 6
    const hudAllowance = viewportH >= 640 || answerRows <= 1 ? 52 : 0
    const belowAllowance = stripAllowance + answersAllowance + belowSlotAllowance + hudAllowance
    const height = Math.max(200, Math.min(540, viewportH - upAllowance - belowAllowance))
    return { width: Math.round(width), height: Math.round(height), topBand: upAllowance, compact, shortWindow }
  }
  if (shortWindow) {
    const bottomReserve = 88 + (optionsCollapsedBelow ? 28 : 0)
    const height = Math.max(240, Math.min(580, viewportH - 26 - bottomReserve))
    const topBand = Math.max(26, Math.round((viewportH - height - bottomReserve) / 2))
    return { width: Math.round(width), height: Math.round(height), topBand, compact, shortWindow }
  }
  const bottomReserve = 111 + (optionsCollapsedBelow ? 28 : 0)
  const height = Math.max(353, Math.min(580, viewportH - 56 - bottomReserve))
  const topBand = Math.max(56, Math.round((viewportH - height - bottomReserve) / 2))
  return { width: Math.round(width), height: Math.round(height), topBand, compact, shortWindow }
}

function optionPicture(
  target: ExplanationNode | null,
  treeId: string,
  lang: string,
  links: Links,
  draft: boolean,
): { src: string; alt: string; lang: string | undefined } | null {
  const image = target?.images[0]
  if (!target || !image) return null
  const description = shown(image.description, lang, `${target.id}.images[${image.file}].description`, draft)
  return { src: links.image(treeId, image.file), alt: description.value, lang: description.lang }
}

function FocusedUpArrow({
  address,
  ui,
  uiLang,
  links,
  titleOf,
  backTarget,
  onSelectLocalParent,
}: {
  address: PageAddress
  ui: Chrome
  uiLang: string | undefined
  links: Links
  titleOf: (id: string) => string
  backTarget: SpatialBackTarget | null
  onSelectLocalParent?: () => void
}) {
  const parent = address.trail.length - 1
  if (parent < 0 && !backTarget) return null
  const href = parent >= 0 ? links.trail(address, parent) : backTarget!.href
  const parentTitle = parent >= 0 ? titleOf(address.trail[parent]!) : backTarget!.title

  return (
    <a
      className="up-arrow"
      href={href}
      rel="prev"
      aria-labelledby="up-label"
      onClick={
        parent >= 0 && onSelectLocalParent
          ? (event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
              event.preventDefault()
              onSelectLocalParent()
            }
          : undefined
      }
    >
      <span hidden id="up-label" lang={uiLang}>
        {ui.up(parentTitle)}
      </span>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
        <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
      </svg>
    </a>
  )
}

function FocusedOverlay({
  title,
  picture,
  aside,
  asideAddress,
  open,
  unbuttoned = false,
  treeId,
  lang,
  ui,
  uiLang,
  links,
  idPrefix,
  edit,
  remove,
}: {
  title: ReactNode
  picture: { src: string; alt: string; lang: string | undefined } | null
  aside: ExplanationNode | null
  asideAddress: PageAddress | null
  open: boolean
  unbuttoned?: boolean
  treeId: string
  lang: string
  ui: Chrome
  uiLang: string | undefined
  links: Links
  idPrefix: string
  edit?: EditMode
  remove?: ReactNode
}) {
  const draft = edit !== undefined
  const href = asideAddress ? links.node(asideAddress) : undefined

  return (
    <Sheet
      className={`overlay${unbuttoned ? ' overlay--unbuttoned' : ''}`}
      summary={
        <>
          {picture ? (
            <img
              className="option-image"
              src={picture.src}
              alt={picture.alt}
              lang={picture.lang}
              width={100}
              height={100}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <span className="option-image option-image--empty" />
          )}
          <span className="option-title">{title}</span>
        </>
      }
      pages={
        aside && asideAddress
          ? [
              <div key={aside.id} className="overlay-interior" lang={lang} data-node={aside.id}>
                <Interior
                  node={aside}
                  treeId={treeId}
                  lang={lang}
                  ui={ui}
                  uiLang={uiLang}
                  idPrefix={idPrefix}
                  href={href}
                  edit={edit}
                />
                {aside.options.length > 0 && (
                  <>
                    <span hidden id={`${idPrefix}options-label`} lang={uiLang}>
                      {ui.options}
                    </span>
                    <ul className="overlay-options" aria-labelledby={`${idPrefix}options-label`}>
                      {aside.options.map((option, index) => {
                        const said = shown(option.title, lang, `${aside.id}.options[${index}].title`, draft)
                        return (
                          (draft || said.value !== '') && (
                            <li key={option.target}>
                              <a href={links.follow(asideAddress, option.target)} lang={said.lang}>
                                {said.value}
                              </a>
                            </li>
                          )
                        )
                      })}
                    </ul>
                  </>
                )}
                {remove}
              </div>,
            ]
          : []
      }
      open={open}
      cross
      words={sheetWords(ui)}
      uiLang={uiLang}
      idPrefix={idPrefix}
    />
  )
}

function CollapsedOptionsSheet({
  node,
  address,
  links,
  ui,
  uiLang,
  draft,
  visible,
}: {
  node: DraftNode
  address: PageAddress
  links: Links
  ui: Chrome
  uiLang: string | undefined
  draft: boolean
  visible: boolean
}) {
  const lang = address.lang
  const options = node.options
    .map((option, index) => ({
      option,
      title: shown(option.title, lang, `${node.id}.options[${index}].title`, draft),
    }))
    .filter(({ title }) => draft || title.value !== '')
  if (options.length === 0) return null
  return (
    <div className={cn('options-collapsed', visible && 'spatial-options-collapsed-visible')}>
      <Sheet
        className="options-sheet"
        summary={<span lang={uiLang}>{`${ui.options} (${options.length})`}</span>}
        items={options.map(({ option, title }) => ({
          href: links.follow(address, option.target),
          label: title.value,
          lang: title.lang,
        }))}
        words={sheetWords(ui)}
        uiLang={uiLang}
      />
    </div>
  )
}

function FocusedSideBubbles({
  node,
  asides,
  openAside,
  openAsideUnbuttoned = false,
  address,
  links,
  ui,
  uiLang,
  placedOptions,
  connectedEdgeAngles,
  nodeWidth,
  nodeHeight,
  compactViewport,
  collapsedMode,
  edit,
}: {
  node: DraftNode
  asides: Readonly<Record<NodeId, ExplanationNode>>
  openAside: ExplanationNode | null
  openAsideUnbuttoned?: boolean
  address: PageAddress
  links: Links
  ui: Chrome
  uiLang: string | undefined
  placedOptions: readonly PlacedSideBubble[]
  connectedEdgeAngles: readonly number[]
  nodeWidth: number
  nodeHeight: number
  compactViewport: boolean
  collapsedMode: 'none' | 'left' | 'below'
  edit?: EditMode
}) {
  const lang = address.lang
  const draft = edit !== undefined
  const options = node.options
    .map((option, index) => ({
      option,
      index,
      title: shown(option.title, lang, `${node.id}.options[${index}].title`, draft),
    }))
    .filter(({ title }) => draft || title.value !== '')
  const count = options.length
  const sideAdd = edit?.slots.sideAdd?.(node) ?? null
  const drawn = count + (sideAdd ? 1 : 0)
  const extra =
    openAside && (compactViewport || openAsideUnbuttoned || !(openAside.id in asides))
      ? openAside
      : null

  if (drawn === 0 && !extra) return null

  const rx = nodeWidth / 2
  const ry = nodeHeight / 2

  interface FocusedSlotLayout {
    slotIndex: number
    rimX: number
    rimY: number
    anchorX: number
    anchorY: number
    slotHeight: number
    side: 'right' | 'left'
    angleDeg: number
    ring: number
  }

  const slotLayouts: FocusedSlotLayout[] = Array.from({ length: drawn }, (_, slotIndex) => {
    const placed = placedOptions[slotIndex]
    const angleRad = placed?.angleRad ?? (slotIndex % 2 === 0 ? 0 : Math.PI)
    const ring = placed?.ring ?? 0
    const side: 'right' | 'left' = placed?.side ?? (Math.cos(angleRad) >= -1e-9 ? 'right' : 'left')
    const stem = 16 + ring * FOCUSED_RING_STEP_X
    const { rimX, rimY, anchorX, anchorY } = radialAnchorOnEllipse(rx, ry, angleRad, stem)
    return {
      slotIndex,
      rimX,
      rimY,
      anchorX,
      anchorY,
      slotHeight: 100,
      side,
      angleDeg: Math.round((angleRad * 180) / Math.PI),
      ring,
    }
  })

  const groups = new Map<string, FocusedSlotLayout[]>()
  for (const item of slotLayouts) {
    const key = `${item.side}:${item.ring}`
    const list = groups.get(key) ?? []
    list.push(item)
    groups.set(key, list)
  }

  const EDGE_CLEARANCE_Y = 34
  const bandsForWing = (side: 'right' | 'left'): Array<{ lo: number; hi: number }> => {
    const blocked: Array<[number, number]> = []
    for (const ang of connectedEdgeAngles) {
      const cos = Math.cos(ang)
      const sin = Math.sin(ang)
      const onWing = (side === 'right' ? cos > 0 : cos < 0) && Math.abs(sin) <= 0.3
      if (!onWing) continue
      const rawY = ry + (sin / Math.abs(cos)) * (rx + 16 + 118)
      if (rawY + EDGE_CLEARANCE_Y <= 0 || rawY - EDGE_CLEARANCE_Y >= nodeHeight) continue
      blocked.push([Math.max(0, rawY - EDGE_CLEARANCE_Y), Math.min(nodeHeight, rawY + EDGE_CLEARANCE_Y)])
    }
    if (blocked.length === 0) return [{ lo: 0, hi: nodeHeight }]
    blocked.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    const merged: Array<[number, number]> = []
    for (const [lo, hi] of blocked) {
      const prev = merged[merged.length - 1]
      if (!prev || lo > prev[1]) merged.push([lo, hi])
      else if (hi > prev[1]) prev[1] = hi
    }
    const free: Array<{ lo: number; hi: number }> = []
    let cursor = 0
    for (const [lo, hi] of merged) {
      if (lo - cursor >= 44) free.push({ lo: cursor, hi: lo })
      cursor = Math.max(cursor, hi)
    }
    if (nodeHeight - cursor >= 44) free.push({ lo: cursor, hi: nodeHeight })
    return free.length > 0 ? free : [{ lo: 0, hi: nodeHeight }]
  }

  for (const group of groups.values()) {
    const side = group[0]!.side
    const bands = bandsForWing(side)
    const buckets = bands.map(() => [] as FocusedSlotLayout[])
    for (const item of group) {
      let bestIdx = 0
      let bestDist = Infinity
      for (let b = 0; b < bands.length; b += 1) {
        const band = bands[b]!
        const dist =
          item.anchorY < band.lo ? band.lo - item.anchorY : item.anchorY > band.hi ? item.anchorY - band.hi : 0
        if (dist < bestDist) {
          bestDist = dist
          bestIdx = b
        }
      }
      buckets[bestIdx]!.push(item)
    }

    for (let b = 0; b < bands.length; b += 1) {
      const band = bands[b]!
      const items = buckets[b]!
      if (items.length === 0) continue
      items.sort((a, bItem) => a.anchorY - bItem.anchorY)
      const avail = band.hi - band.lo
      let bandSlotH = 100
      let bandGap = 4
      if (items.length === 1) {
        bandSlotH = Math.min(100, Math.max(44, Math.floor(avail)))
        bandGap = 0
      } else {
        const withGap = (avail - (items.length - 1) * 4) / items.length
        if (withGap >= 100) {
          bandSlotH = 100
          bandGap = 4
        } else if (avail / items.length >= 90) {
          bandSlotH = Math.min(100, Math.round((avail / items.length) * 100) / 100)
          bandGap = 0
        } else {
          bandSlotH = Math.max(44, Math.floor((avail - (items.length - 1) * 4) / items.length))
          bandGap = 4
        }
      }
      for (const item of items) item.slotHeight = bandSlotH

      const halfH = bandSlotH / 2
      const minY = Math.min(band.lo + halfH, (band.lo + band.hi) / 2)
      const maxY = Math.max(minY, band.hi - halfH)
      if (items.length === 1) {
        items[0]!.anchorY = roundCoord(Math.max(minY, Math.min(maxY, items[0]!.anchorY)))
        continue
      }
      const maxStep = (maxY - minY) / (items.length - 1)
      const step = Math.min(bandSlotH + bandGap, maxStep)
      const origMean = items.reduce((sum, item) => sum + item.anchorY, 0) / items.length
      for (let i = 1; i < items.length; i += 1) {
        const prev = items[i - 1]!
        const curr = items[i]!
        if (curr.anchorY - prev.anchorY < step) {
          curr.anchorY = prev.anchorY + step
        }
      }
      const newMean = items.reduce((sum, item) => sum + item.anchorY, 0) / items.length
      const shift = origMean - newMean
      for (const item of items) {
        item.anchorY = roundCoord(item.anchorY + shift)
      }
      if (items[0]!.anchorY < minY) {
        const pushDown = minY - items[0]!.anchorY
        for (const item of items) item.anchorY = roundCoord(item.anchorY + pushDown)
      }
      const last = items[items.length - 1]!
      if (last.anchorY > maxY) {
        const pushUp = last.anchorY - maxY
        for (const item of items) item.anchorY = roundCoord(item.anchorY - pushUp)
      }
      if (items[0]!.anchorY < minY) {
        for (let i = 0; i < items.length; i += 1) {
          items[i]!.anchorY = roundCoord(minY + i * maxStep)
        }
      }
    }
  }

  const capsuleHalfW = (dy: number): number => {
    const clampedDy = Math.min(ry, Math.abs(dy))
    if (rx >= ry) {
      return rx - ry + Math.sqrt(Math.max(0, ry * ry - clampedDy * clampedDy))
    }
    const norm = clampedDy / Math.max(1, ry)
    return rx * Math.sqrt(Math.max(0, 1 - norm * norm))
  }
  for (const item of slotLayouts) {
    const pillHalfH = item.slotHeight / 2
    const dyCenter = Math.abs(item.anchorY - ry)
    const dyClosest = Math.max(0, dyCenter - pillHalfH)
    const rimAtY = capsuleHalfW(dyCenter)
    const rimClear = capsuleHalfW(dyClosest)
    const stem = 16 + item.ring * FOCUSED_RING_STEP_X
    if (item.side === 'right') {
      item.rimX = roundCoord(rx + rimAtY)
      item.rimY = roundCoord(item.anchorY)
      item.anchorX = roundCoord(rx + rimClear + stem)
    } else {
      item.rimX = roundCoord(rx - rimAtY)
      item.rimY = roundCoord(item.anchorY)
      item.anchorX = roundCoord(rx - rimClear - stem)
    }
  }

  const stems = slotLayouts.map((item) => ({
    key: `stem-${item.slotIndex}`,
    x1: item.rimX,
    y1: item.rimY,
    x2: item.anchorX,
    y2: item.anchorY,
  }))

  const placeStyleFor = (
    slotIndex: number,
  ): {
    style: CSSProperties
    side: 'right' | 'left'
    angleDeg: number
    ring: number
    align: 'right' | 'left'
    compactSlot: boolean
  } => {
    const item = slotLayouts[slotIndex]!
    const align = item.side
    const transform = align === 'right' ? 'translate(0, -50%)' : 'translate(-100%, -50%)'
    return {
      style: {
        left: `${item.anchorX}px`,
        top: `${item.anchorY}px`,
        transform,
        '--spatial-option-h': `${item.slotHeight}px`,
      } as CSSProperties,
      side: item.side,
      angleDeg: item.angleDeg,
      ring: item.ring,
      align,
      compactSlot: item.slotHeight < 88,
    }
  }

  return (
    <>
      <span hidden id="options-label" lang={uiLang}>
        {ui.options}
      </span>
      {drawn > 0 && !compactViewport && (
        <>
          <ul
            className="options spatial-options"
            aria-labelledby="options-label"
            data-count={count}
          >
            {options.map(({ option, index, title: said }, at) => {
              const target = asides[option.target] ?? null
              const targetAddress: PageAddress | null = target ? followAddress(address, target.id) : null
              const title =
                edit?.slots.field?.(node, `options[${index}].title`, option.title[lang] ?? '', OPTION_TITLE_LIMIT) ??
                marked(said)
              const placement = placeStyleFor(at)
              return (
                <li
                  key={option.target}
                  className="spatial-option-item"
                  data-side={placement.side}
                  data-align={placement.align}
                  data-side-bubble={option.target}
                  data-angle-deg={placement.angleDeg}
                  data-ring={placement.ring}
                  data-compact-slot={placement.compactSlot ? 'true' : undefined}
                  style={placement.style}
                >
                  <FocusedOverlay
                    title={title}
                    picture={optionPicture(target, address.treeId, lang, links, draft)}
                    aside={target}
                    asideAddress={targetAddress}
                    open={!openAsideUnbuttoned && target !== null && openAside?.id === target.id}
                    treeId={address.treeId}
                    lang={lang}
                    ui={ui}
                    uiLang={uiLang}
                    links={links}
                    idPrefix={`a${index}-`}
                    edit={edit}
                    remove={edit?.slots.sideDelete?.(node, index)}
                  />
                </li>
              )
            })}
            {sideAdd && (() => {
              const placement = placeStyleFor(count)
              return (
                <li
                  className="options-add spatial-option-item"
                  data-side={placement.side}
                  data-align={placement.align}
                  data-angle-deg={placement.angleDeg}
                  data-ring={placement.ring}
                  data-compact-slot={placement.compactSlot ? 'true' : undefined}
                  style={placement.style}
                >
                  {sideAdd}
                </li>
              )
            })()}
          </ul>
          {collapsedMode === 'none' && (
            <svg
              className="spatial-option-stems pointer-events-none"
              width={nodeWidth}
              height={nodeHeight}
              aria-hidden="true"
              focusable="false"
            >
              {stems.map((stem) => (
                <line
                  key={stem.key}
                  x1={stem.x1}
                  y1={stem.y1}
                  x2={stem.x2}
                  y2={stem.y2}
                  className="spatial-option-stem-line"
                />
              ))}
            </svg>
          )}
        </>
      )}
      {extra && (() => {
        const extraOptionIndex = !openAsideUnbuttoned
          ? node.options.findIndex((option) => option.target === extra.id)
          : -1
        return (
          <div className="options-extra">
            <FocusedOverlay
              title={marked(shown(extra.title, lang, `${extra.id}.title`, draft))}
              picture={null}
              aside={extra}
              asideAddress={followAddress(address, extra.id)}
              open
              unbuttoned
              treeId={address.treeId}
              lang={lang}
              ui={ui}
              uiLang={uiLang}
              links={links}
              idPrefix="ax-"
              edit={edit}
              remove={extraOptionIndex >= 0 ? edit?.slots.sideDelete?.(node, extraOptionIndex) : undefined}
            />
          </div>
        )
      })()}
      {count > 0 && collapsedMode !== 'below' && (
        <CollapsedOptionsSheet
          node={node}
          address={address}
          links={links}
          ui={ui}
          uiLang={uiLang}
          draft={draft}
          visible={collapsedMode === 'left'}
        />
      )}
    </>
  )
}

function FocusedAnswers({
  node,
  address,
  root,
  ui,
  uiLang,
  links,
  titleOf,
  externalTargets,
  startAgainTarget,
  edit,
  deferLinkNavigation = false,
  onLocalSelect,
  onStartAgain,
}: {
  node: DraftNode
  address: PageAddress
  root: NodeId
  ui: Chrome
  uiLang: string | undefined
  links: Links
  titleOf: (id: string) => string
  externalTargets: Readonly<Record<string, CrossTreeResolution>>
  startAgainTarget?: { href: string; title: string } | null
  edit?: EditMode
  deferLinkNavigation?: boolean
  onLocalSelect: (targetNodeId: NodeId, href: string) => void
  onStartAgain: (href: string) => void
}) {
  const { relations } = linksOf(node)
  const lang = address.lang
  const offered = edit?.slots.structure?.(node) ?? []
  const draft = edit !== undefined
  const steps = relations
    .map((relation, index) => ({
      relation,
      index,
      label: shown(relation.label, lang, `${node.id}.relations[${index}].label`, draft),
    }))
    .filter(({ label }) => draft || label.value !== '')
  const isStep = node.kind === 'step' && (draft || steps.length > 0)
  const counted = isStep || offered.length > 0
  const named = (word: string, targetTitle: string): string =>
    draft || targetTitle !== '' ? `${word}: ${targetTitle}` : word
  const titled = draft || shown(node.title, lang, `${node.id}.title`).value !== ''
  const labelledBy = titled ? 'node-title' : undefined

  if (isStep && !edit?.slots.field && offered.length === 0) {
    const unbounded = steps.length > 5
    const items: RelationTrayItem[] = steps.map(({ relation, index, label }) => {
      if (relation.target.kind === 'local') {
        const href = links.follow(address, relation.target.nodeId)
        const targetTitle = titleOf(relation.target.nodeId)
        return {
          kind: 'local',
          key: String(index),
          nodeId: relation.target.nodeId,
          href,
          slides: false,
          label: label.value,
          labelLang: label.lang,
          name: named(label.value, targetTitle),
        }
      }

      const targetKey = relation.target.ref
      const resolution = externalTargets[targetKey]
      if (resolution?.status === 'available') {
        const targetTreeShown = shown(resolution.treeTitle, lang, `${relation.target.treeId}.title`, draft)
        const targetTreeTitle = targetTreeShown.value || relation.target.treeId
        const targetNodeTitle = shown(resolution.nodeTitle, lang, `${targetKey}.title`, draft).value
        const hint = ui.crossTreeRelationHint(targetTreeTitle)
        const name = targetNodeTitle
          ? `${label.value}: ${targetNodeTitle} (${hint})`
          : `${label.value} (${hint})`
        return {
          kind: 'external-available',
          key: String(index),
          targetKey,
          treeId: relation.target.treeId,
          nodeId: relation.target.nodeId,
          label: label.value,
          labelLang: label.lang,
          targetTreeTitle,
          targetTreeTitleLang: targetTreeShown.lang,
          targetLanguages: resolution.languages,
          targetDefaultLang: resolution.defaultLanguage,
          themeColours: resolution.themeColours,
          hint,
          name,
        }
      }

      return {
        kind: 'external-unavailable',
        key: String(index),
        targetKey,
        label: label.value,
        labelLang: label.lang,
        name: `${label.value} — ${ui.crossTreeUnavailable}`,
      }
    })

    return (
      <RelationTray
        items={items}
        className={
          unbounded
            ? `answers spatial-answers answers--unbounded answers--${steps.length}`
            : `answers spatial-answers answers--${steps.length}`
        }
        labelledBy={labelledBy}
        unbounded={unbounded}
        currentLang={lang}
        nextTrail={trailEntriesOf(address)}
        words={{ unavailableLabel: ui.crossTreeUnavailable }}
        uiLang={uiLang}
        onLocalSelect={onLocalSelect}
      />
    )
  }

  const startAgainHref =
    startAgainTarget?.href ?? links.node({ ...address, trail: [], crossTrail: undefined, nodeId: root })
  const startAgainTitle = startAgainTarget?.title ?? titleOf(root)
  const editorUnbounded = edit?.slots.field !== undefined && steps.length + offered.length > 6
  const trayClass = counted
    ? editorUnbounded
      ? `answers spatial-answers answers--unbounded answers--${steps.length + offered.length}`
      : `answers spatial-answers answers--${steps.length + offered.length}`
    : 'answers spatial-answers'

  return (
    <div
      className={trayClass}
      role="group"
      aria-labelledby={labelledBy}
      data-unbounded-relations={editorUnbounded ? 'true' : undefined}
    >
      {isStep ? (
        steps.map(({ relation, index, label }) => {
          const words =
            edit?.slots.field?.(node, `relations[${index}].label`, relation.label[lang] ?? '', RELATION_LABEL_LIMIT) ??
            marked(label)
          if (relation.target.kind === 'external' && edit?.slots.field) {
            const targetKey = relation.target.ref
            const resolution = externalTargets[targetKey]
            const available = resolution?.status === 'available'
            const targetTreeTitle = available
              ? shown(resolution.treeTitle, lang, `${relation.target.treeId}.title`, false).value ||
                relation.target.treeId
              : relation.target.treeId
            const targetNodeTitle = available
              ? shown(resolution.nodeTitle, lang, `${targetKey}.title`, false).value || relation.target.nodeId
              : relation.target.nodeId
            const badgeText = available
              ? `${targetTreeTitle} › ${targetNodeTitle}`
              : `${ui.crossTreeUnavailable} (${targetKey})`
            const hint = available
              ? ui.crossTreeRelationHint(`${targetTreeTitle}: ${targetNodeTitle}`)
              : ui.crossTreeUnavailable
            return (
              <div
                key={index}
                style={available ? externalThemeVars(resolution.themeColours) : undefined}
                className="branch answer answer--next answer--external-editor"
                data-external-target={targetKey}
                data-external-theme={available ? '' : undefined}
                data-external-unavailable={!available ? '' : undefined}
                title={hint}
              >
                <span className="branch-label">
                  <span className="branch-title">{words}</span>
                  <span className="external-editor-target" lang={uiLang} data-clamp="">
                    {available ? (
                      <ArrowSquareOut size={12} weight="light" aria-hidden="true" />
                    ) : (
                      <LinkBreak size={12} weight="light" aria-hidden="true" />
                    )}
                    <span>{badgeText}</span>
                  </span>
                </span>
                {edit.slots.answerMoves?.(node, index)}
                {edit.slots.relationUnlink?.(node, index)}
              </div>
            )
          }
          const isLocal = relation.target.kind === 'local'
          const href = isLocal
            ? links.follow(address, relation.target.nodeId)
            : `/${relation.target.treeId}/${relation.target.nodeId}`
          const targetTitle = isLocal ? titleOf(relation.target.nodeId) : ''
          return (
            <Branch
              key={index}
              className="answer answer--next"
              href={href}
              slides={false}
              title={words}
              name={named(label.value, targetTitle)}
              onClick={
                isLocal && !deferLinkNavigation
                  ? (event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
                      if (
                        event.target instanceof Element &&
                        event.target.closest('textarea, input, button, [data-field], .answer-move')
                      ) {
                        return
                      }
                      event.preventDefault()
                      onLocalSelect((relation.target as { kind: 'local'; nodeId: NodeId }).nodeId, href)
                    }
                  : undefined
              }
            >
              {edit?.slots.answerMoves?.(node, index)}
            </Branch>
          )
        })
      ) : (
        <Branch
          className="answer answer--start-again"
          href={startAgainHref}
          word={ui.startAgain}
          wordLang={uiLang}
          title={startAgainTitle}
          name={named(ui.startAgain, startAgainTitle)}
          onClick={
            startAgainTarget
              ? undefined
              : (event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
                  event.preventDefault()
                  onStartAgain(startAgainHref)
                }
          }
        />
      )}
      {offered}
    </div>
  )
}

const SpatialStepNode = memo(function SpatialStepNode({ data }: NodeProps<SpatialStepFlowNode>) {
  const {
    localNode,
    lang,
    ui,
    title,
    titleLang,
    terminalLabel,
    terminalLang,
    isRoot,
    isActive,
    isHighlighted,
    cameraMode,
    nodeWidth,
    nodeHeight,
    bubbleShape,
    placedOptions,
    overviewOptions,
    overflowOptionCount,
    renderOverviewImages,
    canvasReady,
    imageHref,
    peers,
    editable,
    focusedContent,
    onSelect,
    boundaryTracker,
  } = data

  const liveFocused = useContext(FocusedCanvasContext)
  const effectiveCameraMode = liveFocused?.cameraMode ?? cameraMode
  const effectiveIsActive = liveFocused ? liveFocused.activeNodeId === localNode.id : isActive
  const effectiveFocusedContent =
    liveFocused && effectiveIsActive ? liveFocused.focusedContent : focusedContent
  const effectiveWidth =
    liveFocused && effectiveIsActive && effectiveCameraMode === 'focused'
      ? liveFocused.focusedWidth
      : nodeWidth
  const effectiveHeight =
    liveFocused && effectiveIsActive && effectiveCameraMode === 'focused'
      ? liveFocused.focusedHeight
      : nodeHeight
  const showFocused =
    effectiveIsActive && effectiveCameraMode === 'focused' && effectiveFocusedContent !== null
  const focusedWrapRef = useRef<HTMLDivElement | null>(null)
  const isTerminal = localNode.kind === 'terminal'
  const isDraftEmpty = localNode.kind === 'draft-empty'
  const rx = effectiveWidth / 2
  const ry = effectiveHeight / 2

  useEffect(() => {
    if (!showFocused) return
    const el = focusedWrapRef.current
    if (!el) return
    const onNativeWheel = (event: WheelEvent) => {
      if (
        shouldScrollCaptureWheel(event.target, event.deltaY, {
          ctrlKey: event.ctrlKey,
          state: boundaryTracker,
        })
      ) {
        event.stopPropagation()
      }
    }
    el.addEventListener('wheel', onNativeWheel, { passive: true })
    return () => el.removeEventListener('wheel', onNativeWheel)
  }, [showFocused, boundaryTracker])

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (showFocused) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(localNode.id)
    }
  }

  const mainImageSrc =
    renderOverviewImages && localNode.mainImageFile ? imageHref(localNode.mainImageFile) : null
  const mainImageAlt = localNode.mainImageDescription
    ? shown(localNode.mainImageDescription, lang, `${localNode.id}.images[0].description`).value
    : ''

  if (showFocused) {
    return (
      <div
        ref={focusedWrapRef}
        className="elsa-graph-node spatial-node-focused-wrap nodrag nopan relative"
        style={canvasReady ? { width: effectiveWidth, height: effectiveHeight } : undefined}
        data-graph-node={localNode.id}
        data-node-kind={localNode.kind}
        data-active="true"
        data-focused-node="true"
      >
        <Handle type="target" position={Position.Top} className="elsa-graph-handle" isConnectable={false} />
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
        {effectiveFocusedContent}
        <Handle type="source" position={Position.Bottom} className="elsa-graph-handle" isConnectable={false} />
      </div>
    )
  }

  const stems: Array<{ key: string; x1: number; y1: number; x2: number; y2: number }> = []
  const satelliteRenderItems = overviewOptions.map((option, idx) => {
    const placed = placedOptions[idx]
    const angleRad = placed?.angleRad ?? (idx % 2 === 0 ? 0 : Math.PI)
    const ring = placed?.ring ?? 0
    const side = placed?.side ?? (Math.cos(angleRad) >= -1e-9 ? 'right' : 'left')
    const stemLen = 30 + ring * 110 + OVERVIEW_SIDE_RADIUS
    const anchor = radialAnchorOnEllipse(rx, ry, angleRad, stemLen)
    stems.push({
      key: `ov-stem-${option.target}-${idx}`,
      x1: anchor.rimX,
      y1: anchor.rimY,
      x2: anchor.anchorX,
      y2: anchor.anchorY,
    })
    const optTitle = shown(option.title, lang, `${localNode.id}.options[${option.index}].title`).value || option.target
    return {
      option,
      optTitle,
      x: anchor.anchorX,
      y: anchor.anchorY,
      angleDeg: Math.round((angleRad * 180) / Math.PI),
      ring,
      side,
      thumbSrc:
        renderOverviewImages && option.mainImageFile ? imageHref(option.mainImageFile) : null,
    }
  })

  return (
    <div
      className={cn(
        'elsa-graph-node spatial-node-overview group relative select-none',
        editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
      )}
      style={{ width: nodeWidth, height: nodeHeight }}
      data-graph-node={localNode.id}
      data-node-kind={localNode.kind}
      data-active={isActive ? 'true' : undefined}
      data-highlighted={isHighlighted ? 'true' : undefined}
      role="button"
      tabIndex={effectiveCameraMode === 'overview' ? 0 : -1}
      aria-current={effectiveIsActive ? 'location' : undefined}
      aria-label={title}
      onKeyDown={handleKeyDown}
    >
      <Handle type="target" position={Position.Top} className="elsa-graph-handle" isConnectable={false} />

      {stems.length > 0 && (
        <svg
          className="spatial-option-stems pointer-events-none"
          width={nodeWidth}
          height={nodeHeight}
          aria-hidden="true"
          focusable="false"
        >
          {stems.map((stem) => (
            <line
              key={stem.key}
              x1={stem.x1}
              y1={stem.y1}
              x2={stem.x2}
              y2={stem.y2}
              className="spatial-option-stem-line spatial-option-stem-line--overview"
            />
          ))}
        </svg>
      )}

      {satelliteRenderItems.length > 0 && (
        <div className="spatial-overview-satellites pointer-events-none" data-overview-side-bubbles={localNode.id}>
          {satelliteRenderItems.map((sat, idx) => (
            <div
              key={`${sat.option.target}-${idx}`}
              className="spatial-overview-satellite"
              data-side-bubble={sat.option.target}
              data-side={sat.side}
              data-angle-deg={sat.angleDeg}
              data-ring={sat.ring}
              style={{
                left: `${sat.x}px`,
                top: `${sat.y}px`,
              }}
            >
              <span className="spatial-overview-satellite-orb">
                {sat.thumbSrc ? (
                  <img
                    src={sat.thumbSrc}
                    alt=""
                    width={84}
                    height={84}
                    loading="lazy"
                    decoding="async"
                    className="spatial-overview-satellite-img"
                  />
                ) : (
                  <ChatCircleDots size={32} weight="light" aria-hidden="true" />
                )}
              </span>
              <span className="spatial-overview-satellite-label">{sat.optTitle}</span>
            </div>
          ))}
          {overflowOptionCount > 0 && (
            <span
              className="spatial-overview-satellite-more"
              title={ui.sideBubblesCount(localNode.optionCount)}
            >
              +{overflowOptionCount}
            </span>
          )}
        </div>
      )}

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

      <BubbleShape
        shape={bubbleShape}
        overview
        className={cn(
          `spatial-overview-bubble spatial-overview-bubble--${localNode.kind}`,
          isActive && 'spatial-overview-bubble--active',
          isHighlighted && 'spatial-overview-bubble--highlighted',
          isDraftEmpty && 'spatial-overview-bubble--draft-empty',
        )}
        contentClassName="spatial-overview-bubble-inner"
        lang={lang}
      >
        <div
          className={cn(
            'flex h-full w-full flex-col items-center justify-center gap-3 text-center',
            bubbleShape ? 'px-2 py-2' : 'px-8 py-6',
          )}
        >
          {mainImageSrc && (
            <div className="spatial-overview-image-wrap">
              <img
                src={mainImageSrc}
                alt={mainImageAlt}
                width={220}
                height={132}
                loading="lazy"
                decoding="async"
                className="spatial-overview-image"
              />
            </div>
          )}

          {isTerminal && terminalLabel ? (
            <span
              className="inline-flex max-w-full shrink-0 items-center gap-2 rounded-full border border-elsa-accent/40 bg-elsa-wash px-4 py-1.5 font-elsa-body text-base font-semibold leading-none text-elsa-accent-read"
              lang={terminalLang}
            >
              <CheckCircle size={18} weight="light" aria-hidden="true" className="shrink-0" />
              <span className="truncate">{terminalLabel}</span>
            </span>
          ) : isRoot ? (
            <span
              className="inline-flex size-3 shrink-0 rounded-full bg-elsa-accent-secondary"
              aria-hidden="true"
            />
          ) : null}

          <span
            className="line-clamp-3 font-elsa-heading text-[28px] leading-[1.2] font-semibold text-elsa-text"
            lang={titleLang}
          >
            {title}
          </span>

          {localNode.optionCount > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-elsa-rule-soft bg-elsa-bezel-shell px-3 py-1 font-elsa-body text-sm text-elsa-text-muted">
              <ChatCircleDots size={16} weight="light" aria-hidden="true" />
              <span>{ui.sideBubblesCount(localNode.optionCount)}</span>
            </span>
          )}
        </div>
      </BubbleShape>

      <Handle type="source" position={Position.Bottom} className="elsa-graph-handle" isConnectable={false} />
    </div>
  )
})

const SpatialPortalNode = memo(function SpatialPortalNode({ data }: NodeProps<SpatialPortalFlowNode>) {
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
    cameraMode,
    onSelectPortal,
  } = data

  const available = status === 'available'
  const themed = available && themeColours !== undefined

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!available || !onSelectPortal || portalTarget.status !== 'available') return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelectPortal(portalTarget)
    }
  }

  return (
    <div
      style={{
        width: SPATIAL_PORTAL_WIDTH,
        minHeight: SPATIAL_PORTAL_HEIGHT,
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
      tabIndex={available && cameraMode === 'overview' ? 0 : -1}
      aria-disabled={available ? undefined : 'true'}
      aria-label={available ? relationHint : `${unavailableLabel}: ${portalTarget.ref}`}
      onKeyDown={handleKeyDown}
    >
      <Handle type="target" position={Position.Top} className="elsa-graph-handle" isConnectable={false} />
      <div
        className={cn(
          'elsa-graph-portal-bezel rounded-[26px] p-1.5 transition-[transform,box-shadow] duration-200 ease-elsa-tactile',
          available
            ? 'shadow-elsa-soft group-hover:-translate-y-1'
            : 'border border-dashed border-elsa-rule bg-elsa-bezel-shell/75 opacity-75',
          isHighlighted && 'ring-2 ring-elsa-accent-secondary',
        )}
      >
        <div
          className={cn(
            'elsa-graph-portal-card flex min-h-[180px] flex-col justify-between gap-3 rounded-[20px] border px-5 py-4',
            available
              ? 'shadow-[inset_0_1px_0_var(--bezel-highlight)]'
              : 'border-dashed border-elsa-rule bg-elsa-surface/75 text-elsa-text-muted',
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <span
              className={cn(
                'elsa-graph-portal-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-elsa-body text-xs font-semibold tracking-[0.12em] uppercase',
                !available && 'bg-elsa-bezel-shell text-elsa-text-muted',
              )}
            >
              {available ? (
                <ArrowSquareOut size={14} weight="light" aria-hidden="true" />
              ) : (
                <LinkBreak size={14} weight="light" aria-hidden="true" />
              )}
              <span>{available ? portalLabel : unavailableLabel}</span>
            </span>

            {available ? (
              <span
                aria-hidden="true"
                className="elsa-graph-portal-arrow inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-transform duration-200 ease-elsa-tactile group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              >
                <ArrowUpRight size={18} weight="light" />
              </span>
            ) : null}
          </div>

          {available ? (
            <div className="min-w-0 text-left">
              <div className="elsa-graph-portal-tree truncate font-elsa-body text-sm font-medium">
                {treeTitle}
              </div>
              <div className="elsa-graph-portal-node mt-1 line-clamp-2 font-elsa-heading text-xl leading-snug font-semibold">
                {nodeTitle}
              </div>
            </div>
          ) : (
            <div className="min-w-0 text-left">
              <div className="truncate font-elsa-body text-base text-elsa-text-muted">
                {portalTarget.ref}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
})

const SpatialRelationEdge = memo(function SpatialRelationEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  markerEnd,
  data,
}: EdgeProps<SpatialRelationFlowEdge>) {
  const sourceInternal = useInternalNode(source)
  const targetInternal = useInternalNode(target)

  const label = data?.label ?? ''
  const labelLang = data?.labelLang
  const isExternal = data?.isExternal ?? false
  const externalTarget = data?.externalTarget
  const targetNodeId = data?.targetNodeId
  const targetTreeTitle = data?.targetTreeTitle
  const targetThemeColours = data?.targetThemeColours
  const unavailableLabel = data?.unavailableLabel ?? ''
  const isActiveSource = data?.isActiveSource ?? false
  const cameraMode = data?.cameraMode ?? 'focused'
  const isSelfLoop = data?.isSelfLoop ?? false
  const parallelIndex = data?.parallelIndex ?? 0
  const parallelCount = data?.parallelCount ?? 1
  const sourceIsPortal = data?.sourceIsPortal ?? false
  const targetIsPortal = data?.targetIsPortal ?? false

  const sourceW = sourceInternal?.measured.width ?? (sourceIsPortal ? SPATIAL_PORTAL_WIDTH : SPATIAL_NODE_WIDTH)
  const sourceH = sourceInternal?.measured.height ?? (sourceIsPortal ? SPATIAL_PORTAL_HEIGHT : SPATIAL_NODE_HEIGHT)
  const targetW = targetInternal?.measured.width ?? (targetIsPortal ? SPATIAL_PORTAL_WIDTH : SPATIAL_NODE_WIDTH)
  const targetH = targetInternal?.measured.height ?? (targetIsPortal ? SPATIAL_PORTAL_HEIGHT : SPATIAL_NODE_HEIGHT)

  const sourceCenter: Point2D = sourceInternal
    ? {
        x: sourceInternal.internals.positionAbsolute.x + sourceW / 2,
        y: sourceInternal.internals.positionAbsolute.y + sourceH / 2,
      }
    : { x: sourceX, y: sourceY }

  const targetCenter: Point2D = targetInternal
    ? {
        x: targetInternal.internals.positionAbsolute.x + targetW / 2,
        y: targetInternal.internals.positionAbsolute.y + targetH / 2,
      }
    : { x: targetX, y: targetY }

  const dx = targetCenter.x - sourceCenter.x
  const dy = targetCenter.y - sourceCenter.y
  const angle = Math.atan2(dy, dx)
  const angleDeg = Math.round((((angle * 180) / Math.PI) + 360) % 360)

  let edgePath: string
  let labelX: number
  let labelY: number

  if (isSelfLoop) {
    const start = perimeterPoint(sourceCenter, sourceW, sourceH, -0.35, sourceIsPortal)
    const end = perimeterPoint(sourceCenter, sourceW, sourceH, 0.35, sourceIsPortal)
    const spread = 140 + parallelIndex * 54
    const loopY = 120 + parallelIndex * 32
    edgePath = `M ${start.x} ${start.y} C ${start.x + spread} ${start.y - loopY}, ${end.x + spread} ${end.y + loopY}, ${end.x} ${end.y}`
    labelX = Math.max(start.x, end.x) + spread * 0.78
    labelY = (start.y + end.y) / 2
  } else {
    const p1 = perimeterPoint(sourceCenter, sourceW, sourceH, angle, sourceIsPortal)
    const p2 = perimeterPoint(targetCenter, targetW, targetH, angle + Math.PI, targetIsPortal)
    const segDx = p2.x - p1.x
    const segDy = p2.y - p1.y
    const segDist = Math.hypot(segDx, segDy) || 1

    const forwardCanonical = source < target
    const nx = (forwardCanonical ? -segDy : segDy) / segDist
    const ny = (forwardCanonical ? segDx : -segDx) / segDist
    const curveOffset = parallelCount > 1 ? (parallelIndex - (parallelCount - 1) / 2) * 180 : 0

    const midX = (p1.x + p2.x) / 2 + nx * curveOffset
    const midY = (p1.y + p2.y) / 2 + ny * curveOffset
    edgePath = `M ${p1.x} ${p1.y} Q ${midX} ${midY} ${p2.x} ${p2.y}`

    let t = 0.5
    if (parallelCount > 1) {
      t = Math.max(0.28, Math.min(0.72, 0.5 + (parallelIndex - (parallelCount - 1) / 2) * 0.16))
    } else if (isActiveSource && cameraMode === 'focused') {
      const downward = Math.sin(angle) > 0.3
      if (downward) {
        const minClearY = sourceCenter.y + sourceH / 2 + 158
        const neededDy = Math.max(0, minClearY - p1.y)
        const minTForTray = segDy > 1 ? neededDy / segDy : 0.42
        t = Math.max(0.22, Math.min(0.55, Math.max(240 / segDist, minTForTray)))
      } else {
        t = Math.max(0.18, Math.min(0.5, 136 / segDist))
      }
    }
    const inv = 1 - t
    labelX = inv * inv * p1.x + 2 * inv * t * midX + t * t * p2.x
    labelY = inv * inv * p1.y + 2 * inv * t * midY + t * t * p2.y
  }

  const externalAvailable = isExternal && externalTarget?.status === 'available'
  const externalUnavailable = isExternal && externalTarget?.status === 'unavailable'

  const handleLabelClick = (event: ReactMouseEvent<HTMLElement>) => {
    event.stopPropagation()
    if (!isExternal && targetNodeId && data?.onSelectLocal) {
      data.onSelectLocal(targetNodeId)
    } else if (externalAvailable && externalTarget && data?.onSelectExternal) {
      data.onSelectExternal(externalTarget)
    }
  }

  const pillClassName = cn(
    'spatial-edge-pill inline-flex max-w-[240px] items-center gap-1.5 overflow-hidden rounded-full border px-3.5 py-1.5 font-elsa-body text-sm leading-tight font-medium shadow-elsa-soft transition-[border-color,box-shadow,background-color] duration-150 ease-elsa-tactile',
    externalUnavailable
      ? 'cursor-not-allowed border-dashed border-elsa-rule bg-elsa-surface/80 text-elsa-text-muted opacity-80'
      : 'cursor-pointer hover:border-elsa-accent-secondary hover:shadow-elsa-float',
    externalAvailable && targetThemeColours
      ? 'elsa-graph-edge-pill--themed'
      : isExternal
        ? 'border-elsa-accent-secondary/50 bg-elsa-wash-secondary text-elsa-accent-secondary-read'
        : isActiveSource
          ? 'border-elsa-accent-secondary/55 bg-elsa-surface text-elsa-text'
          : 'border-elsa-rule bg-elsa-surface text-elsa-text',
  )
  const pillStyle =
    externalAvailable && targetThemeColours ? externalThemeVars(targetThemeColours) : undefined
  const pillTitle =
    externalAvailable && targetTreeTitle
      ? `${label} — ${targetTreeTitle}`
      : externalUnavailable
        ? `${label} — ${unavailableLabel}`
        : label
  const pillContent = (
    <>
      <span className="min-w-0 truncate">{label}</span>
      {externalAvailable && (
        <ArrowSquareOut size={14} weight="light" aria-hidden="true" className="shrink-0" />
      )}
      {externalUnavailable && (
        <LinkBreak size={14} weight="light" aria-hidden="true" className="shrink-0" />
      )}
    </>
  )

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={
          externalAvailable && targetThemeColours
            ? { stroke: targetThemeColours['accent-secondary'] }
            : undefined
        }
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
            {cameraMode === 'overview' ? (
              <button
                type="button"
                disabled={externalUnavailable}
                aria-disabled={externalUnavailable ? 'true' : undefined}
                data-edge-label={id}
                data-edge-source={source}
                data-edge-target={target}
                data-edge-angle-deg={angleDeg}
                data-edge-external={isExternal ? 'true' : undefined}
                style={pillStyle}
                title={pillTitle}
                lang={labelLang}
                onClick={handleLabelClick}
                className={pillClassName}
              >
                {pillContent}
              </button>
            ) : (
              <span
                role="presentation"
                data-edge-label={id}
                data-edge-source={source}
                data-edge-target={target}
                data-edge-angle-deg={angleDeg}
                data-edge-external={isExternal ? 'true' : undefined}
                style={pillStyle}
                title={pillTitle}
                lang={labelLang}
                onClick={externalUnavailable ? undefined : handleLabelClick}
                className={pillClassName}
              >
                {pillContent}
              </span>
            )}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  )
})

const NODE_TYPES: NodeTypes = {
  spatialStep: SpatialStepNode,
  spatialPortal: SpatialPortalNode,
}

const EDGE_TYPES: EdgeTypes = {
  spatialEdge: SpatialRelationEdge,
}

function SpatialTreeCanvasInner({
  topology,
  initialNodePayload,
  lang,
  activeNodeId,
  initialCameraMode = 'focused',
  initialViewport,
  editable = false,
  deferLinkNavigation = false,
  address,
  links = PUBLIC_LINKS,
  initialOpenAside = null,
  initialOpenAsideUnbuttoned = false,
  backTarget = null,
  startAgainTarget = null,
  unavailableRefs,
  presenceByNode,
  editMode,
  onActiveNodeChange,
  onExternalTargetSelect,
  onNodePositionCommit,
  onNodeDragStart,
  onNodeDragEnd,
  onUpArrowSelect,
  onCameraModeChange,
  className,
  originOffset,
}: SpatialTreeCanvasProps & { originOffset: Point2D }) {
  const ui = chrome(lang)
  const uiLang = chromeLang(lang)
  const { fitView, setCenter, setViewport, zoomIn, zoomOut, getNode } = useReactFlow<
    SpatialFlowNode,
    SpatialRelationFlowEdge
  >()
  const panZoom = useOptionsStore((state) => state.panZoom)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const searchContainerRef = useRef<HTMLDivElement | null>(null)
  const boundaryTrackerRef = useRef(new WheelBoundaryTracker())
  const initializedRef = useRef(false)
  const prevActiveRef = useRef<NodeId>(activeNodeId)
  const draggingNodeIdRef = useRef<string | null>(null)
  const cameraModeRef = useRef<CameraMode>(initialCameraMode)
  const programmaticCameraUntilRef = useRef(0)

  const [viewportSize, setViewportSize] = useState<CanvasViewportSize>(() => {
    const initial = initialViewport ?? DEFAULT_INITIAL_VIEWPORT
    return {
      width: initial.width,
      height: initial.height,
      windowHeight: initial.windowHeight,
    }
  })
  const [cameraMode, setCameraModeState] = useState<CameraMode>(initialCameraMode)
  const [canvasReady, setCanvasReady] = useState(true)
  const [hasEnteredOverview, setHasEnteredOverview] = useState(initialCameraMode === 'overview')
  const [showMiniMap, setShowMiniMap] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchIndex, setSearchIndex] = useState(0)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [dragPositions, setDragPositions] = useState<Readonly<Record<string, Point2D>>>({})

  const setCameraMode = useCallback(
    (next: CameraMode) => {
      if (next === 'overview') setHasEnteredOverview(true)
      if (cameraModeRef.current === next) return
      cameraModeRef.current = next
      setCameraModeState(next)
      onCameraModeChange?.(next)
    },
    [onCameraModeChange],
  )

  useIsomorphicLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const readSize = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        return {
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          windowHeight: window.innerHeight || Math.round(rect.height) + 92,
        }
      }
      return null
    }
    const update = () => {
      const next = readSize()
      if (next)
        setViewportSize((prev) =>
          prev.width === next.width &&
          prev.height === next.height &&
          prev.windowHeight === next.windowHeight
            ? prev
            : next,
        )
    }
    const onWindowResize = () => {
      const next = readSize()
      if (!next) return
      flushSync(() => {
        setViewportSize((prev) =>
          prev.width === next.width &&
          prev.height === next.height &&
          prev.windowHeight === next.windowHeight
            ? prev
            : next,
        )
      })
    }
    update()
    window.addEventListener('resize', onWindowResize)
    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', onWindowResize)
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => {
      window.removeEventListener('resize', onWindowResize)
      observer.disconnect()
    }
  }, [])

  const {
    sideAdd: activeSideAdd,
    sideAddBelow: activeSideAddBelow,
    collapsedMode: activeCollapsedMode,
    focusedBox,
  } = useMemo(
    () =>
      computeActiveNodeLayout(
        viewportSize,
        topology,
        initialNodePayload,
        activeNodeId,
        lang,
        editMode,
        startAgainTarget,
      ),
    [viewportSize, topology, initialNodePayload, activeNodeId, lang, editMode, startAgainTarget],
  )

  const focusedZoom = 1

  const layoutResult = useMemo(() => layoutGraphTopology(topology), [topology])

  const worldPositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number; width: number; height: number }>()
    for (const item of layoutResult.nodes) {
      const dragOverride = dragPositions[item.id]
      const width = item.kind === 'local' ? focusedBox.width : SPATIAL_PORTAL_WIDTH
      const height = item.kind === 'local' ? focusedBox.height : SPATIAL_PORTAL_HEIGHT
      const x = dragOverride ? dragOverride.x : Math.round(item.x * SPATIAL_WORLD_SCALE) + originOffset.x
      const y = dragOverride ? dragOverride.y : Math.round(item.y * SPATIAL_WORLD_SCALE) + originOffset.y
      map.set(item.id, { x, y, width, height })
    }
    return map
  }, [layoutResult.nodes, dragPositions, focusedBox.width, focusedBox.height, originOffset.x, originOffset.y])

  const connectedCentersByNode = useMemo(() => {
    const map = new Map<string, Point2D[]>()
    for (const edge of layoutResult.edges) {
      const srcBox = worldPositions.get(edge.source)
      const tgtBox = worldPositions.get(edge.target)
      if (!srcBox || !tgtBox) continue
      const srcCenter: Point2D = { x: srcBox.x + srcBox.width / 2, y: srcBox.y + srcBox.height / 2 }
      const tgtCenter: Point2D = { x: tgtBox.x + tgtBox.width / 2, y: tgtBox.y + tgtBox.height / 2 }
      const srcList = map.get(edge.source) ?? []
      srcList.push(tgtCenter)
      map.set(edge.source, srcList)
      const tgtList = map.get(edge.target) ?? []
      tgtList.push(srcCenter)
      map.set(edge.target, tgtList)
    }
    return map
  }, [layoutResult.edges, worldPositions])

  const titleOf = useCallback(
    (id: string): string => {
      const found = topology.nodes.find((n) => n.id === id)
      if (!found) return ''
      return shown(found.title, lang, `${id}.title`, editable).value
    },
    [topology.nodes, lang, editable],
  )

  const handleFollowLocal = useCallback(
    (targetNodeId: NodeId) => {
      onActiveNodeChange(targetNodeId, true)
    },
    [onActiveNodeChange],
  )

  const handleSelectOverviewNode = useCallback(
    (targetNodeId: NodeId) => {
      setCameraMode('focused')
      onActiveNodeChange(targetNodeId, false)
    },
    [onActiveNodeChange, setCameraMode],
  )

  const handleStartAgain = useCallback(() => {
    setCameraMode('focused')
    onActiveNodeChange(topology.root, false)
  }, [onActiveNodeChange, setCameraMode, topology.root])

  const imageHrefFor = useCallback(
    (file: string) => links.image(topology.treeId, file),
    [links, topology.treeId],
  )

  const activeNodeDetail = initialNodePayload.node.id === activeNodeId ? initialNodePayload : null

  const activePlacedSideBubbles = useMemo(() => {
    const box = worldPositions.get(activeNodeId)
    if (!box || !activeNodeDetail) return [] as readonly PlacedSideBubble[]
    const draft = editMode !== undefined
    const visibleOptions = activeNodeDetail.node.options.filter((option, index) => {
      if (draft) return true
      return shown(option.title, lang, `${activeNodeId}.options[${index}].title`, false).value !== ''
    })
    const hasSideAdd = editMode?.slots.sideAdd?.(activeNodeDetail.node) != null
    const count = visibleOptions.length + (hasSideAdd ? 1 : 0)
    if (count === 0) return [] as readonly PlacedSideBubble[]
    return placeSideBubbles({
      nodeCenter: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      nodeRadius: Math.min(box.width, box.height) / 2,
      connectedCenters: connectedCentersByNode.get(activeNodeId) ?? [],
      count,
      sideBubbleRadius: FOCUSED_SIDE_RADIUS,
      edgeClearanceRad: FOCUSED_EDGE_CLEARANCE_RAD,
      blockedSectors: FOCUSED_BLOCKED_SECTORS,
    })
  }, [worldPositions, activeNodeId, activeNodeDetail, editMode, lang, connectedCentersByNode])

  const activeConnectedEdgeAngles = useMemo(() => {
    const box = worldPositions.get(activeNodeId)
    if (!box) return [] as readonly number[]
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const angles: number[] = []
    for (const point of connectedCentersByNode.get(activeNodeId) ?? []) {
      const dx = point.x - cx
      const dy = point.y - cy
      if (Math.hypot(dx, dy) > 1e-3) angles.push(Math.atan2(dy, dx))
    }
    return angles
  }, [worldPositions, activeNodeId, connectedCentersByNode])

  const focusedNodeElement = useMemo<ReactNode>(() => {
    if (!activeNodeDetail) return null
    const node = activeNodeDetail.node
    return (
      <div
        key={node.id}
        className="tree-frame spatial-focused-frame"
        style={
          canvasReady
            ? ({
                '--bubble-width': `${focusedBox.width}px`,
                '--bubble-height': `${focusedBox.height}px`,
              } as CSSProperties)
            : undefined
        }
      >
        <Bubble
          node={node}
          treeId={topology.treeId}
          lang={lang}
          ui={ui}
          uiLang={uiLang}
          up={
            <FocusedUpArrow
              address={address}
              ui={ui}
              uiLang={uiLang}
              links={links}
              titleOf={titleOf}
              backTarget={backTarget}
              onSelectLocalParent={deferLinkNavigation ? undefined : onUpArrowSelect}
            />
          }
          bubbleShape={topology.bubbleShape}
          edit={editMode}
        />
        <FocusedSideBubbles
          node={node}
          asides={activeNodeDetail.asides}
          openAside={initialOpenAside}
          openAsideUnbuttoned={initialOpenAsideUnbuttoned}
          address={address}
          links={links}
          ui={ui}
          uiLang={uiLang}
          placedOptions={activePlacedSideBubbles}
          connectedEdgeAngles={activeConnectedEdgeAngles}
          nodeWidth={focusedBox.width}
          nodeHeight={focusedBox.height}
          compactViewport={focusedBox.compact}
          collapsedMode={activeCollapsedMode}
          edit={editMode}
        />
        <div className="spatial-below-rim">
          {activeCollapsedMode === 'below' && (
            <CollapsedOptionsSheet
              node={node}
              address={address}
              links={links}
              ui={ui}
              uiLang={uiLang}
              draft={editMode !== undefined}
              visible
            />
          )}
          {activeSideAddBelow && activeSideAdd && (
            <ul className="options spatial-options-below" aria-labelledby="options-label" data-count={0}>
              <li className="options-add">{activeSideAdd}</li>
            </ul>
          )}
          <FocusedAnswers
            node={node}
            address={address}
            root={topology.root}
            ui={ui}
            uiLang={uiLang}
            links={links}
            titleOf={titleOf}
            externalTargets={activeNodeDetail.externalTargets}
            startAgainTarget={startAgainTarget}
            edit={editMode}
            deferLinkNavigation={deferLinkNavigation}
            onLocalSelect={(targetId) => handleFollowLocal(targetId)}
            onStartAgain={handleStartAgain}
          />
          <Carousel
            node={node}
            treeId={topology.treeId}
            lang={lang}
            ui={ui}
            uiLang={uiLang}
            edit={editMode}
          />
        </div>
      </div>
    )
  }, [
    activeNodeDetail,
    canvasReady,
    focusedBox.width,
    focusedBox.height,
    focusedBox.compact,
    activeCollapsedMode,
    activeSideAddBelow,
    activeSideAdd,
    topology.treeId,
    topology.bubbleShape,
    topology.root,
    lang,
    ui,
    uiLang,
    address,
    links,
    titleOf,
    backTarget,
    onUpArrowSelect,
    deferLinkNavigation,
    editMode,
    initialOpenAside,
    initialOpenAsideUnbuttoned,
    activePlacedSideBubbles,
    activeConnectedEdgeAngles,
    startAgainTarget,
    handleFollowLocal,
    handleStartAgain,
  ])

  const initialFlowNodes = useMemo<SpatialFlowNode[]>(() => {
    return layoutResult.nodes.map((item: LayoutNode) => {
      const box = worldPositions.get(item.id)!
      if (item.kind === 'local' && item.localNode) {
        const localNode = item.localNode
        const titleShown = shown(localNode.title, lang, `${localNode.id}.title`, editable)
        const title = titleShown.value || localNode.id
        const terminalShown = localNode.terminalLabel
          ? shown(localNode.terminalLabel, lang, `${localNode.id}.terminal.label`, editable)
          : null
        const isActive = localNode.id === activeNodeId
        const visibleOverviewOptions = localNode.options.slice(0, MAX_OVERVIEW_SATELLITES)
        const overflowOptionCount = Math.max(0, localNode.options.length - visibleOverviewOptions.length)
        const placedOptions =
          visibleOverviewOptions.length > 0
            ? placeSideBubbles({
                nodeCenter: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
                nodeRadius: Math.min(box.width, box.height) / 2,
                connectedCenters: connectedCentersByNode.get(item.id) ?? [],
                count: visibleOverviewOptions.length,
                sideBubbleRadius: OVERVIEW_SIDE_RADIUS,
              })
            : []

        const isFocusedActive = isActive && cameraMode === 'focused'
        return {
          id: item.id,
          type: 'spatialStep',
          position: { x: box.x, y: box.y },
          initialWidth: box.width,
          initialHeight: box.height,
          draggable: editable && !isFocusedActive,
          selectable: cameraMode === 'overview',
          focusable: cameraMode === 'overview',
          zIndex: isActive ? 20 : 1,
          data: {
            localNode,
            treeId: topology.treeId,
            lang,
            ui,
            uiLang,
            title,
            titleLang: titleShown.lang,
            terminalLabel: terminalShown?.value || undefined,
            terminalLang: terminalShown?.lang,
            isRoot: localNode.id === topology.root,
            isActive,
            isHighlighted: highlightedId === item.id,
            cameraMode,
            nodeWidth: box.width,
            nodeHeight: box.height,
            compactViewport: focusedBox.compact,
            bubbleShape: topology.bubbleShape,
            placedOptions,
            overviewOptions: visibleOverviewOptions,
            overflowOptionCount,
            renderOverviewImages: hasEnteredOverview,
            canvasReady,
            imageHref: imageHrefFor,
            peers: presenceByNode?.[localNode.id],
            editable,
            focusedContent: isActive ? focusedNodeElement : null,
            onSelect: handleSelectOverviewNode,
            boundaryTracker: boundaryTrackerRef.current,
          },
        } satisfies SpatialStepFlowNode
      }

      const portalTarget = item.portalTarget!
      const isLive = portalTarget.status === 'available' && !unavailableRefs?.has(portalTarget.ref)
      const status = isLive ? 'available' : 'unavailable'
      const treeTitle =
        portalTarget.status === 'available'
          ? shown(portalTarget.treeTitle, lang, `${portalTarget.ref}.treeTitle`).value ||
            portalTarget.treeId
          : portalTarget.treeId
      const nodeTitle =
        portalTarget.status === 'available'
          ? shown(portalTarget.nodeTitle, lang, `${portalTarget.ref}.nodeTitle`).value ||
            portalTarget.nodeId
          : portalTarget.nodeId
      const themeColours = isLive ? portalTarget.themeColours : undefined

      return {
        id: item.id,
        type: 'spatialPortal',
        position: { x: box.x, y: box.y },
        initialWidth: SPATIAL_PORTAL_WIDTH,
        initialHeight: SPATIAL_PORTAL_HEIGHT,
        draggable: false,
        selectable: cameraMode === 'overview',
        focusable: cameraMode === 'overview',
        zIndex: 5,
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
          cameraMode,
          onSelectPortal: (target) => void onExternalTargetSelect(target),
        },
      } satisfies SpatialPortalFlowNode
    })
  }, [
    layoutResult.nodes,
    worldPositions,
    connectedCentersByNode,
    lang,
    editable,
    activeNodeId,
    cameraMode,
    topology.treeId,
    topology.root,
    topology.bubbleShape,
    ui,
    uiLang,
    highlightedId,
    focusedBox.compact,
    hasEnteredOverview,
    canvasReady,
    imageHrefFor,
    presenceByNode,
    focusedNodeElement,
    handleSelectOverviewNode,
    unavailableRefs,
    onExternalTargetSelect,
  ])

  const initialFlowEdges = useMemo<SpatialRelationFlowEdge[]>(() => {
    return layoutResult.edges.map((entry) => {
      const labelShown = shown(
        entry.edge.label,
        lang,
        `${entry.edge.source}.relations[${entry.edge.index}].label`,
        editable,
      )
      const isActiveSource = entry.source === activeNodeId
      const extTarget = entry.edge.target.kind === 'external' ? entry.edge.target : undefined
      const isLiveExt =
        extTarget?.status === 'available' && !unavailableRefs?.has(extTarget.ref)
      const targetThemeColours = isLiveExt ? extTarget.themeColours : undefined
      const targetTreeTitle =
        extTarget?.status === 'available'
          ? shown(extTarget.treeTitle, lang, `${extTarget.ref}.treeTitle`).value || extTarget.treeId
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
        type: 'spatialEdge',
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 20,
          height: 20,
          color: markerColor,
        },
        data: {
          label: labelShown.value,
          labelLang: labelShown.lang,
          isExternal: entry.isExternal,
          externalTarget: extTarget
            ? isLiveExt
              ? extTarget
              : {
                  kind: 'external',
                  treeId: extTarget.treeId,
                  nodeId: extTarget.nodeId,
                  ref: extTarget.ref,
                  status: 'unavailable',
                }
            : undefined,
          targetNodeId: entry.edge.target.kind === 'local' ? entry.edge.target.nodeId : undefined,
          targetTreeTitle,
          targetThemeColours,
          unavailableLabel: ui.crossTreeUnavailable,
          isActiveSource,
          cameraMode,
          isSelfLoop: entry.isSelfLoop,
          parallelIndex: entry.parallelIndex,
          parallelCount: entry.parallelCount,
          sourceIsPortal: isPortalNodeId(entry.source),
          targetIsPortal: isPortalNodeId(entry.target),
          editable,
          onSelectLocal: (nodeId) => handleFollowLocal(nodeId),
          onSelectExternal: (target) => void onExternalTargetSelect(target),
        },
      } satisfies SpatialRelationFlowEdge
    })
  }, [
    layoutResult.edges,
    lang,
    editable,
    activeNodeId,
    unavailableRefs,
    ui.crossTreeUnavailable,
    cameraMode,
    handleFollowLocal,
    onExternalTargetSelect,
  ])

  const [nodes, setNodes, onNodesChange] = useNodesState<SpatialFlowNode>(initialFlowNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<SpatialRelationFlowEdge>(initialFlowEdges)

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

  const focusNodeCamera = useCallback(
    (targetId: string, animated: boolean): boolean => {
      if (!panZoom) return false
      const liveNode = getNode(targetId)
      const fallback = worldPositions.get(targetId)
      const pos = liveNode?.position ?? (fallback ? { x: fallback.x, y: fallback.y } : null)
      if (!pos) return false
      const width = fallback?.width ?? focusedBox.width
      const duration = animated && !prefersReducedMotion() ? CAMERA_ANIM_MS : 0
      const wasFocused = cameraModeRef.current === 'focused'
      programmaticCameraUntilRef.current = performance.now() + duration + 120
      setCameraMode('focused')
      const x = Math.round(viewportSize.width / 2 - (pos.x + width / 2) * focusedZoom)
      const y = Math.round(focusedBox.topBand - pos.y * focusedZoom)
      void setViewport(
        { x, y, zoom: focusedZoom },
        wasFocused ? { duration, interpolate: 'linear' } : { duration },
      )
      return true
    },
    [panZoom, getNode, worldPositions, focusedBox.width, focusedBox.topBand, viewportSize.width, focusedZoom, setViewport, setCameraMode],
  )

  const fitOverviewCamera = useCallback(
    (animated: boolean) => {
      const duration = animated && !prefersReducedMotion() ? CAMERA_ANIM_MS : 0
      programmaticCameraUntilRef.current = performance.now() + duration + 120
      setHasEnteredOverview(true)
      setCameraMode('overview')
      void fitView({ padding: 0.14, maxZoom: 0.58, minZoom: 0.08, duration })
    },
    [fitView, setCameraMode],
  )

  const activeNodeIdRef = useRef(activeNodeId)
  activeNodeIdRef.current = activeNodeId
  const focusNodeCameraRef = useRef(focusNodeCamera)
  focusNodeCameraRef.current = focusNodeCamera
  const fitOverviewCameraRef = useRef(fitOverviewCamera)
  fitOverviewCameraRef.current = fitOverviewCamera

  const lastSyncedViewportRef = useRef<CanvasViewportSize | null>(null)

  useIsomorphicLayoutEffect(() => {
    if (!panZoom) return
    if (!initializedRef.current) {
      initializedRef.current = true
      lastSyncedViewportRef.current = {
        width: viewportSize.width,
        height: viewportSize.height,
        windowHeight: viewportSize.windowHeight,
      }
      setCanvasReady(true)
      if (initialCameraMode === 'overview') {
        fitOverviewCameraRef.current(false)
      } else {
        focusNodeCameraRef.current(activeNodeIdRef.current, false)
      }
      return
    }
    const prev = lastSyncedViewportRef.current
    if (
      prev &&
      prev.width === viewportSize.width &&
      prev.height === viewportSize.height &&
      prev.windowHeight === viewportSize.windowHeight
    ) {
      return
    }
    lastSyncedViewportRef.current = {
      width: viewportSize.width,
      height: viewportSize.height,
      windowHeight: viewportSize.windowHeight,
    }
    if (cameraModeRef.current === 'focused') {
      focusNodeCameraRef.current(activeNodeIdRef.current, false)
    }
  }, [panZoom, initialCameraMode, viewportSize.width, viewportSize.height, viewportSize.windowHeight])

  const handleInit = useCallback(() => {
    if (!initializedRef.current) {
      initializedRef.current = true
      lastSyncedViewportRef.current = {
        width: viewportSize.width,
        height: viewportSize.height,
        windowHeight: viewportSize.windowHeight,
      }
      setCanvasReady(true)
      if (initialCameraMode === 'overview') {
        fitOverviewCameraRef.current(false)
      } else {
        focusNodeCameraRef.current(activeNodeIdRef.current, false)
      }
      return
    }
    if (initialCameraMode === 'overview' && cameraModeRef.current === 'overview') {
      fitOverviewCameraRef.current(false)
    }
  }, [initialCameraMode, viewportSize.width, viewportSize.height, viewportSize.windowHeight])

  useEffect(() => {
    if (!initializedRef.current) return
    if (prevActiveRef.current === activeNodeId) return
    if (focusNodeCamera(activeNodeId, true)) {
      prevActiveRef.current = activeNodeId
    }
  }, [activeNodeId, focusNodeCamera])

  const handleMove: OnMove = useCallback(
    (_event, viewport) => {
      if (performance.now() < programmaticCameraUntilRef.current) return
      if (viewport.zoom < focusedZoom * 0.9) {
        setHasEnteredOverview(true)
      }
      const next = nextCameraMode(cameraModeRef.current, viewport.zoom, focusedZoom)
      if (next !== cameraModeRef.current) {
        setCameraMode(next)
      }
    },
    [focusedZoom, setCameraMode],
  )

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
      if (node.type === 'spatialStep') {
        items.push({
          id: node.id,
          kind: 'local',
          title: node.data.title,
          subtitle: node.data.terminalLabel ?? node.id,
          nodeId: node.data.localNode.id,
        })
      } else if (node.type === 'spatialPortal' && node.data.status === 'available') {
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
      setSearchOpen(false)
      setSearchQuery(item.title)
      if (item.kind === 'local' && item.nodeId) {
        handleSelectOverviewNode(item.nodeId)
        if (item.nodeId === activeNodeId) focusNodeCamera(item.nodeId, true)
      } else {
        const box = worldPositions.get(item.id)
        if (box) {
          const duration = prefersReducedMotion() ? 0 : CAMERA_ANIM_MS
          programmaticCameraUntilRef.current = performance.now() + duration + 120
          void setCenter(box.x + box.width / 2, box.y + box.height / 2, { zoom: 0.75, duration })
        }
      }
    },
    [handleSelectOverviewNode, activeNodeId, focusNodeCamera, worldPositions, setCenter],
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
    (_event: ReactMouseEvent, node: SpatialFlowNode) => {
      if (node.type === 'spatialStep') {
        if (node.data.isActive && cameraModeRef.current === 'focused') return
        if (node.data.localNode.id === activeNodeId) {
          focusNodeCamera(activeNodeId, true)
        } else {
          handleSelectOverviewNode(node.data.localNode.id)
        }
      } else if (
        node.type === 'spatialPortal' &&
        node.data.status === 'available' &&
        node.data.portalTarget.status === 'available'
      ) {
        void onExternalTargetSelect(node.data.portalTarget)
      }
    },
    [activeNodeId, focusNodeCamera, handleSelectOverviewNode, onExternalTargetSelect],
  )

  const handleNodeDragStart: OnNodeDrag<SpatialFlowNode> = useCallback(
    (_event, node) => {
      if (!editable || isPortalNodeId(node.id)) return
      draggingNodeIdRef.current = node.id
      onNodeDragStart?.(node.id as NodeId)
    },
    [editable, onNodeDragStart],
  )

  const handleNodeDrag: OnNodeDrag<SpatialFlowNode> = useCallback(
    (_event, node) => {
      if (!editable || isPortalNodeId(node.id)) return
      setDragPositions((prev) => ({
        ...prev,
        [node.id]: { x: node.position.x, y: node.position.y },
      }))
    },
    [editable],
  )

  const handleNodeDragStop: OnNodeDrag<SpatialFlowNode> = useCallback(
    (_event, node) => {
      draggingNodeIdRef.current = null
      setDragPositions((prev) => {
        if (!(node.id in prev)) return prev
        const { [node.id]: _dropped, ...rest } = prev
        return rest
      })
      onNodeDragEnd?.()
      if (!editable || !onNodePositionCommit || isPortalNodeId(node.id)) return
      onNodePositionCommit(node.id as NodeId, {
        x: roundCoord((node.position.x - originOffset.x) / SPATIAL_WORLD_SCALE),
        y: roundCoord((node.position.y - originOffset.y) / SPATIAL_WORLD_SCALE),
      })
    },
    [editable, onNodeDragEnd, onNodePositionCommit, originOffset.x, originOffset.y],
  )

  const focusedContextValue = useMemo<FocusedCanvasContextValue>(
    () => ({
      activeNodeId,
      cameraMode,
      focusedContent: focusedNodeElement,
      focusedWidth: focusedBox.width,
      focusedHeight: focusedBox.height,
    }),
    [activeNodeId, cameraMode, focusedNodeElement, focusedBox.width, focusedBox.height],
  )

  const initialViewportRef = useRef<{ x: number; y: number; zoom: number } | null>(null)
  if (initialViewportRef.current === null) {
    const initialBox = worldPositions.get(activeNodeId)
    initialViewportRef.current =
      initialCameraMode === 'overview' || !initialBox
        ? { x: 0, y: 0, zoom: initialCameraMode === 'overview' ? 0.45 : focusedZoom }
        : {
            x: Math.round(viewportSize.width / 2 - (initialBox.x + initialBox.width / 2) * focusedZoom),
            y: Math.round(focusedBox.topBand - initialBox.y * focusedZoom),
            zoom: focusedZoom,
          }
  }

  return (
    <FocusedCanvasContext.Provider value={focusedContextValue}>
    <div
      ref={containerRef}
      className={cn('elsa-graph-canvas spatial-canvas relative h-full w-full overflow-hidden', className)}
      data-spatial-canvas=""
      data-graph-canvas=""
      data-canvas-ready={canvasReady ? 'true' : 'false'}
      data-camera-mode={cameraMode}
      data-tree-id={topology.treeId}
      data-active-node={activeNodeId}
    >
      <ReactFlow<SpatialFlowNode, SpatialRelationFlowEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        defaultViewport={initialViewportRef.current}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        onNodeDragStart={handleNodeDragStart}
        onNodeDrag={handleNodeDrag}
        onNodeDragStop={handleNodeDragStop}
        onMove={handleMove}
        onInit={handleInit}
        nodesDraggable={editable}
        nodesConnectable={false}
        elementsSelectable={cameraMode === 'overview'}
        nodesFocusable={cameraMode === 'overview'}
        edgesFocusable={cameraMode === 'overview'}
        panActivationKeyCode={cameraMode === 'overview' ? 'Space' : null}
        noWheelClassName="spatial-hard-nowheel"
        minZoom={0.08}
        maxZoom={1.6}
        fitViewOptions={{ padding: 0.14, maxZoom: 0.58 }}
        panOnDrag
        zoomOnPinch
        zoomOnScroll
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{ type: 'spatialEdge' }}
      >
        <Background variant={BackgroundVariant.Dots} gap={28} size={1.25} className="elsa-graph-bg" />
        {showMiniMap ? (
          <MiniMap<SpatialFlowNode>
            pannable
            zoomable
            className="elsa-graph-minimap"
            nodeColor={(node) => {
              if (node.type === 'spatialPortal') {
                return node.data.themeColours?.['accent-secondary'] ?? 'var(--elsa-accent-secondary)'
              }
              if (node.id === activeNodeId) return 'var(--elsa-accent-secondary)'
              return 'var(--elsa-accent)'
            }}
            maskColor="var(--graph-minimap-mask)"
          />
        ) : null}
      </ReactFlow>

      {cameraMode === 'overview' && (
        <div
          ref={searchContainerRef}
          className="pointer-events-auto absolute top-3 left-3 z-30 w-[min(18rem,calc(100vw-24px))]"
          data-graph-search=""
          data-editor-ui={editable ? '' : undefined}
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
      )}

      <div
        className={cn(
          'spatial-hud pointer-events-auto absolute left-3 z-30',
          cameraMode === 'focused' &&
            viewportSize.width >= 792 &&
            viewportSize.width < 1560 &&
            viewportSize.height - (focusedBox.topBand + focusedBox.height + (focusedBox.shortWindow ? 78 : 111)) < 48
            ? 'bottom-[70px]'
            : cameraMode === 'focused' && viewportSize.width < 792
              ? 'bottom-2'
              : 'bottom-3',
        )}
        data-graph-controls=""
        data-editor-ui={editable ? '' : undefined}
        lang={uiLang}
      >
        <div className="rounded-full bg-elsa-bezel-shell/92 p-1 shadow-elsa-float ring-1 ring-elsa-bezel-ring backdrop-blur-md">
          <div className="flex items-center gap-0.5 rounded-full border border-elsa-rule-soft bg-elsa-surface p-0.5 shadow-[inset_0_1px_0_var(--bezel-highlight)]">
            <HudIconButton
              label={ui.zoomIn}
              control="zoom-in"
              compact={cameraMode === 'focused' && viewportSize.width < 1560}
              onClick={() => void zoomIn({ duration: prefersReducedMotion() ? 0 : 220 })}
            >
              <Plus size={15} weight="light" aria-hidden="true" />
            </HudIconButton>
            <HudIconButton
              label={ui.zoomOut}
              control="zoom-out"
              compact={cameraMode === 'focused' && viewportSize.width < 1560}
              onClick={() => void zoomOut({ duration: prefersReducedMotion() ? 0 : 220 })}
            >
              <Minus size={15} weight="light" aria-hidden="true" />
            </HudIconButton>
            <span className="mx-0.5 h-4 w-px bg-elsa-rule-soft" aria-hidden="true" />
            <HudIconButton
              label={ui.fitGraph}
              control="fit-view"
              pressed={cameraMode === 'overview'}
              compact={cameraMode === 'focused' && viewportSize.width < 1560}
              onClick={() => fitOverviewCamera(true)}
            >
              <CornersOut size={15} weight="light" aria-hidden="true" />
            </HudIconButton>
            <HudIconButton
              label={ui.centerCurrentNode}
              control="center-active"
              pressed={cameraMode === 'focused'}
              compact={cameraMode === 'focused' && viewportSize.width < 1560}
              onClick={() => {
                setHighlightedId(null)
                focusNodeCamera(activeNodeId, true)
              }}
            >
              <Crosshair size={15} weight="light" aria-hidden="true" />
            </HudIconButton>
            <span className="mx-0.5 h-4 w-px bg-elsa-rule-soft" aria-hidden="true" />
            <HudIconButton
              label={ui.toggleMinimap}
              control="toggle-minimap"
              pressed={showMiniMap}
              compact={cameraMode === 'focused' && viewportSize.width < 1560}
              onClick={() => setShowMiniMap((prev) => !prev)}
            >
              <MapTrifold size={15} weight="light" aria-hidden="true" />
            </HudIconButton>
          </div>
        </div>
      </div>
    </div>
    </FocusedCanvasContext.Provider>
  )
}

function HudIconButton({
  label,
  control,
  pressed,
  compact = false,
  onClick,
  children,
}: {
  label: string
  control: string
  pressed?: boolean
  compact?: boolean
  onClick: () => void
  children: ReactNode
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
        'elsa-motion inline-flex cursor-pointer items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-elsa-tactile active:scale-95',
        compact ? 'size-7' : 'size-8',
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

export function SpatialTreeCanvas(props: SpatialTreeCanvasProps) {
  const initialViewport = props.initialViewport ?? DEFAULT_INITIAL_VIEWPORT
  const { seedNodes, originOffset } = useMemo<{
    seedNodes: SpatialFlowNode[]
    originOffset: Point2D
  }>(() => {
    if (props.initialCameraMode === 'overview') {
      return { seedNodes: [], originOffset: { x: 0, y: 0 } }
    }
    const layout = layoutGraphTopology(props.topology)
    const activeItem = layout.nodes.find(
      (item) => item.kind === 'local' && item.localNode?.id === props.activeNodeId,
    )
    if (!activeItem?.localNode) {
      return { seedNodes: [], originOffset: { x: 0, y: 0 } }
    }
    const localNode = activeItem.localNode
    const ui = chrome(props.lang)
    const uiLang = chromeLang(props.lang)
    const titleShown = shown(localNode.title, props.lang, `${localNode.id}.title`, Boolean(props.editable))
    const { focusedBox: box } = computeActiveNodeLayout(
      initialViewport,
      props.topology,
      props.initialNodePayload,
      props.activeNodeId,
      props.lang,
      props.editMode,
      props.startAgainTarget,
    )
    const rawX = Math.round(activeItem.x * SPATIAL_WORLD_SCALE)
    const rawY = Math.round(activeItem.y * SPATIAL_WORLD_SCALE)
    const offset: Point2D = {
      x: Math.round(initialViewport.width / 2 - (rawX + box.width / 2)),
      y: Math.round(box.topBand - rawY),
    }
    return {
      originOffset: offset,
      seedNodes: [
        {
          id: localNode.id,
          type: 'spatialStep',
          position: {
            x: rawX + offset.x,
            y: rawY + offset.y,
          },
          initialWidth: box.width,
          initialHeight: box.height,
          draggable: false,
          selectable: false,
          focusable: false,
          zIndex: 20,
          data: {
            localNode,
            treeId: props.topology.treeId,
            lang: props.lang,
            ui,
            uiLang,
            title: titleShown.value || localNode.id,
            titleLang: titleShown.lang,
            isRoot: localNode.id === props.topology.root,
            isActive: true,
            isHighlighted: false,
            cameraMode: 'focused',
            nodeWidth: box.width,
            nodeHeight: box.height,
            compactViewport: box.compact,
            bubbleShape: props.topology.bubbleShape,
            placedOptions: [],
            overviewOptions: [],
            overflowOptionCount: 0,
            renderOverviewImages: false,
            canvasReady: true,
            imageHref: (file) => (props.links ?? PUBLIC_LINKS).image(props.topology.treeId, file),
            editable: Boolean(props.editable),
            focusedContent: null,
            onSelect: () => {},
            boundaryTracker: new WheelBoundaryTracker(),
          },
        } satisfies SpatialStepFlowNode,
      ],
    }
  }, [
    props.initialCameraMode,
    props.topology,
    props.initialNodePayload,
    props.activeNodeId,
    props.lang,
    props.editable,
    props.editMode,
    props.startAgainTarget,
    props.links,
    initialViewport,
  ])

  const stableOriginOffsetRef = useRef<Point2D>(originOffset)

  return (
    <ReactFlowProvider
      initialNodes={seedNodes}
      initialWidth={initialViewport.width}
      initialHeight={initialViewport.height}
    >
      <SpatialTreeCanvasInner {...props} originOffset={stableOriginOffsetRef.current} />
    </ReactFlowProvider>
  )
}

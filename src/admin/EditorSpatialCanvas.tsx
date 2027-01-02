'use client'

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { verifyExternalTarget } from '../components/cross-tree.ts'
import { MinimumSizeNotice } from '../components/minimum-size.tsx'
import {
  captureHydrationFocus,
  measureSpatialStageViewport,
  restoreHydrationFocus,
  SpatialNavigationProvider,
  useSpatialNavigation,
  type CanvasViewportSize,
  type HydrationFocusTarget,
} from '../components/SpatialContext.tsx'
import {
  SpatialTreeCanvas,
  type CanvasNodePeer,
} from '../components/SpatialTreeCanvas.tsx'
import type { CameraMode } from '../components/spatial-wheel.ts'
import { useEditor } from '../editor/Editor.tsx'
import { editorLinks, previewLinks } from '../editor/links.ts'
import { MANIFEST_PRESENCE_NODE_ID } from '../editor/realtime-client.ts'
import type { LocalNodeSummary } from '../editor/RelationChooserSheet.tsx'
import { graphCalls } from '../editor/writes.ts'
import type {
  CanvasPosition,
  DraftNode,
  ExplanationNode,
  GraphTopology,
  GraphTopologyExternalTarget,
  NodeDetailPayload,
  NodeId,
} from '../tree/types.ts'
import { followAddress, type PageAddress } from '../url.ts'
import { editMode } from './slots.tsx'

export function EditorSpatialProvider({
  initialAddress,
  initialCameraMode = 'focused',
  children,
}: {
  initialAddress: PageAddress
  initialCameraMode?: CameraMode
  children: ReactNode
}) {
  return (
    <SpatialNavigationProvider
      initialAddress={initialAddress}
      initialCameraMode={initialCameraMode}
    >
      {children}
    </SpatialNavigationProvider>
  )
}

export interface EditorSpatialStageProps {
  initialTopology: GraphTopology
  initialNodePayload: NodeDetailPayload
  initialAddress: PageAddress
  initialCameraMode: CameraMode
  initialOpenAside?: ExplanationNode | null
  initialOpenAsideUnbuttoned?: boolean
  initialSharedTargets: readonly string[]
  children: ReactNode
}

function parseEditorLocation(
  pathname: string,
  fallback: PageAddress,
  validNodeIds: ReadonlySet<string>,
): PageAddress | null {
  const prefix = `/admin/trees/${fallback.treeId}`
  if (!pathname.startsWith(`${prefix}/`)) return null
  const tail = pathname.slice(prefix.length + 1)
  const segments = tail.split('/').filter(Boolean)
  if (segments.length === 0) return null
  const targetId = segments[segments.length - 1]!
  if (!validNodeIds.has(targetId)) return null
  return {
    treeId: fallback.treeId,
    trail: segments.slice(0, -1),
    nodeId: targetId,
    lang: fallback.lang,
    defaultLang: fallback.defaultLang,
  }
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export function EditorSpatialStage({
  initialTopology,
  initialNodePayload,
  initialAddress,
  initialCameraMode,
  initialOpenAside = null,
  initialOpenAsideUnbuttoned = false,
  initialSharedTargets,
  children,
}: EditorSpatialStageProps) {
  const api = useEditor()
  const nav = useSpatialNavigation()
  const [hydrated, setHydrated] = useState(false)
  const [initialViewport, setInitialViewport] = useState<CanvasViewportSize | undefined>(undefined)
  const [topology, setTopology] = useState<GraphTopology>(initialTopology)
  const [address, setAddressState] = useState<PageAddress>(initialAddress)
  const [activePayload, setActivePayload] = useState<NodeDetailPayload>(initialNodePayload)
  const [openAside, setOpenAside] = useState<ExplanationNode | null>(initialOpenAside)
  const [openAsideUnbuttoned, setOpenAsideUnbuttoned] = useState<boolean>(initialOpenAsideUnbuttoned)
  const [unavailableRefs, setUnavailableRefs] = useState<Set<string>>(() => new Set())
  const hydrationFocusRef = useRef<HydrationFocusTarget | null>(null)

  useIsomorphicLayoutEffect(() => {
    hydrationFocusRef.current = captureHydrationFocus()
    setInitialViewport(measureSpatialStageViewport())
    setHydrated(true)
  }, [])

  useIsomorphicLayoutEffect(() => {
    if (!hydrated || hydrationFocusRef.current === null) return
    if (restoreHydrationFocus(hydrationFocusRef.current)) {
      hydrationFocusRef.current = null
    }
  }, [hydrated])

  useEffect(() => {
    if (!hydrated || hydrationFocusRef.current === null) return
    const target = hydrationFocusRef.current
    hydrationFocusRef.current = null
    restoreHydrationFocus(target)
  }, [hydrated])

  const switchingRef = useRef(false)
  const verifyingRef = useRef(false)
  const lastStructuralRef = useRef(api.structuralVersion)
  const lastVersionRef = useRef(api.version)
  const links = useMemo(() => editorLinks(), [])

  const validNodeIds = useMemo(
    () => new Set<string>(topology.nodes.map((node) => node.id)),
    [topology.nodes],
  )
  const nodeInTopology = validNodeIds.has(initialAddress.nodeId)

  const ssrKey = `${initialAddress.treeId}:${initialAddress.lang}:${initialAddress.trail.join('/')}:${initialAddress.nodeId}:${initialOpenAside?.id ?? ''}`
  const prevSsrKeyRef = useRef(ssrKey)
  const navRef = useRef(nav)
  navRef.current = nav
  const apiRef = useRef(api)
  apiRef.current = api

  useEffect(() => {
    setTopology(initialTopology)
  }, [initialTopology])

  useEffect(() => {
    if (prevSsrKeyRef.current === ssrKey) return
    prevSsrKeyRef.current = ssrKey
    setAddressState(initialAddress)
    setActivePayload(initialNodePayload)
    setOpenAside(initialOpenAside)
    setOpenAsideUnbuttoned(initialOpenAsideUnbuttoned)
    navRef.current?.setAddress(initialAddress)
    apiRef.current.setActivePreviewHref(previewLinks().node(initialAddress))
  }, [ssrKey, initialAddress, initialNodePayload, initialOpenAside, initialOpenAsideUnbuttoned])

  const refreshDraftTopology = useCallback(async () => {
    const answer = await graphCalls.draftTopology(topology.treeId)
    if (answer.status === 200 && answer.body && 'nodes' in answer.body) {
      setTopology(answer.body)
    }
  }, [topology.treeId])

  useEffect(() => {
    if (api.structuralVersion === lastStructuralRef.current) return
    lastStructuralRef.current = api.structuralVersion
    void refreshDraftTopology()
  }, [api.structuralVersion, refreshDraftTopology])

  useEffect(() => {
    if (api.version === lastVersionRef.current) return
    lastVersionRef.current = api.version
    const liveActive = api.nodes[address.nodeId]
    if (!liveActive) return
    const currentTopo = topology.nodes.find((n) => n.id === address.nodeId)
    const optionCountChanged = currentTopo && currentTopo.optionCount !== liveActive.options.length
    const relationCount = liveActive.kind === 'step' ? liveActive.relations.length : 0
    const topoEdgeCount = topology.edges.filter((e) => e.source === address.nodeId).length
    if (optionCountChanged || relationCount !== topoEdgeCount) {
      void refreshDraftTopology()
    }
  }, [api.version, api.nodes, address.nodeId, topology.nodes, topology.edges, refreshDraftTopology])

  const liveTopology = useMemo<GraphTopology>(() => {
    let nodesChanged = false
    const nextNodes = topology.nodes.map((topoNode) => {
      const live = api.nodes[topoNode.id]
      if (!live) return topoNode
      const keepLocalPosition = api.draggingNodeId === topoNode.id
      const nextPosition = keepLocalPosition ? topoNode.position : live.position
      const nextTerminal = live.kind === 'terminal' ? live.terminal.label : undefined
      const nextMainImage = live.images[0]
      const nextHasMainImage = nextMainImage !== undefined
      const nextOptions = live.options.map((option, optIdx) => {
        const liveAside = api.nodes[option.target]
        const asideImg =
          liveAside?.images[0]?.file ??
          topoNode.options.find((o) => o.target === option.target)?.mainImageFile
        return {
          index: optIdx,
          target: option.target,
          title: option.title,
          ...(asideImg ? { mainImageFile: asideImg } : {}),
        }
      })
      const nextKind =
        live.kind === 'terminal'
          ? 'terminal'
          : live.kind === 'step'
            ? 'step'
            : topoNode.kind
      if (
        topoNode.position === nextPosition &&
        topoNode.title === live.title &&
        topoNode.terminalLabel === nextTerminal &&
        topoNode.hasMainImage === nextHasMainImage &&
        topoNode.mainImageFile === nextMainImage?.file &&
        topoNode.optionCount === nextOptions.length &&
        topoNode.kind === nextKind
      ) {
        return topoNode
      }
      nodesChanged = true
      const {
        position: _prevPos,
        terminalLabel: _prevTerm,
        mainImageFile: _prevImg,
        mainImageDescription: _prevImgDesc,
        ...restNode
      } = topoNode
      return {
        ...restNode,
        kind: nextKind,
        title: live.title,
        hasMainImage: nextHasMainImage,
        optionCount: nextOptions.length,
        options: nextOptions,
        ...(nextMainImage
          ? { mainImageFile: nextMainImage.file, mainImageDescription: nextMainImage.description }
          : {}),
        ...(nextTerminal === undefined ? {} : { terminalLabel: nextTerminal }),
        ...(nextPosition === undefined ? {} : { position: nextPosition }),
      }
    })

    const shapeChanged = api.bubbleShape !== topology.bubbleShape
    if (!nodesChanged && !shapeChanged) return topology
    const { bubbleShape: _prevShape, ...restTopology } = topology
    return {
      ...restTopology,
      nodes: nodesChanged ? nextNodes : topology.nodes,
      ...(api.bubbleShape === undefined ? {} : { bubbleShape: api.bubbleShape }),
    }
  }, [topology, api.nodes, api.bubbleShape, api.draggingNodeId])

  const liveActivePayload = useMemo<NodeDetailPayload>(() => {
    const liveNode = (api.nodes[activePayload.node.id] ?? activePayload.node) as DraftNode
    const asides: Record<NodeId, ExplanationNode> = { ...activePayload.asides }
    for (const option of liveNode.options) {
      const liveAside = api.nodes[option.target]
      if (liveAside && liveAside.kind === 'explanation') {
        asides[option.target] = liveAside
      }
    }
    return {
      ...activePayload,
      node: liveNode,
      asides,
    }
  }, [activePayload, api.nodes])

  const liveOpenAside = useMemo<ExplanationNode | null>(() => {
    if (!openAside) return null
    const live = api.nodes[openAside.id]
    return live && live.kind === 'explanation' ? live : openAside
  }, [openAside, api.nodes])

  const liveEditMode = useMemo(() => {
    const node = liveActivePayload.node
    const addresses: Record<string, PageAddress> = { [node.id]: address }
    const titles: Record<string, string> = {}
    for (const [id, aside] of Object.entries(liveActivePayload.asides)) {
      addresses[id] = followAddress(address, id)
      titles[id] = aside.title[address.lang] ?? ''
    }
    if (openAside && !(openAside.id in addresses)) {
      addresses[openAside.id] = followAddress(address, openAside.id)
      titles[openAside.id] = openAside.title[address.lang] ?? ''
    }
    const localNodes: LocalNodeSummary[] = liveTopology.nodes.map((n) => ({
      id: n.id,
      kind: n.kind,
      title: n.title,
    }))
    return editMode(address, liveTopology.languages, {
      addresses,
      root: liveTopology.root,
      centre: node.id,
      options: node.options.map((o) => o.target),
      shared: node.id === initialAddress.nodeId ? [...initialSharedTargets] : [],
      titles,
      localNodes,
      externalTargets: liveActivePayload.externalTargets,
    })
  }, [
    liveActivePayload,
    address,
    openAside,
    liveTopology.nodes,
    liveTopology.languages,
    liveTopology.root,
    initialAddress.nodeId,
    initialSharedTargets,
  ])

  const presenceByNode = useMemo<Readonly<Record<string, readonly CanvasNodePeer[]>>>(() => {
    const grouped = new Map<string, Map<string, CanvasNodePeer>>()
    for (const entry of api.presence) {
      if (!entry.nodeId || entry.nodeId === MANIFEST_PRESENCE_NODE_ID) continue
      let byAccount = grouped.get(entry.nodeId)
      if (!byAccount) {
        byAccount = new Map()
        grouped.set(entry.nodeId, byAccount)
      }
      const existing = byAccount.get(entry.accountId)
      if (!existing || (entry.typing && !existing.typing)) {
        byAccount.set(entry.accountId, { name: entry.name, typing: entry.typing })
      }
    }
    const out: Record<string, CanvasNodePeer[]> = {}
    for (const [id, map] of grouped) {
      out[id] = [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
    }
    return out
  }, [api.presence])

  const switchToEditorAddress = useCallback(
    async (nextAddress: PageAddress, pushHistory: boolean) => {
      if (switchingRef.current) return
      switchingRef.current = true
      try {
        if (typeof document !== 'undefined') {
          for (const sheet of document.querySelectorAll<HTMLDetailsElement>('details.sheet[open]')) {
            sheet.open = false
          }
        }
        const settled = await api.settleOrFail()
        if (!settled) return
        const needsTopologyRefresh = !topology.nodes.some((node) => node.id === nextAddress.nodeId)
        const [answer, freshTopology] = await Promise.all([
          graphCalls.draftNode(topology.treeId, nextAddress.nodeId),
          needsTopologyRefresh ? graphCalls.draftTopology(topology.treeId) : Promise.resolve(null),
        ])
        if (freshTopology?.status === 200 && freshTopology.body && 'nodes' in freshTopology.body) {
          setTopology(freshTopology.body)
        }
        if (answer.status === 200 && answer.body && 'node' in answer.body) {
          const detail = answer.body
          api.loadNodeDetail({
            node: detail.node,
            asides: detail.asides,
            violations: detail.violations,
          })
          setOpenAside(null)
          setOpenAsideUnbuttoned(false)
          setActivePayload({
            format: 'elsa-graph-node/1',
            treeId: topology.treeId,
            node: detail.node,
            asides: detail.asides,
            externalTargets: detail.externalTargets,
          })
          setAddressState(nextAddress)
          nav?.setAddress(nextAddress)
          api.setActivePreviewHref(previewLinks().node(nextAddress))
          if (pushHistory && typeof window !== 'undefined') {
            window.history.pushState(null, '', links.node(nextAddress))
          }
        }
      } finally {
        switchingRef.current = false
      }
    },
    [api, links, nav, topology.nodes, topology.treeId],
  )

  useEffect(() => {
    if (!nodeInTopology) return
    const onPopState = () => {
      const parsed = parseEditorLocation(window.location.pathname, address, validNodeIds)
      if (parsed) {
        void switchToEditorAddress(parsed, false)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [address, nodeInTopology, switchToEditorAddress, validNodeIds])

  const handleActiveNodeChange = useCallback(
    (targetNodeId: NodeId, viaRelation = false) => {
      if (targetNodeId === address.nodeId && !viaRelation) return
      const nextAddress: PageAddress = viaRelation
        ? followAddress(address, targetNodeId)
        : {
            ...address,
            trail: [],
            nodeId: targetNodeId,
          }
      void switchToEditorAddress(nextAddress, true)
    },
    [address, switchToEditorAddress],
  )

  const handleUpArrowSelect = useCallback(() => {
    if (address.trail.length === 0) return
    const parentId = address.trail[address.trail.length - 1]!
    const nextAddress: PageAddress = {
      ...address,
      trail: address.trail.slice(0, -1),
      nodeId: parentId,
    }
    void switchToEditorAddress(nextAddress, true)
  }, [address, switchToEditorAddress])

  const handlePositionCommit = useCallback(
    (draggedNodeId: NodeId, position: CanvasPosition) => {
      setTopology((current) => ({
        ...current,
        nodes: current.nodes.map((node) =>
          node.id === draggedNodeId ? { ...node, position } : node,
        ),
      }))
      api.writeNow(draggedNodeId, 'position', position)
    },
    [api],
  )

  const handleExternalPortalSelect = useCallback(
    async (target: Extract<GraphTopologyExternalTarget, { status: 'available' }>) => {
      if (verifyingRef.current) return
      verifyingRef.current = true
      try {
        await api.settle()
        const check = await verifyExternalTarget(target.treeId, target.nodeId)
        if (!check.available) {
          setUnavailableRefs((prev) => {
            const next = new Set(prev)
            next.add(target.ref)
            return next
          })
          return
        }
        const query =
          check.languages.includes(address.lang) && address.lang !== check.defaultLanguage
            ? `?lang=${encodeURIComponent(address.lang)}`
            : ''
        const href = `/${encodeURIComponent(target.treeId)}/${encodeURIComponent(target.nodeId)}${query}`
        window.open(href, '_blank', 'noopener,noreferrer')
      } finally {
        verifyingRef.current = false
      }
    },
    [address.lang, api],
  )

  if (!nodeInTopology || !hydrated) {
    return <>{children}</>
  }

  return (
    <>
      <div
        className="graph-stage spatial-stage editor-graph-stage"
        data-graph-stage=""
        data-spatial-stage=""
        data-editor-graph-stage=""
      >
        <SpatialTreeCanvas
          topology={liveTopology}
          initialNodePayload={liveActivePayload}
          lang={address.lang}
          activeNodeId={address.nodeId as NodeId}
          initialCameraMode={initialCameraMode}
          initialViewport={initialViewport}
          editable={!api.readOnly}
          deferLinkNavigation={api.isRetrying}
          address={address}
          links={links}
          initialOpenAside={liveOpenAside}
          initialOpenAsideUnbuttoned={openAsideUnbuttoned}
          unavailableRefs={unavailableRefs}
          presenceByNode={presenceByNode}
          editMode={liveEditMode}
          onActiveNodeChange={handleActiveNodeChange}
          onExternalTargetSelect={handleExternalPortalSelect}
          onNodePositionCommit={handlePositionCommit}
          onNodeDragStart={(id) => api.setDraggingNode(id)}
          onNodeDragEnd={() => api.setDraggingNode(null)}
          onUpArrowSelect={handleUpArrowSelect}
          onCameraModeChange={(mode) => nav?.setCameraMode(mode)}
        />
      </div>
      <MinimumSizeNotice node={liveActivePayload.node} lang={address.lang} edit={liveEditMode} />
    </>
  )
}

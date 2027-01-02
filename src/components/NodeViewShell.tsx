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
import { chrome, shown } from '../chrome.ts'
import type { EditMode, EditorWords } from '../editor/mode.ts'
import type {
  DraftNode,
  ExplanationNode,
  GraphTopology,
  GraphTopologyExternalTarget,
  LocalisedText,
  NodeDetailPayload,
  NodeId,
  Relation,
} from '../tree/types.ts'
import {
  adminImageHref,
  crossTreeNodeHref,
  followAddress,
  nodeDetailHref,
  parseTrailParam,
  PUBLIC_LINKS,
  pushTrailEntry,
  type Links,
  type PageAddress,
} from '../url.ts'
import { verifyExternalTarget } from './cross-tree.ts'
import { MinimumSizeNotice } from './minimum-size.tsx'
import {
  captureHydrationFocus,
  measureSpatialStageViewport,
  restoreHydrationFocus,
  SpatialNavigationProvider,
  useSpatialNavigation,
  type CanvasViewportSize,
  type HydrationFocusTarget,
} from './SpatialContext.tsx'
import {
  SpatialTreeCanvas,
  type SpatialBackTarget,
} from './SpatialTreeCanvas.tsx'
import type { CameraMode } from './spatial-wheel.ts'

export interface SpatialNodeProviderProps {
  initialAddress: PageAddress
  initialCameraMode?: CameraMode
  children: ReactNode
}

export function SpatialNodeProvider({
  initialAddress,
  initialCameraMode = 'focused',
  children,
}: SpatialNodeProviderProps) {
  return (
    <SpatialNavigationProvider
      initialAddress={initialAddress}
      initialCameraMode={initialCameraMode}
    >
      {children}
    </SpatialNavigationProvider>
  )
}

export interface SpatialNodeStageProps {
  topology: GraphTopology
  initialNodePayload: NodeDetailPayload
  initialAddress: PageAddress
  initialCameraMode: CameraMode
  initialOpenAside?: ExplanationNode | null
  initialOpenAsideUnbuttoned?: boolean
  initialBackTarget?: SpatialBackTarget | null
  startAgainTarget?: { href: string; title: string } | null
  preview?: boolean
  nodeHrefBase?: string
  includeTrail?: boolean
  children: ReactNode
}

function fillText(
  text: LocalisedText | undefined,
  lang: string,
  placeholder: string,
): LocalisedText {
  return (text?.[lang] ?? '') === '' ? { ...text, [lang]: placeholder } : text!
}

function fillPreviewNode(node: DraftNode, lang: string): DraftNode {
  const ui = chrome(lang)
  const missing = `[${ui.missingText}]`
  const common = {
    id: node.id,
    title: fillText(node.title, lang, missing),
    description: fillText(node.description, lang, missing),
    metadata: node.metadata,
    ...(node.position ? { position: node.position } : {}),
    sources: node.sources.map((s) => ({ ...s, label: fillText(s.label, lang, missing) })),
    images: node.images.map((img) => ({
      ...img,
      description: fillText(img.description, lang, missing),
      credit: img.credit || `[${ui.placeholderCredit}]`,
    })),
    options: node.options.map((o) => ({ ...o, title: fillText(o.title, lang, missing) })),
    explainers: node.explainers.map((e) => ({
      ...e,
      term: fillText(e.term, lang, missing),
      text: fillText(e.text, lang, missing),
    })),
  }
  switch (node.kind) {
    case 'step':
      return {
        ...common,
        kind: 'step',
        relations: node.relations.map((r) => ({
          ...r,
          label: fillText(r.label, lang, missing),
        })) as [Relation, ...Relation[]],
      }
    case 'terminal':
      return {
        ...common,
        kind: 'terminal',
        options: [],
        terminal: { label: fillText(node.terminal.label, lang, ui.endingText) },
      }
    case 'explanation':
      return { ...common, kind: 'explanation' }
    case 'draft-empty':
      return { ...common, kind: 'draft-empty', relations: [] }
  }
}

function fillPreviewPayload(payload: NodeDetailPayload, lang: string): NodeDetailPayload {
  const asides: Record<NodeId, ExplanationNode> = {}
  for (const [id, aside] of Object.entries(payload.asides)) {
    asides[id as NodeId] = fillPreviewNode(aside, lang) as ExplanationNode
  }
  return {
    ...payload,
    node: fillPreviewNode(payload.node, lang),
    asides,
  }
}

function parseLocationAddress(
  pathname: string,
  search: string,
  fallback: PageAddress,
  nodeHrefBase: string,
  validNodeIds: ReadonlySet<string>,
): PageAddress | null {
  const prefix = nodeHrefBase ? `${nodeHrefBase}/${fallback.treeId}` : `/${fallback.treeId}`
  if (!pathname.startsWith(`${prefix}/`)) return null
  const tail = pathname.slice(prefix.length + 1)
  const segments = tail.split('/').filter(Boolean)
  if (segments.length === 0) return null
  const targetId = segments[segments.length - 1]!
  if (!validNodeIds.has(targetId)) return null
  const params = new URLSearchParams(search)
  const crossTrail = parseTrailParam(params.get('trail'))
  return {
    treeId: fallback.treeId,
    trail: segments.slice(0, -1),
    nodeId: targetId,
    lang: fallback.lang,
    defaultLang: fallback.defaultLang,
    ...(crossTrail.length > 0 ? { crossTrail } : {}),
  }
}

function previewWords(lang: string): EditorWords {
  const ui = chrome(lang)
  return {
    characters: ui.characters,
    lines: ui.lines,
    saving: ui.saving,
    saved: ui.saved,
    notSaved: ui.notSaved,
    retrying: ui.retrying,
    retry: ui.retry,
    notEditable: ui.notEditable,
    changedElsewhere: ui.changedElsewhere,
    sessionExpired: ui.sessionExpired,
    toOverview: ui.toOverview,
    close: ui.close,
    mark: ui.mark,
    unmark: ui.unmark,
    cannotMarkHere: ui.cannotMarkHere,
    explainerLimit: ui.explainerLimit,
    term: ui.term,
    explanation: ui.explanation,
    placeholderTerm: ui.placeholderTerm,
    placeholderExplanation: ui.placeholderExplanation,
    markedIn: ui.markedIn,
    notMarkedIn: ui.notMarkedIn,
    coeditingLive: ui.coeditingLive,
    coeditingReconnecting: ui.coeditingReconnecting,
    coeditingOffline: ui.coeditingOffline,
    collaboratorTyping: ui.collaboratorTyping,
    collaboratorEditing: ui.collaboratorEditing,
    collaboratorsActive: ui.collaboratorsActive,
    collaboratorNodeDeleted: ui.collaboratorNodeDeleted,
  }
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

function resetSequentialFocus(): void {
  if (typeof document === 'undefined' || !document.body) return
  const prevTabIndex = document.body.getAttribute('tabindex')
  document.body.setAttribute('tabindex', '-1')
  document.body.focus({ preventScroll: true })
  document.body.blur()
  if (prevTabIndex === null) {
    document.body.removeAttribute('tabindex')
  } else {
    document.body.setAttribute('tabindex', prevTabIndex)
  }
}

export function SpatialNodeStage({
  topology,
  initialNodePayload,
  initialAddress,
  initialCameraMode,
  initialOpenAside = null,
  initialOpenAsideUnbuttoned = false,
  initialBackTarget = null,
  startAgainTarget = null,
  preview = false,
  nodeHrefBase = '',
  includeTrail = true,
  children,
}: SpatialNodeStageProps) {
  const nav = useSpatialNavigation()
  const [hydrated, setHydrated] = useState(false)
  const [initialViewport, setInitialViewport] = useState<CanvasViewportSize | undefined>(undefined)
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

  const cacheRef = useRef<Map<string, NodeDetailPayload>>(
    new Map([[initialNodePayload.node.id, initialNodePayload]]),
  )
  const navSeqRef = useRef(0)
  const verifyingRef = useRef(false)
  const links: Links = useMemo(() => {
    if (!preview) return PUBLIC_LINKS
    const prefix = nodeHrefBase || '/admin/preview'
    return {
      node: (a) => `${prefix}${PUBLIC_LINKS.node(a)}`,
      follow: (a, targetId) => `${prefix}${PUBLIC_LINKS.follow(a, targetId)}`,
      trail: (a, index) => `${prefix}${PUBLIC_LINKS.trail(a, index)}`,
      withLang: (a, lang) => `${prefix}${PUBLIC_LINKS.withLang(a, lang)}`,
      image: adminImageHref,
    }
  }, [preview, nodeHrefBase])

  const previewEditMode = useMemo<EditMode | undefined>(() => {
    if (!preview) return undefined
    return {
      treeId: topology.treeId,
      links,
      languages: topology.languages,
      words: previewWords(address.lang),
      slots: {},
    }
  }, [preview, topology.treeId, topology.languages, links, address.lang])

  const validNodeIds = useMemo(
    () => new Set<string>(topology.nodes.map((node) => node.id)),
    [topology.nodes],
  )

  const nodeInTopology = validNodeIds.has(initialAddress.nodeId)

  const ssrKey = `${initialAddress.treeId}:${initialAddress.lang}:${initialAddress.trail.join('/')}:${initialAddress.nodeId}:${initialOpenAside?.id ?? ''}`
  const prevSsrKeyRef = useRef(ssrKey)
  const navRef = useRef(nav)
  navRef.current = nav

  useEffect(() => {
    if (prevSsrKeyRef.current === ssrKey) return
    prevSsrKeyRef.current = ssrKey
    navSeqRef.current += 1
    setAddressState(initialAddress)
    setActivePayload(initialNodePayload)
    setOpenAside(initialOpenAside)
    setOpenAsideUnbuttoned(initialOpenAsideUnbuttoned)
    cacheRef.current.set(initialNodePayload.node.id, initialNodePayload)
    navRef.current?.setAddress(initialAddress)
  }, [ssrKey, initialAddress, initialNodePayload, initialOpenAside, initialOpenAsideUnbuttoned])

  const loadNodePayload = useCallback(
    async (nodeId: NodeId): Promise<NodeDetailPayload | null> => {
      const cached = cacheRef.current.get(nodeId)
      if (cached) return cached
      const url = preview
        ? `/admin/api/trees/${encodeURIComponent(topology.treeId)}/nodes/${encodeURIComponent(nodeId)}`
        : nodeDetailHref(topology.treeId, nodeId)
      try {
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
          credentials: preview ? 'same-origin' : 'omit',
        })
        if (!res.ok) return null
        const raw = (await res.json()) as NodeDetailPayload
        if (!raw || typeof raw !== 'object' || !raw.node || raw.node.id !== nodeId) return null
        const payload = preview ? fillPreviewPayload(raw, address.lang) : raw
        cacheRef.current.set(nodeId, payload)
        return payload
      } catch {
        return null
      }
    },
    [address.lang, preview, topology.treeId],
  )

  const applyAddressAndLoad = useCallback(
    async (nextAddress: PageAddress, pushHistory: boolean) => {
      const seq = ++navSeqRef.current
      const targetId = nextAddress.nodeId as NodeId
      const payload = await loadNodePayload(targetId)
      if (seq !== navSeqRef.current || payload === null) return

      if (typeof document !== 'undefined') {
        for (const sheet of document.querySelectorAll<HTMLDetailsElement>('details.sheet[open]')) {
          sheet.open = false
        }
      }
      setOpenAside(null)
      setOpenAsideUnbuttoned(false)
      setActivePayload(payload)
      setAddressState(nextAddress)
      nav?.setAddress(nextAddress)

      if (pushHistory && typeof window !== 'undefined') {
        const nextHref = links.node(nextAddress)
        window.history.pushState(null, '', nextHref)
      }

      if (typeof document !== 'undefined') {
        const nodeTitle = shown(payload.node.title, nextAddress.lang, `${targetId}.title`).value
        const treeTitle =
          shown(topology.title, nextAddress.lang, 'tree.title').value || topology.treeId
        document.title = nodeTitle ? `${nodeTitle} - ${treeTitle}` : treeTitle
      }

      resetSequentialFocus()
    },
    [links, loadNodePayload, nav, topology.title, topology.treeId],
  )

  useEffect(() => {
    if (!nodeInTopology) return
    const onPopState = () => {
      const parsed = parseLocationAddress(
        window.location.pathname,
        window.location.search,
        address,
        nodeHrefBase,
        validNodeIds,
      )
      if (parsed) {
        void applyAddressAndLoad(parsed, false)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [address, applyAddressAndLoad, nodeHrefBase, nodeInTopology, validNodeIds])

  const handleActiveNodeChange = useCallback(
    (targetNodeId: NodeId, viaRelation = false) => {
      if (targetNodeId === address.nodeId && !viaRelation) {
        navSeqRef.current += 1
        return
      }
      const nextAddress: PageAddress = viaRelation
        ? followAddress(address, targetNodeId)
        : {
            ...address,
            trail: [],
            nodeId: targetNodeId,
          }
      void applyAddressAndLoad(nextAddress, true)
    },
    [address, applyAddressAndLoad],
  )

  const handleUpArrowSelect = useCallback(() => {
    if (address.trail.length === 0) return
    const parentId = address.trail[address.trail.length - 1]!
    const nextAddress: PageAddress = {
      ...address,
      trail: address.trail.slice(0, -1),
      nodeId: parentId,
    }
    void applyAddressAndLoad(nextAddress, true)
  }, [address, applyAddressAndLoad])

  const handleExternalTargetSelect = useCallback(
    async (target: Extract<GraphTopologyExternalTarget, { status: 'available' }>) => {
      if (verifyingRef.current) return
      verifyingRef.current = true
      try {
        const check = await verifyExternalTarget(target.treeId, target.nodeId)
        if (!check.available) {
          setUnavailableRefs((prev) => {
            const next = new Set(prev)
            next.add(target.ref)
            return next
          })
          return
        }
        const existingTrail =
          typeof window !== 'undefined'
            ? parseTrailParam(new URLSearchParams(window.location.search).get('trail'))
            : []
        const nextTrail = includeTrail
          ? pushTrailEntry(existingTrail, {
              treeId: topology.treeId,
              nodeId: address.nodeId as NodeId,
            })
          : []
        const href = crossTreeNodeHref({
          treeId: target.treeId,
          nodeId: target.nodeId,
          targetLanguages: check.languages,
          targetDefaultLang: check.defaultLanguage,
          currentLang: address.lang,
          trail: nextTrail,
        })
        window.location.assign(href)
      } finally {
        verifyingRef.current = false
      }
    },
    [address.lang, address.nodeId, includeTrail, topology.treeId],
  )

  const effectiveBackTarget = useMemo<SpatialBackTarget | null>(() => {
    if (address.trail.length > 0) return null
    if ((address.crossTrail?.length ?? 0) > 0 && initialBackTarget) {
      if (!startAgainTarget || initialBackTarget.href !== startAgainTarget.href) {
        return initialBackTarget
      }
    }
    if (address.nodeId === topology.root) {
      if (startAgainTarget) {
        return { href: startAgainTarget.href, title: startAgainTarget.title }
      }
      if (address.nodeId === initialAddress.nodeId) return initialBackTarget
    }
    return null
  }, [
    address.crossTrail?.length,
    address.nodeId,
    address.trail.length,
    initialAddress.nodeId,
    initialBackTarget,
    startAgainTarget,
    topology.root,
  ])

  if (!nodeInTopology || !hydrated) {
    return <>{children}</>
  }

  return (
    <>
      <div className="graph-stage spatial-stage" data-graph-stage="" data-spatial-stage="">
        <SpatialTreeCanvas
          topology={topology}
          initialNodePayload={activePayload}
          lang={address.lang}
          activeNodeId={address.nodeId as NodeId}
          initialCameraMode={initialCameraMode}
          initialViewport={initialViewport}
          editable={false}
          address={address}
          links={links}
          initialOpenAside={openAside}
          initialOpenAsideUnbuttoned={openAsideUnbuttoned}
          backTarget={effectiveBackTarget}
          startAgainTarget={startAgainTarget}
          unavailableRefs={unavailableRefs}
          editMode={previewEditMode}
          onActiveNodeChange={handleActiveNodeChange}
          onExternalTargetSelect={handleExternalTargetSelect}
          onUpArrowSelect={handleUpArrowSelect}
          onCameraModeChange={(mode) => nav?.setCameraMode(mode)}
        />
      </div>
      <MinimumSizeNotice node={activePayload.node} lang={address.lang} edit={previewEditMode} />
    </>
  )
}

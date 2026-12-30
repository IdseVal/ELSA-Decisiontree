'use client'

import { Circle } from '@phosphor-icons/react/dist/ssr/Circle'
import { Graph } from '@phosphor-icons/react/dist/ssr/Graph'
import { useRouter } from 'next/navigation'
import {
  Suspense,
  createContext,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
} from 'react'
import type {
  GraphTopology,
  NodeId,
  TreeId,
} from '../tree/types.ts'

const GraphViewStage = lazy(() => import('./GraphViewStage.tsx'))

let cachedMotionPill: ComponentType | null = null
let motionPillPromise: Promise<ComponentType> | null = null

function loadMotionPill(): Promise<ComponentType> {
  if (cachedMotionPill) return Promise.resolve(cachedMotionPill)
  if (!motionPillPromise) {
    motionPillPromise = import('./MotionViewTogglePill.tsx').then((mod) => {
      cachedMotionPill = mod.MotionViewTogglePill
      return mod.MotionViewTogglePill
    })
  }
  return motionPillPromise
}

export type ReaderViewMode = 'bubble' | 'graph'

export interface ViewToggleWords {
  bubbleView: string
  graphView: string
  graphViewSwitch: string
}

interface NodeViewContextValue {
  view: ReaderViewMode
  setView: (next: ReaderViewMode) => void
  treeId: TreeId
  nodeId: NodeId
  lang: string
  defaultLang: string
  uiLang: string | undefined
  loadingLabel: string
  graphUrl: string
  nodeHrefBase: string
  includeTrail: boolean
  topology: GraphTopology | null
  loading: boolean
  error: boolean
  retryFetch: () => void
}

const NodeViewContext = createContext<NodeViewContextValue | null>(null)

export interface NodeViewProviderProps {
  treeId: TreeId
  nodeId: NodeId
  lang: string
  defaultLang: string
  uiLang: string | undefined
  loadingLabel: string
  initialView: ReaderViewMode
  hasBubble?: boolean
  graphUrl: string
  nodeHrefBase?: string
  includeTrail?: boolean
  children: ReactNode
}

function readViewFromLocation(fallback: ReaderViewMode): ReaderViewMode {
  if (typeof window === 'undefined') return fallback
  return new URLSearchParams(window.location.search).get('view') === 'graph' ? 'graph' : 'bubble'
}

export function NodeViewProvider({
  treeId,
  nodeId,
  lang,
  defaultLang,
  uiLang,
  loadingLabel,
  initialView,
  hasBubble = true,
  graphUrl,
  nodeHrefBase = '',
  includeTrail = true,
  children,
}: NodeViewProviderProps) {
  const router = useRouter()
  const [view, setViewState] = useState<ReaderViewMode>(initialView)
  const [topologyState, setTopologyState] = useState<{
    url: string
    data: GraphTopology | null
    error: boolean
  }>({ url: graphUrl, data: null, error: false })
  const [loading, setLoading] = useState(false)
  const [fetchVersion, setFetchVersion] = useState(0)

  useEffect(() => {
    setViewState(readViewFromLocation(initialView))
  }, [initialView, treeId, nodeId])

  useEffect(() => {
    const onPopState = () => {
      setViewState(readViewFromLocation('bubble'))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const setView = useCallback(
    (next: ReaderViewMode) => {
      if (next === 'bubble' && !hasBubble && typeof window !== 'undefined') {
        const url = new URL(window.location.href)
        url.searchParams.delete('view')
        router.push(`${url.pathname}${url.search}${url.hash}`)
        return
      }
      setViewState((current) => {
        if (current === next) return current
        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href)
          if (next === 'graph') url.searchParams.set('view', 'graph')
          else url.searchParams.delete('view')
          window.history.pushState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
        }
        return next
      })
    },
    [hasBubble, router],
  )

  const cachedTopology = topologyState.url === graphUrl ? topologyState.data : null
  const fetchError = topologyState.url === graphUrl ? topologyState.error : false

  useEffect(() => {
    if (view !== 'graph' || cachedTopology !== null) return
    const controller = new AbortController()
    setLoading(true)
    fetch(graphUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return (await response.json()) as GraphTopology
      })
      .then((data) => {
        setTopologyState({ url: graphUrl, data, error: false })
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setTopologyState({ url: graphUrl, data: null, error: true })
        setLoading(false)
      })
    return () => controller.abort()
  }, [view, graphUrl, cachedTopology, fetchVersion])

  const retryFetch = useCallback(() => {
    setTopologyState({ url: graphUrl, data: null, error: false })
    setFetchVersion((count) => count + 1)
  }, [graphUrl])

  const value = useMemo<NodeViewContextValue>(
    () => ({
      view,
      setView,
      treeId,
      nodeId,
      lang,
      defaultLang,
      uiLang,
      loadingLabel,
      graphUrl,
      nodeHrefBase,
      includeTrail,
      topology: cachedTopology,
      loading,
      error: fetchError,
      retryFetch,
    }),
    [
      view,
      setView,
      treeId,
      nodeId,
      lang,
      defaultLang,
      uiLang,
      loadingLabel,
      graphUrl,
      nodeHrefBase,
      includeTrail,
      cachedTopology,
      loading,
      fetchError,
      retryFetch,
    ],
  )

  return <NodeViewContext.Provider value={value}>{children}</NodeViewContext.Provider>
}

export function useNodeView(): NodeViewContextValue | null {
  return useContext(NodeViewContext)
}

function withViewQuery(baseHref: string, view: ReaderViewMode): string {
  const [pathname, rawSearch = ''] = baseHref.split('?')
  const params = new URLSearchParams(rawSearch)
  if (view === 'graph') params.set('view', 'graph')
  else params.delete('view')
  const query = params.toString()
  return query ? `${pathname}?${query}` : pathname!
}

export function ViewModeToggle({
  baseHref,
  words,
  uiLang,
}: {
  baseHref: string
  words: ViewToggleWords
  uiLang: string | undefined
}) {
  const ctx = useNodeView()
  const currentView: ReaderViewMode = ctx?.view ?? 'bubble'
  const [MotionPill, setMotionPill] = useState<ComponentType | null>(() => cachedMotionPill)

  const ensureMotionPill = useCallback(() => {
    if (MotionPill) return
    void loadMotionPill().then((Loaded) => {
      setMotionPill(() => Loaded)
    })
  }, [MotionPill])

  useEffect(() => {
    if (currentView === 'graph') ensureMotionPill()
  }, [currentView, ensureMotionPill])

  const bubbleHref = withViewQuery(baseHref, 'bubble')
  const graphHref = withViewQuery(baseHref, 'graph')

  const handleSelect = (next: ReaderViewMode) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!ctx) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    ensureMotionPill()
    ctx.setView(next)
  }

  const options: ReadonlyArray<{
    mode: ReaderViewMode
    href: string
    label: string
    icon: ReactNode
  }> = [
    {
      mode: 'bubble',
      href: bubbleHref,
      label: words.bubbleView,
      icon: <Circle size={13} weight="light" aria-hidden="true" className="shrink-0" />,
    },
    {
      mode: 'graph',
      href: graphHref,
      label: words.graphView,
      icon: <Graph size={13} weight="light" aria-hidden="true" className="shrink-0" />,
    },
  ]

  return (
    <div
      className="view-toggle"
      role="group"
      aria-label={words.graphViewSwitch}
      lang={uiLang}
      data-view-toggle={currentView}
      onPointerEnter={ensureMotionPill}
    >
      {options.map((option) => {
        const active = currentView === option.mode
        return (
          <a
            key={option.mode}
            href={option.href}
            aria-current={active ? 'page' : undefined}
            aria-label={option.label}
            title={option.label}
            data-view-option={option.mode}
            onClick={handleSelect(option.mode)}
            className={active ? 'view-toggle-option view-toggle-option--active' : 'view-toggle-option'}
          >
            {active ? (
              MotionPill ? (
                <MotionPill />
              ) : (
                <span className="view-toggle-pill" aria-hidden="true" />
              )
            ) : null}
            <span className="view-toggle-content">
              {option.icon}
              <span className="view-toggle-label">{option.label}</span>
            </span>
          </a>
        )
      })}
    </div>
  )
}

export function NodeViewMain({ children }: { children: ReactNode }) {
  const ctx = useNodeView()
  const handleReturnToBubble = useCallback(() => {
    ctx?.setView('bubble')
  }, [ctx])

  if (!ctx || ctx.view !== 'graph') {
    return <>{children}</>
  }

  const loadingFallback = (
    <div className="graph-stage" data-graph-stage="">
      <div
        className="flex h-full w-full items-center justify-center p-6"
        role="status"
        aria-live="polite"
        lang={ctx.uiLang}
      >
        <span className="rounded-full border border-elsa-rule bg-elsa-surface px-4 py-2 font-elsa-body text-xs text-elsa-text-muted shadow-elsa-soft">
          {ctx.loadingLabel}
        </span>
      </div>
    </div>
  )

  return (
    <Suspense fallback={loadingFallback}>
      <GraphViewStage
        treeId={ctx.treeId}
        nodeId={ctx.nodeId}
        lang={ctx.lang}
        defaultLang={ctx.defaultLang}
        nodeHrefBase={ctx.nodeHrefBase}
        includeTrail={ctx.includeTrail}
        topology={ctx.topology}
        error={ctx.error}
        onReturnToBubble={handleReturnToBubble}
        onRetryFetch={ctx.retryFetch}
      />
    </Suspense>
  )
}

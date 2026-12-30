'use client'

import { Circle } from '@phosphor-icons/react/dist/ssr/Circle'
import { Graph } from '@phosphor-icons/react/dist/ssr/Graph'
import { motion } from 'motion/react'
import { useRouter } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { chrome, chromeLang } from '../chrome.ts'
import { cn } from '../lib/cn.ts'
import type {
  GraphTopology,
  GraphTopologyExternalTarget,
  NodeId,
  TreeId,
} from '../tree/types.ts'
import { formatTrailParam, parseTrailParam } from '../url.ts'
import { CrossTreeConfirmDialog, type CrossTreeTarget } from './CrossTreeConfirmDialog.tsx'
import { GraphCanvas } from './GraphCanvas.tsx'
import { Button } from './ui/Button.tsx'
import { ELSA_SPRINGS, MotionProvider } from './ui/MotionPrimitives.tsx'

export type ReaderViewMode = 'bubble' | 'graph'

interface NodeViewContextValue {
  view: ReaderViewMode
  setView: (next: ReaderViewMode) => void
  treeId: TreeId
  nodeId: NodeId
  lang: string
  defaultLang: string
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

export function ViewModeToggle({ baseHref, lang }: { baseHref: string; lang: string }) {
  const ctx = useNodeView()
  const ui = chrome(lang)
  const uiLang = chromeLang(lang)
  const currentView: ReaderViewMode = ctx?.view ?? 'bubble'

  const bubbleHref = withViewQuery(baseHref, 'bubble')
  const graphHref = withViewQuery(baseHref, 'graph')

  const handleSelect = (next: ReaderViewMode) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!ctx) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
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
      label: ui.bubbleView,
      icon: <Circle size={13} weight="light" aria-hidden="true" className="shrink-0" />,
    },
    {
      mode: 'graph',
      href: graphHref,
      label: ui.graphView,
      icon: <Graph size={13} weight="light" aria-hidden="true" className="shrink-0" />,
    },
  ]

  return (
    <MotionProvider>
      <div
        className="view-toggle"
        role="group"
        aria-label={ui.graphViewSwitch}
        lang={uiLang}
        data-view-toggle={currentView}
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
              className={cn(
                'view-toggle-option',
                active && 'view-toggle-option--active',
              )}
            >
              {active ? (
                <motion.span
                  layoutId="elsa-view-toggle-pill"
                  transition={ELSA_SPRINGS.fluid}
                  className="view-toggle-pill"
                  aria-hidden="true"
                />
              ) : null}
              <span className="view-toggle-content">
                {option.icon}
                <span className="view-toggle-label">{option.label}</span>
              </span>
            </a>
          )
        })}
      </div>
    </MotionProvider>
  )
}

export function NodeViewMain({ children }: { children: ReactNode }) {
  const ctx = useNodeView()
  const router = useRouter()
  const [pendingPortal, setPendingPortal] = useState<CrossTreeTarget | null>(null)
  const [unavailableRefs, setUnavailableRefs] = useState<Set<string>>(() => new Set())

  const handleNodeSelect = useCallback(
    (selectedNodeId: NodeId) => {
      if (!ctx) return
      if (selectedNodeId === ctx.nodeId) {
        ctx.setView('bubble')
        return
      }
      const params = new URLSearchParams()
      if (ctx.lang !== ctx.defaultLang) {
        params.set('lang', ctx.lang)
      }
      if (ctx.includeTrail && typeof window !== 'undefined') {
        const existingTrail = parseTrailParam(new URLSearchParams(window.location.search).get('trail'))
        const formatted = formatTrailParam(existingTrail)
        if (formatted) params.set('trail', formatted)
      }
      const prefix = ctx.nodeHrefBase ? `${ctx.nodeHrefBase}/${ctx.treeId}` : `/${ctx.treeId}`
      const query = params.toString()
      const href = query ? `${prefix}/${selectedNodeId}?${query}` : `${prefix}/${selectedNodeId}`
      router.push(href)
    },
    [ctx, router],
  )

  const handleExternalPortalSelect = useCallback((target: GraphTopologyExternalTarget) => {
    setPendingPortal({
      treeId: target.treeId,
      nodeId: target.nodeId,
      ref: target.ref,
      treeTitle: target.treeTitle,
      nodeTitle: target.nodeTitle,
    })
  }, [])

  const handleTargetUnavailable = useCallback((ref: string) => {
    setUnavailableRefs((prev) => {
      const next = new Set(prev)
      next.add(ref)
      return next
    })
  }, [])

  if (!ctx || ctx.view !== 'graph') {
    return <>{children}</>
  }

  const ui = chrome(ctx.lang)
  const uiLang = chromeLang(ctx.lang)

  return (
    <div className="graph-stage" data-graph-stage="">
      {ctx.topology ? (
        <GraphCanvas
          topology={ctx.topology}
          lang={ctx.lang}
          activeNodeId={ctx.nodeId}
          unavailableRefs={unavailableRefs}
          onNodeSelect={handleNodeSelect}
          onExternalPortalSelect={handleExternalPortalSelect}
        />
      ) : ctx.error ? (
        <div
          className="flex h-full w-full items-center justify-center p-6"
          role="alert"
          lang={uiLang}
        >
          <div className="rounded-bezel-outer bg-elsa-bezel-shell p-1.5 shadow-elsa-soft ring-1 ring-elsa-bezel-ring">
            <div className="flex flex-col items-center gap-3 rounded-bezel-inner border border-elsa-rule-soft bg-elsa-surface px-6 py-5 text-center">
              <p className="font-elsa-body text-sm text-elsa-text">{ui.graphLoadError}</p>
              <Button variant="outline" size="sm" onClick={ctx.retryFetch}>
                {ui.retry}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="flex h-full w-full items-center justify-center p-6"
          role="status"
          aria-live="polite"
          lang={uiLang}
        >
          <span className="rounded-full border border-elsa-rule bg-elsa-surface px-4 py-2 font-elsa-body text-xs text-elsa-text-muted shadow-elsa-soft">
            {ui.graphLoading}
          </span>
        </div>
      )}

      <CrossTreeConfirmDialog
        open={pendingPortal !== null}
        target={pendingPortal}
        lang={ctx.lang}
        currentTreeId={ctx.treeId}
        currentNodeId={ctx.nodeId}
        includeTrail={ctx.includeTrail}
        onOpenChange={(open) => {
          if (!open) setPendingPortal(null)
        }}
        onTargetUnavailable={handleTargetUnavailable}
      />
    </div>
  )
}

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
  useRef,
  useState,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
} from 'react'
import type { CanvasPosition, GraphTopology, NodeId, TreeId } from '../tree/types.ts'
import { useEditor } from './Editor.tsx'
import type { EditorGraphWords } from './EditorGraphStage.tsx'
import { graphCalls } from './writes.ts'

const EditorGraphStage = lazy(() => import('./EditorGraphStage.tsx'))

let cachedMotionPill: ComponentType | null = null
let motionPillPromise: Promise<ComponentType> | null = null

function loadMotionPill(): Promise<ComponentType> {
  if (cachedMotionPill) return Promise.resolve(cachedMotionPill)
  if (!motionPillPromise) {
    motionPillPromise = import('../components/MotionViewTogglePill.tsx').then((mod) => {
      cachedMotionPill = mod.MotionViewTogglePill
      return mod.MotionViewTogglePill
    })
  }
  return motionPillPromise
}

export type EditorViewMode = 'bubble' | 'graph'

export interface EditorViewToggleWords {
  bubbleView: string
  graphView: string
  graphViewSwitch: string
}

interface EditorViewContextValue {
  view: EditorViewMode
  switching: boolean
  setView: (next: EditorViewMode) => Promise<void>
  treeId: TreeId
  nodeId: NodeId
  lang: string
  defaultLang: string
  uiLang: string | undefined
  words: EditorGraphWords
  topology: GraphTopology | null
  error: boolean
  retryFetch: () => void
  selectNode: (selectedNodeId: NodeId) => Promise<void>
  commitPosition: (draggedNodeId: NodeId, position: CanvasPosition) => void
}

const EditorViewContext = createContext<EditorViewContextValue | null>(null)

function readViewFromLocation(fallback: EditorViewMode): EditorViewMode {
  if (typeof window === 'undefined') return fallback
  return new URLSearchParams(window.location.search).get('view') === 'graph' ? 'graph' : 'bubble'
}

function withViewQuery(baseHref: string, view: EditorViewMode): string {
  const [pathname, rawSearch = ''] = baseHref.split('?')
  const params = new URLSearchParams(rawSearch)
  if (view === 'graph') params.set('view', 'graph')
  else params.delete('view')
  const query = params.toString()
  return query ? `${pathname}?${query}` : pathname!
}

export function EditorViewProvider({
  treeId,
  nodeId,
  lang,
  defaultLang,
  uiLang,
  initialView,
  words,
  children,
}: {
  treeId: TreeId
  nodeId: NodeId
  lang: string
  defaultLang: string
  uiLang: string | undefined
  initialView: EditorViewMode
  words: EditorGraphWords
  children: ReactNode
}) {
  const router = useRouter()
  const api = useEditor()
  const [view, setViewState] = useState<EditorViewMode>(initialView)
  const [switching, setSwitching] = useState(false)
  const [topology, setTopology] = useState<GraphTopology | null>(null)
  const [error, setError] = useState(false)
  const [fetchNonce, setFetchNonce] = useState(0)
  const switchingRef = useRef(false)
  const draggedInCanvasRef = useRef(false)
  const lastStructuralRef = useRef(api.structuralVersion)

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

  useEffect(() => {
    if (view !== 'graph') return
    let cancelled = false
    setError(false)
    void graphCalls.draftTopology(treeId).then((answer) => {
      if (cancelled) return
      if (answer.status === 200 && answer.body && 'nodes' in answer.body) {
        setTopology(answer.body)
        setError(false)
      } else {
        setTopology(null)
        setError(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [view, treeId, fetchNonce])

  useEffect(() => {
    if (view !== 'graph') return
    if (api.structuralVersion === lastStructuralRef.current) return
    lastStructuralRef.current = api.structuralVersion
    let cancelled = false
    void graphCalls.draftTopology(treeId).then((answer) => {
      if (cancelled) return
      if (answer.status === 200 && answer.body && 'nodes' in answer.body) {
        setTopology(answer.body)
        setError(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [view, treeId, api.structuralVersion])

  const setView = useCallback(
    async (next: EditorViewMode) => {
      if (switchingRef.current || next === view) return
      switchingRef.current = true
      setSwitching(true)
      try {
        await api.settle()
        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href)
          if (next === 'graph') url.searchParams.set('view', 'graph')
          else url.searchParams.delete('view')
          window.history.pushState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
        }
        if (next === 'graph') {
          setTopology(null)
          setFetchNonce((n) => n + 1)
        } else if (draggedInCanvasRef.current) {
          draggedInCanvasRef.current = false
          router.refresh()
        }
        setViewState(next)
      } finally {
        switchingRef.current = false
        setSwitching(false)
      }
    },
    [api, router, view],
  )

  const selectNode = useCallback(
    async (selectedNodeId: NodeId) => {
      if (switchingRef.current) return
      if (selectedNodeId === nodeId) {
        await setView('bubble')
        return
      }
      switchingRef.current = true
      setSwitching(true)
      try {
        await api.settle()
        const query = lang === defaultLang ? '' : `?lang=${encodeURIComponent(lang)}`
        const href = `/admin/trees/${encodeURIComponent(treeId)}/${encodeURIComponent(selectedNodeId)}${query}`
        window.location.assign(href)
      } finally {
        switchingRef.current = false
        setSwitching(false)
      }
    },
    [api, defaultLang, lang, nodeId, setView, treeId],
  )

  const commitPosition = useCallback(
    (draggedNodeId: NodeId, position: CanvasPosition) => {
      draggedInCanvasRef.current = true
      setTopology((current) => {
        if (!current) return current
        return {
          ...current,
          nodes: current.nodes.map((node) =>
            node.id === draggedNodeId ? { ...node, position } : node,
          ),
        }
      })
      api.writeNow(draggedNodeId, 'position', position)
    },
    [api],
  )

  const retryFetch = useCallback(() => {
    setTopology(null)
    setError(false)
    setFetchNonce((n) => n + 1)
  }, [])

  const value = useMemo<EditorViewContextValue>(
    () => ({
      view,
      switching,
      setView,
      treeId,
      nodeId,
      lang,
      defaultLang,
      uiLang,
      words,
      topology,
      error,
      retryFetch,
      selectNode,
      commitPosition,
    }),
    [
      view,
      switching,
      setView,
      treeId,
      nodeId,
      lang,
      defaultLang,
      uiLang,
      words,
      topology,
      error,
      retryFetch,
      selectNode,
      commitPosition,
    ],
  )

  return <EditorViewContext.Provider value={value}>{children}</EditorViewContext.Provider>
}

export function EditorViewToggle({
  baseHref,
  words,
  uiLang,
}: {
  baseHref: string
  words: EditorViewToggleWords
  uiLang: string | undefined
}) {
  const ctx = useContext(EditorViewContext)
  const currentView: EditorViewMode = ctx?.view ?? 'bubble'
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

  const handleSelect = (next: EditorViewMode) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!ctx) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    ensureMotionPill()
    void ctx.setView(next)
  }

  const options: ReadonlyArray<{
    mode: EditorViewMode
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
      className="view-toggle editor-view-toggle"
      role="group"
      aria-label={words.graphViewSwitch}
      aria-busy={ctx?.switching || undefined}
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

export function EditorViewMain({ children }: { children: ReactNode }) {
  const ctx = useContext(EditorViewContext)
  if (!ctx || ctx.view !== 'graph') {
    return <>{children}</>
  }

  const loadingFallback = (
    <div className="graph-stage editor-graph-stage" data-graph-stage="" data-editor-graph-stage="">
      <div
        className="flex h-full w-full items-center justify-center p-6"
        role="status"
        aria-live="polite"
        lang={ctx.uiLang}
        data-editor-ui=""
      >
        <span className="rounded-full border border-elsa-rule bg-elsa-surface px-4 py-2 font-elsa-body text-xs text-elsa-text-muted shadow-elsa-soft">
          {ctx.words.graphLoading}
        </span>
      </div>
    </div>
  )

  return (
    <Suspense fallback={loadingFallback}>
      <EditorGraphStage
        topology={ctx.topology}
        error={ctx.error}
        nodeId={ctx.nodeId}
        lang={ctx.lang}
        uiLang={ctx.uiLang}
        words={ctx.words}
        onNodeSelect={(id) => void ctx.selectNode(id)}
        onNodePositionCommit={ctx.commitPosition}
        onRetryFetch={ctx.retryFetch}
      />
    </Suspense>
  )
}

'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { chrome, chromeLang } from '../chrome.ts'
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

export interface GraphViewStageProps {
  treeId: TreeId
  nodeId: NodeId
  lang: string
  defaultLang: string
  nodeHrefBase: string
  includeTrail: boolean
  topology: GraphTopology | null
  error: boolean
  onReturnToBubble: () => void
  onRetryFetch: () => void
}

export function GraphViewStage({
  treeId,
  nodeId,
  lang,
  defaultLang,
  nodeHrefBase,
  includeTrail,
  topology,
  error,
  onReturnToBubble,
  onRetryFetch,
}: GraphViewStageProps) {
  const router = useRouter()
  const [pendingPortal, setPendingPortal] = useState<CrossTreeTarget | null>(null)
  const [unavailableRefs, setUnavailableRefs] = useState<Set<string>>(() => new Set())

  const handleNodeSelect = useCallback(
    (selectedNodeId: NodeId) => {
      if (selectedNodeId === nodeId) {
        onReturnToBubble()
        return
      }
      const params = new URLSearchParams()
      if (lang !== defaultLang) {
        params.set('lang', lang)
      }
      if (includeTrail && typeof window !== 'undefined') {
        const existingTrail = parseTrailParam(new URLSearchParams(window.location.search).get('trail'))
        const formatted = formatTrailParam(existingTrail)
        if (formatted) params.set('trail', formatted)
      }
      const prefix = nodeHrefBase ? `${nodeHrefBase}/${treeId}` : `/${treeId}`
      const query = params.toString()
      const href = query ? `${prefix}/${selectedNodeId}?${query}` : `${prefix}/${selectedNodeId}`
      router.push(href)
    },
    [defaultLang, includeTrail, lang, nodeHrefBase, nodeId, onReturnToBubble, router, treeId],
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

  const ui = chrome(lang)
  const uiLang = chromeLang(lang)

  return (
    <div className="graph-stage" data-graph-stage="">
      {topology ? (
        <GraphCanvas
          topology={topology}
          lang={lang}
          activeNodeId={nodeId}
          unavailableRefs={unavailableRefs}
          onNodeSelect={handleNodeSelect}
          onExternalPortalSelect={handleExternalPortalSelect}
        />
      ) : error ? (
        <div
          className="flex h-full w-full items-center justify-center p-6"
          role="alert"
          lang={uiLang}
        >
          <div className="rounded-bezel-outer bg-elsa-bezel-shell p-1.5 shadow-elsa-soft ring-1 ring-elsa-bezel-ring">
            <div className="flex flex-col items-center gap-3 rounded-bezel-inner border border-elsa-rule-soft bg-elsa-surface px-6 py-5 text-center">
              <p className="font-elsa-body text-sm text-elsa-text">{ui.graphLoadError}</p>
              <Button variant="outline" size="sm" onClick={onRetryFetch}>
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
        lang={lang}
        currentTreeId={treeId}
        currentNodeId={nodeId}
        includeTrail={includeTrail}
        onOpenChange={(open) => {
          if (!open) setPendingPortal(null)
        }}
        onTargetUnavailable={handleTargetUnavailable}
      />
    </div>
  )
}

export default GraphViewStage

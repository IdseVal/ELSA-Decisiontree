'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useRef, useState } from 'react'
import { chrome, chromeLang } from '../chrome.ts'
import type {
  GraphTopology,
  GraphTopologyExternalTarget,
  NodeId,
  TreeId,
} from '../tree/types.ts'
import { crossTreeNodeHref, formatTrailParam, parseTrailParam, pushTrailEntry } from '../url.ts'
import { verifyExternalTarget } from './cross-tree.ts'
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
  const verifyingRef = useRef(false)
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

  const handleExternalPortalSelect = useCallback(
    async (target: GraphTopologyExternalTarget) => {
      if (target.status !== 'available' || verifyingRef.current) return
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
        const nextTrail = includeTrail ? pushTrailEntry(existingTrail, { treeId, nodeId }) : []
        const href = crossTreeNodeHref({
          treeId: target.treeId,
          nodeId: target.nodeId,
          targetLanguages: check.languages,
          targetDefaultLang: check.defaultLanguage,
          currentLang: lang,
          trail: nextTrail,
        })
        window.location.assign(href)
      } finally {
        verifyingRef.current = false
      }
    },
    [includeTrail, lang, nodeId, treeId],
  )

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
          onExternalPortalSelect={(target) => void handleExternalPortalSelect(target)}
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
    </div>
  )
}

export default GraphViewStage

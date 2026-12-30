'use client'

import { useCallback, useMemo, useState } from 'react'
import { CrossTreeConfirmDialog, verifyExternalTarget } from '../components/CrossTreeConfirmDialog.tsx'
import { GraphCanvas } from '../components/GraphCanvas.tsx'
import { Button } from '../components/ui/Button.tsx'
import type {
  CanvasPosition,
  GraphTopology,
  GraphTopologyExternalTarget,
  NodeId,
} from '../tree/types.ts'
import { useEditor } from './Editor.tsx'

export interface EditorGraphWords {
  graphLoading: string
  graphLoadError: string
  retry: string
  crossTreeConfirmTitle: string
  crossTreeConfirmBefore: string
  crossTreeConfirmAfter: string
  crossTreeContinue: string
  cancel: string
}

export interface EditorGraphStageProps {
  topology: GraphTopology | null
  error: boolean
  nodeId: NodeId
  lang: string
  uiLang: string | undefined
  words: EditorGraphWords
  onNodeSelect: (nodeId: NodeId) => void
  onNodePositionCommit: (nodeId: NodeId, position: CanvasPosition) => void
  onRetryFetch: () => void
}

function pickTitle(text: Record<string, string> | undefined, lang: string, fallback: string): string {
  if (!text) return fallback
  const exact = text[lang]?.trim()
  if (exact) return exact
  for (const value of Object.values(text)) {
    if (value.trim()) return value.trim()
  }
  return fallback
}

export function EditorGraphStage({
  topology,
  error,
  nodeId,
  lang,
  uiLang,
  words,
  onNodeSelect,
  onNodePositionCommit,
  onRetryFetch,
}: EditorGraphStageProps) {
  const api = useEditor()
  const [pendingPortal, setPendingPortal] = useState<GraphTopologyExternalTarget | null>(null)
  const [verifyingPortal, setVerifyingPortal] = useState(false)
  const [unavailableRefs, setUnavailableRefs] = useState<Set<string>>(() => new Set())

  const liveTopology = useMemo<GraphTopology | null>(() => {
    if (!topology) return null
    if (api.bubbleShape === topology.bubbleShape) return topology
    if (api.bubbleShape === undefined) {
      const { bubbleShape: _removed, ...rest } = topology
      return rest
    }
    return { ...topology, bubbleShape: api.bubbleShape }
  }, [topology, api.bubbleShape])

  const handleExternalPortalSelect = useCallback((target: GraphTopologyExternalTarget) => {
    setPendingPortal(target)
  }, [])

  const handleConfirmPortal = useCallback(async () => {
    if (!pendingPortal || verifyingPortal) return
    setVerifyingPortal(true)
    try {
      await api.settle()
      const check = await verifyExternalTarget(pendingPortal.treeId, pendingPortal.nodeId)
      if (!check.available) {
        setUnavailableRefs((prev) => {
          const next = new Set(prev)
          next.add(pendingPortal.ref)
          return next
        })
        setPendingPortal(null)
        return
      }
      const query =
        check.languages.includes(lang) && lang !== check.defaultLanguage
          ? `?lang=${encodeURIComponent(lang)}`
          : ''
      const href = `/${encodeURIComponent(pendingPortal.treeId)}/${encodeURIComponent(pendingPortal.nodeId)}${query}`
      setPendingPortal(null)
      window.open(href, '_blank', 'noopener,noreferrer')
    } finally {
      setVerifyingPortal(false)
    }
  }, [api, lang, pendingPortal, verifyingPortal])

  const targetTitle = pendingPortal
    ? pickTitle(pendingPortal.treeTitle, lang, pendingPortal.treeId)
    : ''

  return (
    <div className="graph-stage editor-graph-stage" data-graph-stage="" data-editor-graph-stage="">
      {liveTopology ? (
        <GraphCanvas
          topology={liveTopology}
          lang={lang}
          activeNodeId={nodeId}
          editable={!api.readOnly}
          unavailableRefs={unavailableRefs}
          onNodeSelect={onNodeSelect}
          onExternalPortalSelect={handleExternalPortalSelect}
          onNodePositionCommit={onNodePositionCommit}
        />
      ) : error ? (
        <div
          className="flex h-full w-full items-center justify-center p-6"
          role="alert"
          lang={uiLang}
          data-editor-ui=""
        >
          <div className="rounded-bezel-outer bg-elsa-bezel-shell p-1.5 shadow-elsa-soft ring-1 ring-elsa-bezel-ring">
            <div className="flex flex-col items-center gap-3 rounded-bezel-inner border border-elsa-rule-soft bg-elsa-surface px-6 py-5 text-center">
              <p className="font-elsa-body text-sm text-elsa-text">{words.graphLoadError}</p>
              <Button variant="outline" size="sm" onClick={onRetryFetch}>
                {words.retry}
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
          data-editor-ui=""
        >
          <span className="rounded-full border border-elsa-rule bg-elsa-surface px-4 py-2 font-elsa-body text-xs text-elsa-text-muted shadow-elsa-soft">
            {words.graphLoading}
          </span>
        </div>
      )}

      <CrossTreeConfirmDialog
        open={pendingPortal !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !verifyingPortal) setPendingPortal(null)
        }}
        editorUi
        words={{
          title: words.crossTreeConfirmTitle,
          body: `${words.crossTreeConfirmBefore}${targetTitle}${words.crossTreeConfirmAfter}`,
          continueLabel: words.crossTreeContinue,
          cancelLabel: words.cancel,
        }}
        uiLang={uiLang}
        verifying={verifyingPortal}
        onConfirm={handleConfirmPortal}
      />
    </div>
  )
}

export default EditorGraphStage

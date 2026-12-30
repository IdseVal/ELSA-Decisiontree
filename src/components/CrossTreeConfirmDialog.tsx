'use client'

import { ArrowRight } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { ArrowSquareOut } from '@phosphor-icons/react/dist/ssr/ArrowSquareOut'
import { useState, type MouseEvent } from 'react'
import { chrome, chromeLang, shown } from '../chrome.ts'
import type { GraphTopology, LanguageTag, LocalisedText, NodeId, TreeId } from '../tree/types.ts'
import { formatTrailParam, graphHref, parseTrailParam, pushTrailEntry, type TrailEntry } from '../url.ts'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/AlertDialog.tsx'

export interface CrossTreeTarget {
  readonly treeId: TreeId
  readonly nodeId: NodeId
  readonly ref: `${TreeId}:${NodeId}`
  readonly treeTitle?: LocalisedText
  readonly nodeTitle?: LocalisedText
  readonly languages?: readonly LanguageTag[]
  readonly defaultLanguage?: LanguageTag
}

export type CrossTreeVerificationResult =
  | {
      readonly available: true
      readonly languages: readonly LanguageTag[]
      readonly defaultLanguage: LanguageTag
    }
  | { readonly available: false }

export interface BuildCrossTreeUrlInput {
  readonly targetTreeId: TreeId
  readonly targetNodeId: NodeId
  readonly targetLanguages: readonly LanguageTag[]
  readonly targetDefaultLanguage: LanguageTag
  readonly currentLang: string
  readonly currentTreeId: TreeId
  readonly currentNodeId: NodeId
  readonly existingTrail: readonly TrailEntry[]
  readonly includeTrail: boolean
}

export function buildCrossTreeDestinationUrl({
  targetTreeId,
  targetNodeId,
  targetLanguages,
  targetDefaultLanguage,
  currentLang,
  currentTreeId,
  currentNodeId,
  existingTrail,
  includeTrail,
}: BuildCrossTreeUrlInput): string {
  const params = new URLSearchParams()
  const keepsLang = (targetLanguages as readonly string[]).includes(currentLang)
  if (keepsLang && currentLang !== targetDefaultLanguage) {
    params.set('lang', currentLang)
  }
  if (includeTrail) {
    const updatedTrail = pushTrailEntry(existingTrail, {
      treeId: currentTreeId,
      nodeId: currentNodeId,
    })
    const encoded = formatTrailParam(updatedTrail)
    if (encoded) params.set('trail', encoded)
  }
  const query = params.toString()
  return query ? `/${targetTreeId}/${targetNodeId}?${query}` : `/${targetTreeId}/${targetNodeId}`
}

async function defaultVerifyTarget(target: CrossTreeTarget): Promise<CrossTreeVerificationResult> {
  try {
    const response = await fetch(graphHref(target.treeId), { cache: 'no-store' })
    if (!response.ok) return { available: false }
    const topology = (await response.json()) as Partial<GraphTopology>
    if (!Array.isArray(topology.nodes) || !topology.nodes.some((node) => node.id === target.nodeId)) {
      return { available: false }
    }
    if (!Array.isArray(topology.languages) || typeof topology.defaultLanguage !== 'string') {
      return { available: false }
    }
    return {
      available: true,
      languages: topology.languages,
      defaultLanguage: topology.defaultLanguage,
    }
  } catch {
    return { available: false }
  }
}

export interface CrossTreeConfirmDialogProps {
  open: boolean
  target: CrossTreeTarget | null
  lang: string
  currentTreeId: TreeId
  currentNodeId: NodeId
  includeTrail?: boolean
  onOpenChange: (open: boolean) => void
  onTargetUnavailable?: (ref: string) => void
  onNavigate?: (url: string) => void
  verifyTarget?: (target: CrossTreeTarget) => Promise<CrossTreeVerificationResult>
}

export function CrossTreeConfirmDialog({
  open,
  target,
  lang,
  currentTreeId,
  currentNodeId,
  includeTrail = true,
  onOpenChange,
  onTargetUnavailable,
  onNavigate,
  verifyTarget = defaultVerifyTarget,
}: CrossTreeConfirmDialogProps) {
  const [verifying, setVerifying] = useState(false)
  const ui = chrome(lang)
  const uiLang = chromeLang(lang)

  const resolvedTreeTitle = target?.treeTitle
    ? shown(target.treeTitle, lang, `${target.ref}.treeTitle`).value || target.treeId
    : target?.treeId ?? ''
  const resolvedNodeTitle = target?.nodeTitle
    ? shown(target.nodeTitle, lang, `${target.ref}.nodeTitle`).value
    : ''

  const handleContinue = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    if (!target || verifying) return
    setVerifying(true)
    try {
      const checked = await verifyTarget(target)
      if (!checked.available) {
        onTargetUnavailable?.(target.ref)
        onOpenChange(false)
        return
      }
      const existingTrail =
        typeof window !== 'undefined'
          ? parseTrailParam(new URLSearchParams(window.location.search).get('trail'))
          : []
      const destination = buildCrossTreeDestinationUrl({
        targetTreeId: target.treeId,
        targetNodeId: target.nodeId,
        targetLanguages: checked.languages,
        targetDefaultLanguage: checked.defaultLanguage,
        currentLang: lang,
        currentTreeId,
        currentNodeId,
        existingTrail,
        includeTrail,
      })
      onOpenChange(false)
      if (onNavigate) {
        onNavigate(destination)
      } else {
        window.location.assign(destination)
      }
    } finally {
      setVerifying(false)
    }
  }

  return (
    <AlertDialog open={open && target !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent data-cross-tree-dialog="" lang={uiLang}>
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-elsa-rule bg-elsa-wash-secondary text-elsa-accent-secondary-read"
            >
              <ArrowSquareOut size={20} weight="light" />
            </span>
            <AlertDialogTitle>{ui.crossTreeConfirmTitle}</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="pt-1">
            {ui.crossTreeConfirmBody(resolvedTreeTitle)}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {resolvedNodeTitle ? (
          <div className="mt-4 rounded-panel-inner border border-elsa-rule-soft bg-elsa-bezel-shell px-4 py-3">
            <div className="text-[11px] font-medium tracking-[0.14em] uppercase text-elsa-accent-secondary-read">
              {resolvedTreeTitle}
            </div>
            <div className="mt-0.5 font-elsa-heading text-sm font-semibold text-elsa-text">
              {resolvedNodeTitle}
            </div>
          </div>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={verifying}>{ui.cancel}</AlertDialogCancel>
          <AlertDialogAction disabled={verifying} onClick={handleContinue}>
            <span>{ui.crossTreeContinue}</span>
            <ArrowRight size={15} weight="light" aria-hidden="true" />
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

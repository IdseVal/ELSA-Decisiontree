'use client'

import { ArrowSquareOut } from '@phosphor-icons/react/dist/ssr/ArrowSquareOut'
import { LinkBreak } from '@phosphor-icons/react/dist/ssr/LinkBreak'
import { useRef, useState } from 'react'
import type { NodeId, TreeId } from '../tree/types.ts'
import { crossTreeNodeHref, type TrailEntry } from '../url.ts'
import { Branch } from './Branch.tsx'
import { CrossTreeConfirmDialog, verifyExternalTarget, type ExternalTargetCheck } from './CrossTreeConfirmDialog.tsx'

export interface LocalRelationItem {
  kind: 'local'
  key: string
  href: string
  slides: boolean
  label: string
  labelLang: string | undefined
  name: string
}

export interface ExternalAvailableRelationItem {
  kind: 'external-available'
  key: string
  targetKey: string
  treeId: TreeId
  nodeId: NodeId
  label: string
  labelLang: string | undefined
  targetTreeTitle: string
  targetLanguages: readonly string[]
  targetDefaultLang: string
  confirmBody: string
  hint: string
  name: string
}

export interface ExternalUnavailableRelationItem {
  kind: 'external-unavailable'
  key: string
  targetKey: string
  label: string
  labelLang: string | undefined
  name: string
}

export type RelationTrayItem =
  | LocalRelationItem
  | ExternalAvailableRelationItem
  | ExternalUnavailableRelationItem

export interface RelationTrayWords {
  confirmTitle: string
  continueLabel: string
  cancelLabel: string
  unavailableLabel: string
}

export interface RelationTrayProps {
  items: readonly RelationTrayItem[]
  className: string
  labelledBy?: string
  unbounded: boolean
  currentLang: string
  nextTrail: readonly TrailEntry[]
  words: RelationTrayWords
  uiLang: string | undefined
  onNavigate?: (href: string) => void
  verifyTarget?: (treeId: string, nodeId: string) => Promise<ExternalTargetCheck>
}

export function RelationTray({
  items,
  className,
  labelledBy,
  unbounded,
  currentLang,
  nextTrail,
  words,
  uiLang,
  onNavigate,
  verifyTarget = verifyExternalTarget,
}: RelationTrayProps) {
  const [pending, setPending] = useState<ExternalAvailableRelationItem | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [unavailableKeys, setUnavailableKeys] = useState<ReadonlySet<string>>(() => new Set())
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  const handleConfirm = async (): Promise<void> => {
    if (!pending || verifying) return
    setVerifying(true)
    try {
      const check = await verifyTarget(pending.treeId, pending.nodeId)
      if (!check.available) {
        setUnavailableKeys((prev) => {
          const next = new Set(prev)
          next.add(pending.targetKey)
          return next
        })
        setPending(null)
        return
      }
      const href = crossTreeNodeHref({
        treeId: pending.treeId,
        nodeId: pending.nodeId,
        targetLanguages: check.languages,
        targetDefaultLang: check.defaultLanguage,
        currentLang,
        trail: nextTrail,
      })
      setPending(null)
      if (onNavigate) onNavigate(href)
      else window.location.assign(href)
    } finally {
      setVerifying(false)
    }
  }

  return (
    <>
      <div
        className={className}
        role="group"
        aria-labelledby={labelledBy}
        data-unbounded-relations={unbounded ? 'true' : undefined}
      >
        {items.map((item) => {
          const labelNode = item.labelLang === undefined ? item.label : <span lang={item.labelLang}>{item.label}</span>
          if (item.kind === 'local') {
            return (
              <Branch
                key={item.key}
                className="answer answer--next"
                href={item.href}
                slides={item.slides}
                title={labelNode}
                name={item.name}
              />
            )
          }

          if (item.kind === 'external-unavailable' || unavailableKeys.has(item.targetKey)) {
            return (
              <button
                key={item.key}
                type="button"
                disabled
                aria-disabled="true"
                className="branch answer answer--next answer--external answer--external-unavailable"
                data-external-unavailable=""
                aria-label={`${item.label} — ${words.unavailableLabel}`}
              >
                <span className="branch-label">
                  <span className="branch-title">{labelNode}</span>
                  <span className="external-unavailable-badge" lang={uiLang}>
                    <LinkBreak size={13} weight="light" aria-hidden="true" />
                    <span>{words.unavailableLabel}</span>
                  </span>
                </span>
              </button>
            )
          }

          return (
            <button
              key={item.key}
              type="button"
              className="branch answer answer--next answer--external"
              data-external-target={item.targetKey}
              aria-label={item.name}
              title={item.hint}
              onClick={(event) => {
                triggerRef.current = event.currentTarget
                setPending(item)
              }}
            >
              <span className="branch-label">
                <span className="branch-title">{labelNode}</span>
              </span>
              <span className="external-portal-badge" aria-hidden="true">
                <ArrowSquareOut size={16} weight="light" aria-hidden="true" />
              </span>
            </button>
          )
        })}
      </div>

      <CrossTreeConfirmDialog
        open={pending !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !verifying) setPending(null)
        }}
        words={{
          title: words.confirmTitle,
          body: pending?.confirmBody ?? '',
          continueLabel: words.continueLabel,
          cancelLabel: words.cancelLabel,
        }}
        uiLang={uiLang}
        verifying={verifying}
        onConfirm={handleConfirm}
        onCloseAutoFocus={(event) => {
          const trigger = triggerRef.current
          if (trigger?.isConnected && !trigger.disabled) {
            event.preventDefault()
            trigger.focus()
          }
        }}
      />
    </>
  )
}

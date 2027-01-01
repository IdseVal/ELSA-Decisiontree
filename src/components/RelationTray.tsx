'use client'

import { ArrowSquareOut } from '@phosphor-icons/react/dist/ssr/ArrowSquareOut'
import { LinkBreak } from '@phosphor-icons/react/dist/ssr/LinkBreak'
import { useState } from 'react'
import type { ExternalThemePreview, NodeId, TreeId } from '../tree/types.ts'
import { crossTreeNodeHref, type TrailEntry } from '../url.ts'
import { Branch } from './Branch.tsx'
import { externalThemeVars, verifyExternalTarget, type ExternalTargetCheck } from './cross-tree.ts'

export interface LocalRelationItem {
  kind: 'local'
  key: string
  nodeId?: NodeId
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
  targetTreeTitleLang: string | undefined
  targetLanguages: readonly string[]
  targetDefaultLang: string
  themeColours: ExternalThemePreview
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
  onLocalSelect?: (nodeId: NodeId, href: string) => void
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
  onLocalSelect,
  onNavigate,
  verifyTarget = verifyExternalTarget,
}: RelationTrayProps) {
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null)
  const [unavailableKeys, setUnavailableKeys] = useState<ReadonlySet<string>>(() => new Set())

  const handleExternalClick = async (item: ExternalAvailableRelationItem): Promise<void> => {
    if (verifyingKey !== null) return
    setVerifyingKey(item.targetKey)
    try {
      const check = await verifyTarget(item.treeId, item.nodeId)
      if (!check.available) {
        setUnavailableKeys((prev) => {
          const next = new Set(prev)
          next.add(item.targetKey)
          return next
        })
        return
      }
      const href = crossTreeNodeHref({
        treeId: item.treeId,
        nodeId: item.nodeId,
        targetLanguages: check.languages,
        targetDefaultLang: check.defaultLanguage,
        currentLang,
        trail: nextTrail,
      })
      if (onNavigate) onNavigate(href)
      else window.location.assign(href)
    } finally {
      setVerifyingKey(null)
    }
  }

  return (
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
              onClick={
                onLocalSelect && item.nodeId
                  ? (event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
                      event.preventDefault()
                      onLocalSelect(item.nodeId!, item.href)
                    }
                  : undefined
              }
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

        const busy = verifyingKey === item.targetKey
        return (
          <button
            key={item.key}
            type="button"
            style={externalThemeVars(item.themeColours)}
            className="branch answer answer--next answer--external"
            data-external-target={item.targetKey}
            data-external-theme=""
            aria-label={item.name}
            aria-busy={busy || undefined}
            title={item.hint}
            disabled={verifyingKey !== null}
            onClick={() => {
              void handleExternalClick(item)
            }}
          >
            <span className="branch-label">
              <span className="branch-title">{labelNode}</span>
              <span className="external-tree-badge" data-external-tree-title="" lang={item.targetTreeTitleLang}>
                <span className="external-tree-badge-text">{item.targetTreeTitle}</span>
              </span>
            </span>
            <span className="external-portal-badge" aria-hidden="true">
              <ArrowSquareOut size={16} weight="light" aria-hidden="true" />
            </span>
          </button>
        )
      })}
    </div>
  )
}

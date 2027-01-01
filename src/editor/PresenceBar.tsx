'use client'

import { useMemo } from 'react'
import { useEditor } from './Editor.tsx'

interface CollaboratorPill {
  readonly accountId: string
  readonly name: string
  readonly initial: string
  readonly typing: boolean
}

function initialOf(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return '?'
  return [...trimmed][0]!.toUpperCase()
}

export function PresenceBar() {
  const { presence, connectionStatus, words } = useEditor()

  const collaborators = useMemo<CollaboratorPill[]>(() => {
    const byAccount = new Map<string, CollaboratorPill>()
    for (const entry of presence) {
      const existing = byAccount.get(entry.accountId)
      if (existing) {
        if (entry.typing && !existing.typing) {
          byAccount.set(entry.accountId, { ...existing, typing: true })
        }
      } else {
        byAccount.set(entry.accountId, {
          accountId: entry.accountId,
          name: entry.name,
          initial: initialOf(entry.name),
          typing: entry.typing,
        })
      }
    }
    return [...byAccount.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [presence])

  const showDegraded = connectionStatus === 'reconnecting' || connectionStatus === 'offline'
  if (collaborators.length === 0 && !showDegraded) return null

  const statusText =
    connectionStatus === 'reconnecting'
      ? (words.coeditingReconnecting ?? 'Reconnecting…')
      : (words.coeditingOffline ?? 'Offline')

  const activeLabel = (words.collaboratorsActive ?? '{count} editing').replace(
    '{count}',
    String(collaborators.length),
  )

  return (
    <div
      className="editor-presence-bar"
      data-editor-ui=""
      data-presence-bar=""
      data-coediting-status={connectionStatus}
      data-clamp=""
      aria-label={collaborators.length > 0 ? activeLabel : statusText}
    >
      {collaborators.map((peer) => {
        const template = peer.typing
          ? (words.collaboratorTyping ?? '{name} is typing…')
          : (words.collaboratorEditing ?? '{name} is editing')
        const title = template.replace('{name}', peer.name)
        return (
          <span
            key={peer.accountId}
            className="editor-presence-pill"
            data-presence-peer={peer.accountId}
            data-typing={peer.typing ? 'true' : undefined}
            title={title}
            data-clamp=""
          >
            <span className="editor-presence-avatar" aria-hidden="true">
              {peer.initial}
            </span>
            <span className="editor-presence-name" data-clamp="">
              {peer.name}
            </span>
            <span
              className={`editor-presence-dot${peer.typing ? ' editor-presence-dot--typing' : ''}`}
              aria-hidden="true"
            />
          </span>
        )
      })}
      {showDegraded && (
        <span
          className={`editor-presence-state editor-presence-state--${connectionStatus}`}
          data-coediting-badge={connectionStatus}
          data-clamp=""
        >
          {statusText}
        </span>
      )}
    </div>
  )
}

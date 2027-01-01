'use client'

import { useEditor } from './Editor.tsx'
import { normalizePresenceNodeId } from './realtime-client.ts'

export function FieldPresenceBadge({
  nodeId,
  keyPath,
  inline = false,
}: {
  nodeId: string
  keyPath: string
  inline?: boolean
}) {
  const { presenceAt, words } = useEditor()
  const entries = presenceAt(nodeId, keyPath)
  if (entries.length === 0) return null

  const seen = new Map<string, { name: string; typing: boolean }>()
  for (const entry of entries) {
    const prev = seen.get(entry.accountId)
    if (!prev || (entry.typing && !prev.typing)) {
      seen.set(entry.accountId, { name: entry.name, typing: entry.typing })
    }
  }
  const peers = [...seen.values()]
  const primary = peers.find((p) => p.typing) ?? peers[0]!
  const typing = peers.some((p) => p.typing)
  const displayName = peers.length > 1 ? `${primary.name} +${peers.length - 1}` : primary.name
  const template = typing
    ? (words.collaboratorTyping ?? '{name} is typing…')
    : (words.collaboratorEditing ?? '{name} is editing')
  const text = template.replace('{name}', displayName)
  const normalized = normalizePresenceNodeId(nodeId) ?? ''

  return (
    <span
      className={inline ? 'editor-field-presence editor-field-presence--inline' : 'editor-field-presence'}
      data-editor-ui=""
      data-field-presence={`${normalized} ${keyPath}`}
      data-typing={typing ? 'true' : undefined}
      aria-live="polite"
    >
      <span
        className={`editor-presence-dot${typing ? ' editor-presence-dot--typing' : ''}`}
        aria-hidden="true"
      />
      <span>{text}</span>
    </span>
  )
}

/**
 * In-process per-Tree real-time co-editing broker attached to admin `Store`
 * (docs/specs/realtime-coediting.md; ADR-307-realtime-coediting).
 */
import { randomUUID } from 'node:crypto'
import type { DraftNode, Manifest, Violation } from '../tree/types.ts'
import type { Account } from './accounts.ts'

export const CLIENT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/
export const MANIFEST_PRESENCE_NODE_ID = '__manifest__' as const
export const KEEPALIVE_MS = 25_000
export const PRESENCE_TTL_MS = 15_000
export const PRESENCE_SWEEP_MS = 5_000
export const RING_BUFFER_SIZE = 64
export const MAX_CONNECTIONS_PER_ACCOUNT_PER_TREE = 8
export const MAX_CONNECTIONS_PER_ACCOUNT_TOTAL = 32
export const MAX_PRESENCE_BODY_BYTES = 4_096

export type ClientId = string & { readonly __brand: 'ClientId' }
export type ManifestPresenceNodeId = typeof MANIFEST_PRESENCE_NODE_ID

export interface ActorSummary {
  readonly id: string
  readonly name: string
}

export interface PresenceEntry {
  readonly clientId: ClientId
  readonly accountId: string
  readonly name: string
  readonly nodeId: string | null
  readonly keyPath: string | null
  readonly typing: boolean
  readonly updatedAt: number
}

export interface DraftTreeSummary {
  readonly advisory: number
  readonly published: boolean
  readonly servable: boolean
}

export type DraftUpdateScope =
  | 'node-field'
  | 'node-op'
  | 'node-create'
  | 'node-delete'
  | 'manifest'
  | 'publish'
  | 'snapshot'

export type RevokeReason =
  | 'collaborator-removed'
  | 'account-deactivated'
  | 'session-ended'
  | 'tree-deleted'

export type CatchUpMode = 'up-to-date' | 'replayed' | 'snapshot-required'

export type RealtimeEvent =
  | {
      readonly type: 'connected'
      readonly treeId: string
      readonly clientId: ClientId
      readonly serverRevision: number
      readonly catchUp: CatchUpMode
      readonly presence: readonly PresenceEntry[]
    }
  | {
      readonly type: 'draft-updated'
      readonly treeId: string
      readonly revision: number
      readonly scope: DraftUpdateScope
      readonly actor: ActorSummary
      readonly originClientId: ClientId | null
      readonly changedNodeIds: readonly string[]
      readonly deletedNodeIds: readonly string[]
      readonly nodes: Readonly<Record<string, DraftNode>>
      readonly violationsByNode: Readonly<Record<string, readonly Violation[]>>
      readonly manifest?: Manifest
      readonly tree: DraftTreeSummary
      readonly structural: boolean
      readonly at: number
    }
  | {
      readonly type: 'presence'
      readonly treeId: string
      readonly presence: readonly PresenceEntry[]
    }
  | {
      readonly type: 'revoked'
      readonly treeId: string
      readonly reason: RevokeReason
    }

export interface DraftUpdateInput {
  readonly treeId: string
  readonly revision: number
  readonly scope: Exclude<DraftUpdateScope, 'snapshot'>
  readonly actor: ActorSummary
  readonly originClientId: ClientId | null
  readonly changedNodeIds: readonly string[]
  readonly deletedNodeIds: readonly string[]
  readonly nodes: Readonly<Record<string, DraftNode>>
  readonly violationsByNode: Readonly<Record<string, readonly Violation[]>>
  readonly manifest?: Manifest
  readonly tree: DraftTreeSummary
  readonly structural: boolean
}

export interface RealtimeSubscription {
  readonly clientId: ClientId
  readonly unsubscribe: () => void
}

export interface SubscribeOptions {
  readonly treeId: string
  readonly account: ActorSummary
  readonly tokenHash: string
  readonly clientId: ClientId
  readonly sinceRevision: number | null
  readonly currentRevision: number
  readonly buildSnapshot: () => Promise<Extract<RealtimeEvent, { type: 'draft-updated' }>>
  readonly send: (event: RealtimeEvent) => void
  readonly close: () => void
}

export interface RealtimeBroker {
  subscribe(options: SubscribeOptions): Promise<RealtimeSubscription>
  publishDraftUpdate(update: DraftUpdateInput): void
  updatePresence(
    treeId: string,
    account: ActorSummary,
    patch: { clientId: ClientId; nodeId: string | null; keyPath: string | null; typing: boolean },
  ): void
  removePresence(treeId: string, clientId: ClientId, accountId?: string): void
  revokeAccountOnTree(treeId: string, accountId: string, reason: RevokeReason): void
  revokeAccount(accountId: string, reason: RevokeReason, keepTokenHash?: string): void
  revokeSession(tokenHash: string, reason: RevokeReason): void
  revokeTree(treeId: string, reason: RevokeReason): void
  snapshotPresence(treeId: string): readonly PresenceEntry[]
  sweepExpiredPresence(): void
  dispose(): void
}

export class TooManyConnectionsError extends Error {
  constructor() {
    super('too-many-connections')
    this.name = 'TooManyConnectionsError'
  }
}

export function isTooManyConnectionsError(error: unknown): error is TooManyConnectionsError {
  return error instanceof Error && error.name === 'TooManyConnectionsError'
}

export function parseClientId(raw: unknown): ClientId | null {
  if (typeof raw !== 'string') return null
  return CLIENT_ID_PATTERN.test(raw) ? (raw as ClientId) : null
}

export function newClientId(): ClientId {
  return randomUUID() as ClientId
}

export function toActorSummary(account: Pick<Account, 'id' | 'name'>): ActorSummary {
  return { id: account.id, name: account.name }
}

const FORBIDDEN_ACCOUNT_KEYS = new Set(['email', 'passwordHash', 'tokenHash', 'cookie', 'active', 'administrator'])

function assertNoForbiddenKeys(record: object, context: string): void {
  for (const key of Object.keys(record)) {
    if (FORBIDDEN_ACCOUNT_KEYS.has(key)) {
      throw new Error(`Forbidden account key "${key}" in RealtimeEvent ${context}; use toActorSummary(account)`)
    }
  }
}

function assertEventPrivacy(event: RealtimeEvent): void {
  assertNoForbiddenKeys(event, event.type)
  switch (event.type) {
    case 'connected':
      for (const entry of event.presence) assertNoForbiddenKeys(entry, 'connected.presence')
      return
    case 'draft-updated':
      assertNoForbiddenKeys(event.actor, 'draft-updated.actor')
      return
    case 'presence':
      for (const entry of event.presence) assertNoForbiddenKeys(entry, 'presence.entry')
      return
    case 'revoked':
      return
    default: {
      const exhaustive: never = event
      throw new Error(`Unknown RealtimeEvent: ${String(exhaustive)}`)
    }
  }
}

export function encodeSseFrame(event: RealtimeEvent): string {
  assertEventPrivacy(event)
  const data = JSON.stringify(event)
  switch (event.type) {
    case 'connected':
      return `id: ${event.serverRevision}\nevent: connected\ndata: ${data}\n\n`
    case 'draft-updated':
      return `id: ${event.revision}\nevent: draft-updated\ndata: ${data}\n\n`
    case 'presence':
      return `event: presence\ndata: ${data}\n\n`
    case 'revoked':
      return `event: revoked\ndata: ${data}\n\n`
    default: {
      const exhaustive: never = event
      throw new Error(`Unknown RealtimeEvent: ${String(exhaustive)}`)
    }
  }
}

interface Subscriber {
  readonly treeId: string
  readonly clientId: ClientId
  readonly account: ActorSummary
  readonly tokenHash: string
  readonly connectedAt: number
  readonly send: (event: RealtimeEvent) => void
  readonly close: () => void
  initializing: boolean
  queued: Array<Extract<RealtimeEvent, { type: 'draft-updated' }>>
  closed: boolean
}

interface TreeChannel {
  readonly subscribers: Map<ClientId, Subscriber>
  readonly ring: Array<Extract<RealtimeEvent, { type: 'draft-updated' }>>
  readonly presence: Map<ClientId, PresenceEntry>
}

export function openRealtimeBroker(options?: { now?: () => number; sweepMs?: number }): RealtimeBroker {
  const now = options?.now ?? Date.now
  const sweepMs = options?.sweepMs ?? PRESENCE_SWEEP_MS
  const channels = new Map<string, TreeChannel>()
  let disposed = false

  function channelOf(treeId: string): TreeChannel {
    let channel = channels.get(treeId)
    if (!channel) {
      channel = { subscribers: new Map(), ring: [], presence: new Map() }
      channels.set(treeId, channel)
    }
    return channel
  }

  function safeSend(sub: Subscriber, event: RealtimeEvent): void {
    if (sub.closed) return
    try {
      sub.send(event)
    } catch {
      sub.closed = true
    }
  }

  function safeClose(sub: Subscriber): void {
    if (sub.closed) return
    sub.closed = true
    try {
      sub.close()
    } catch {
      return
    }
  }

  function sortedPresence(channel: TreeChannel): readonly PresenceEntry[] {
    return [...channel.presence.values()].sort((a, b) => a.clientId.localeCompare(b.clientId))
  }

  function broadcastPresence(treeId: string, channel: TreeChannel, excludeClientId?: ClientId): void {
    const event: RealtimeEvent = { type: 'presence', treeId, presence: sortedPresence(channel) }
    for (const sub of channel.subscribers.values()) {
      if (sub.initializing || sub.closed || sub.clientId === excludeClientId) continue
      safeSend(sub, event)
    }
  }

  function sweepChannel(treeId: string, channel: TreeChannel, notify: boolean): boolean {
    const cutoff = now() - PRESENCE_TTL_MS
    let removed = false
    for (const [clientId, entry] of channel.presence) {
      if (entry.updatedAt < cutoff) {
        channel.presence.delete(clientId)
        removed = true
      }
    }
    if (removed && notify) broadcastPresence(treeId, channel)
    return removed
  }

  function countAccountConnections(accountId: string): number {
    let total = 0
    for (const channel of channels.values()) {
      for (const sub of channel.subscribers.values()) {
        if (!sub.closed && sub.account.id === accountId) total += 1
      }
    }
    return total
  }

  function evictOldestOnTree(treeId: string, channel: TreeChannel, accountId: string): void {
    let oldest: Subscriber | null = null
    for (const sub of channel.subscribers.values()) {
      if (sub.closed || sub.account.id !== accountId) continue
      if (oldest === null || sub.connectedAt < oldest.connectedAt) oldest = sub
    }
    if (!oldest) return
    channel.subscribers.delete(oldest.clientId)
    channel.presence.delete(oldest.clientId)
    safeClose(oldest)
    broadcastPresence(treeId, channel)
  }

  function detachSubscriber(treeId: string, sub: Subscriber): void {
    const channel = channels.get(treeId)
    if (!channel) return
    if (channel.subscribers.get(sub.clientId) === sub) {
      channel.subscribers.delete(sub.clientId)
    }
    sub.closed = true
    const hadPresence = channel.presence.delete(sub.clientId)
    if (hadPresence) broadcastPresence(treeId, channel)
  }

  const sweepTimer = setInterval(() => {
    if (!disposed) sweepExpiredPresence()
  }, sweepMs)
  sweepTimer.unref?.()

  function sweepExpiredPresence(): void {
    for (const [treeId, channel] of channels) {
      sweepChannel(treeId, channel, true)
    }
  }

  return {
    async subscribe(opts) {
      const { treeId, sinceRevision, currentRevision, buildSnapshot, send, close } = opts
      if (disposed) {
        try {
          close()
        } catch {
          return { clientId: opts.clientId, unsubscribe: () => {} }
        }
        return { clientId: opts.clientId, unsubscribe: () => {} }
      }
      const actor = toActorSummary(opts.account)
      const channel = channelOf(treeId)

      const existing = channel.subscribers.get(opts.clientId)
      const clientId = existing && existing.account.id !== actor.id ? newClientId() : opts.clientId
      if (existing && existing.account.id === actor.id) {
        channel.subscribers.delete(clientId)
        safeClose(existing)
      }

      const perTreeCount = [...channel.subscribers.values()].filter(
        (sub) => !sub.closed && sub.account.id === actor.id,
      ).length
      if (perTreeCount >= MAX_CONNECTIONS_PER_ACCOUNT_PER_TREE) {
        evictOldestOnTree(treeId, channel, actor.id)
      }

      if (countAccountConnections(actor.id) >= MAX_CONNECTIONS_PER_ACCOUNT_TOTAL) {
        throw new TooManyConnectionsError()
      }

      sweepChannel(treeId, channel, false)

      const sub: Subscriber = {
        treeId,
        clientId,
        account: actor,
        tokenHash: opts.tokenHash,
        connectedAt: now(),
        send,
        close,
        initializing: true,
        queued: [],
        closed: false,
      }
      channel.subscribers.set(clientId, sub)

      let catchUp: CatchUpMode = 'up-to-date'
      let replayEvents: Array<Extract<RealtimeEvent, { type: 'draft-updated' }>> = []
      let snapshotEvent: Extract<RealtimeEvent, { type: 'draft-updated' }> | null = null

      if (sinceRevision !== null && sinceRevision < currentRevision) {
        const neededStart = sinceRevision + 1
        const ring = channel.ring
        const contiguous =
          ring.length > 0 &&
          ring[0]!.revision <= neededStart &&
          ring[ring.length - 1]!.revision >= currentRevision
        if (contiguous) {
          const slice = ring.filter((ev) => ev.revision >= neededStart && ev.revision <= currentRevision)
          const expectedCount = currentRevision - sinceRevision
          const strictlySequential =
            slice.length === expectedCount &&
            slice.every((ev, idx) => ev.revision === neededStart + idx)
          if (strictlySequential) {
            catchUp = 'replayed'
            replayEvents = slice
          } else {
            catchUp = 'snapshot-required'
          }
        } else {
          catchUp = 'snapshot-required'
        }
      }

      if (catchUp === 'snapshot-required') {
        try {
          snapshotEvent = await buildSnapshot()
        } catch (error) {
          detachSubscriber(treeId, sub)
          throw error
        }
      }

      if (disposed || sub.closed) {
        safeClose(sub)
        detachSubscriber(treeId, sub)
        return { clientId, unsubscribe: () => detachSubscriber(treeId, sub) }
      }

      const initialPresence = sortedPresence(channel)
      const serverRevision = snapshotEvent ? Math.max(currentRevision, snapshotEvent.revision) : currentRevision

      safeSend(sub, {
        type: 'connected',
        treeId,
        clientId,
        serverRevision,
        catchUp,
        presence: initialPresence,
      })

      let lastSentRev = sinceRevision ?? serverRevision
      if (catchUp === 'replayed') {
        for (const ev of replayEvents) {
          safeSend(sub, ev)
          lastSentRev = Math.max(lastSentRev, ev.revision)
        }
      } else if (catchUp === 'snapshot-required' && snapshotEvent) {
        safeSend(sub, snapshotEvent)
        lastSentRev = Math.max(lastSentRev, snapshotEvent.revision)
      }

      for (const queuedEvent of sub.queued) {
        if (queuedEvent.revision > lastSentRev) {
          safeSend(sub, queuedEvent)
          lastSentRev = queuedEvent.revision
        }
      }
      sub.queued = []
      sub.initializing = false

      if (!sub.closed) {
        channel.presence.set(clientId, {
          clientId,
          accountId: actor.id,
          name: actor.name,
          nodeId: null,
          keyPath: null,
          typing: false,
          updatedAt: now(),
        })
        broadcastPresence(treeId, channel, clientId)
      }

      return {
        clientId,
        unsubscribe: () => detachSubscriber(treeId, sub),
      }
    },

    publishDraftUpdate(update) {
      const channel = channelOf(update.treeId)
      const event: Extract<RealtimeEvent, { type: 'draft-updated' }> = {
        type: 'draft-updated',
        treeId: update.treeId,
        revision: update.revision,
        scope: update.scope,
        actor: toActorSummary(update.actor),
        originClientId: update.originClientId,
        changedNodeIds: update.changedNodeIds,
        deletedNodeIds: update.deletedNodeIds,
        nodes: update.nodes,
        violationsByNode: update.violationsByNode,
        ...(update.manifest === undefined ? {} : { manifest: update.manifest }),
        tree: update.tree,
        structural: update.structural,
        at: now(),
      }

      const last = channel.ring[channel.ring.length - 1]
      if (!last || event.revision > last.revision) {
        channel.ring.push(event)
        if (channel.ring.length > RING_BUFFER_SIZE) {
          channel.ring.splice(0, channel.ring.length - RING_BUFFER_SIZE)
        }
      }

      for (const sub of channel.subscribers.values()) {
        if (sub.closed) continue
        if (sub.initializing) sub.queued.push(event)
        else safeSend(sub, event)
      }
    },

    updatePresence(treeId, account, patch) {
      const channel = channelOf(treeId)
      const actor = toActorSummary(account)
      const prev = channel.presence.get(patch.clientId)
      if (prev && prev.accountId !== actor.id) return
      const existingSub = channel.subscribers.get(patch.clientId)
      if (existingSub && existingSub.account.id !== actor.id) return
      const next: PresenceEntry = {
        clientId: patch.clientId,
        accountId: actor.id,
        name: actor.name,
        nodeId: patch.nodeId,
        keyPath: patch.keyPath,
        typing: patch.typing,
        updatedAt: now(),
      }
      channel.presence.set(patch.clientId, next)

      const changed =
        prev === undefined ||
        prev.accountId !== next.accountId ||
        prev.name !== next.name ||
        prev.nodeId !== next.nodeId ||
        prev.keyPath !== next.keyPath ||
        prev.typing !== next.typing
      if (changed) broadcastPresence(treeId, channel)
    },

    removePresence(treeId, clientId, accountId) {
      const channel = channels.get(treeId)
      if (!channel) return
      const existing = channel.presence.get(clientId)
      if (!existing) return
      if (accountId !== undefined && existing.accountId !== accountId) return
      if (channel.presence.delete(clientId)) broadcastPresence(treeId, channel)
    },

    revokeAccountOnTree(treeId, accountId, reason) {
      const channel = channels.get(treeId)
      if (!channel) return
      const evicted: Subscriber[] = []
      for (const sub of channel.subscribers.values()) {
        if (sub.account.id === accountId) evicted.push(sub)
      }
      for (const sub of evicted) {
        channel.subscribers.delete(sub.clientId)
        safeSend(sub, { type: 'revoked', treeId, reason })
        safeClose(sub)
      }
      let presenceChanged = false
      for (const [clientId, entry] of channel.presence) {
        if (entry.accountId === accountId) {
          channel.presence.delete(clientId)
          presenceChanged = true
        }
      }
      if (presenceChanged) broadcastPresence(treeId, channel)
    },

    revokeAccount(accountId, reason, keepTokenHash) {
      for (const [treeId, channel] of channels) {
        const evicted: Subscriber[] = []
        for (const sub of channel.subscribers.values()) {
          if (sub.account.id !== accountId) continue
          if (keepTokenHash !== undefined && sub.tokenHash === keepTokenHash) continue
          evicted.push(sub)
        }
        const evictedClientIds = new Set<ClientId>()
        for (const sub of evicted) {
          evictedClientIds.add(sub.clientId)
          channel.subscribers.delete(sub.clientId)
          safeSend(sub, { type: 'revoked', treeId, reason })
          safeClose(sub)
        }
        let presenceChanged = false
        for (const [clientId, entry] of channel.presence) {
          if (entry.accountId !== accountId) continue
          if (keepTokenHash === undefined || evictedClientIds.has(clientId)) {
            channel.presence.delete(clientId)
            presenceChanged = true
          }
        }
        if (presenceChanged) broadcastPresence(treeId, channel)
      }
    },

    revokeSession(tokenHash, reason) {
      for (const [treeId, channel] of channels) {
        const evicted: Subscriber[] = []
        for (const sub of channel.subscribers.values()) {
          if (sub.tokenHash === tokenHash) evicted.push(sub)
        }
        let presenceChanged = false
        for (const sub of evicted) {
          channel.subscribers.delete(sub.clientId)
          safeSend(sub, { type: 'revoked', treeId, reason })
          safeClose(sub)
          if (channel.presence.delete(sub.clientId)) presenceChanged = true
        }
        if (presenceChanged) broadcastPresence(treeId, channel)
      }
    },

    revokeTree(treeId, reason) {
      const channel = channels.get(treeId)
      if (!channel) return
      const subscribers = [...channel.subscribers.values()]
      channels.delete(treeId)
      for (const sub of subscribers) {
        safeSend(sub, { type: 'revoked', treeId, reason })
        safeClose(sub)
      }
    },

    snapshotPresence(treeId) {
      const channel = channels.get(treeId)
      if (!channel) return []
      sweepChannel(treeId, channel, false)
      return sortedPresence(channel)
    },

    sweepExpiredPresence,

    dispose() {
      disposed = true
      clearInterval(sweepTimer)
      for (const channel of channels.values()) {
        for (const sub of channel.subscribers.values()) safeClose(sub)
      }
      channels.clear()
    },
  }
}

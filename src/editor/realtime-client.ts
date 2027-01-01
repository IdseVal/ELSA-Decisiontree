/**
 * Browser-side SSE connection manager, exponential backoff, auth error probe,
 * and throttled presence emitter for V2.1 Editor co-editing
 * (docs/specs/realtime-coediting.md Section 4.1).
 */
import type {
  ClientId,
  ManifestPresenceNodeId,
  RealtimeEvent,
  RevokeReason,
} from '../store/realtime.ts'
import { leavePresence, probeTreeAccess, sendPresence, type PresenceRequest } from './writes.ts'

export const MANIFEST_PRESENCE_NODE_ID: ManifestPresenceNodeId = '__manifest__'
export const RECONNECT_LADDER_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000] as const
export const PRESENCE_THROTTLE_MS = 400
export const TYPING_IDLE_MS = 2_500
export const PRESENCE_HEARTBEAT_MS = 7_500

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'revoked' | 'offline'

export interface EventSourceLike {
  addEventListener(type: string, listener: (event: MessageEvent) => void): void
  onerror: ((event: Event) => void) | null
  close(): void
}

export type EventSourceFactory = (url: string) => EventSourceLike

export interface RealtimeClientOptions {
  readonly treeId: string
  readonly clientId: ClientId
  readonly getSeenRevision: () => number
  readonly onEvent: (event: RealtimeEvent) => void
  readonly onStatus: (status: ConnectionStatus) => void
  readonly onAuthRequired: () => void
  readonly onRevoked: (reason: RevokeReason | string) => void
  readonly createEventSource?: EventSourceFactory
  readonly postPresence?: (treeId: string, payload: PresenceRequest) => Promise<number>
  readonly sendLeave?: (treeId: string, clientId: ClientId) => void
  readonly probeAccess?: (treeId: string) => Promise<number>
  readonly random?: () => number
}

export function createClientId(): ClientId {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID() as ClientId
  }
  const part = `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`
  return `c-${part.replace(/[^a-zA-Z0-9_-]/g, '')}` as ClientId
}

export function normalizePresenceNodeId(nodeId: string | null): string | null {
  if (nodeId === null) return null
  return nodeId === '' ? MANIFEST_PRESENCE_NODE_ID : nodeId
}

interface DesiredPresence {
  readonly nodeId: string | null
  readonly keyPath: string | null
  readonly typing: boolean
}

export class RealtimeClient {
  private readonly options: RealtimeClientOptions
  private readonly createEventSource: EventSourceFactory | null
  private readonly postPresence: (treeId: string, payload: PresenceRequest) => Promise<number>
  private readonly sendLeave: (treeId: string, clientId: ClientId) => void
  private readonly probeAccess: (treeId: string) => Promise<number>
  private readonly random: () => number

  private source: EventSourceLike | null = null
  private status: ConnectionStatus = 'connecting'
  private stopped = false
  private started = false
  private everConnected = false
  private attempt = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private typingThrottleTimer: ReturnType<typeof setTimeout> | null = null
  private typingIdleTimer: ReturnType<typeof setTimeout> | null = null
  private lastTypingSentAt = 0
  private lastSent: DesiredPresence | null = null
  private desired: DesiredPresence = { nodeId: null, keyPath: null, typing: false }

  constructor(options: RealtimeClientOptions) {
    this.options = options
    this.createEventSource =
      options.createEventSource ??
      (typeof EventSource !== 'undefined'
        ? (url: string) => new EventSource(url, { withCredentials: true })
        : null)
    this.postPresence = options.postPresence ?? sendPresence
    this.sendLeave = options.sendLeave ?? leavePresence
    this.probeAccess = options.probeAccess ?? probeTreeAccess
    this.random = options.random ?? Math.random
  }

  start(): void {
    if (this.started || this.stopped || !this.createEventSource) return
    this.started = true
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', this.handlePageHide)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange)
    }
    this.open()
  }

  reconnectNow(): void {
    if (this.stopped || !this.createEventSource) return
    if (!this.started) {
      this.start()
      return
    }
    this.clearReconnectTimer()
    this.attempt = 0
    this.open()
  }

  reportFocus(nodeId: string | null, keyPath: string | null): void {
    if (!this.started || this.stopped) return
    const normalized = normalizePresenceNodeId(nodeId)
    this.clearTypingTimers()
    this.desired = {
      nodeId: normalized,
      keyPath: normalized === null ? null : keyPath,
      typing: false,
    }
    if (this.status === 'connected') this.flushPresenceNow()
  }

  reportTyping(nodeId: string, keyPath: string): void {
    if (!this.started || this.stopped) return
    const normalized = normalizePresenceNodeId(nodeId)
    if (normalized === null) return

    this.desired = { nodeId: normalized, keyPath, typing: true }

    if (this.typingIdleTimer !== null) clearTimeout(this.typingIdleTimer)
    this.typingIdleTimer = setTimeout(() => {
      this.typingIdleTimer = null
      if (this.stopped) return
      if (this.desired.nodeId === normalized && this.desired.keyPath === keyPath && this.desired.typing) {
        this.desired = { nodeId: normalized, keyPath, typing: false }
        if (this.status === 'connected') this.flushPresenceNow()
      }
    }, TYPING_IDLE_MS)

    if (this.status !== 'connected') return

    const sameFieldTyping =
      this.lastSent !== null &&
      this.lastSent.nodeId === normalized &&
      this.lastSent.keyPath === keyPath &&
      this.lastSent.typing
    const elapsed = Date.now() - this.lastTypingSentAt

    if (!sameFieldTyping || elapsed >= PRESENCE_THROTTLE_MS) {
      this.clearThrottleTimer()
      this.lastTypingSentAt = Date.now()
      this.flushPresenceNow()
    } else if (this.typingThrottleTimer === null) {
      this.typingThrottleTimer = setTimeout(() => {
        this.typingThrottleTimer = null
        if (this.stopped || this.status !== 'connected') return
        this.lastTypingSentAt = Date.now()
        this.flushPresenceNow()
      }, PRESENCE_THROTTLE_MS - elapsed)
    }
  }

  stop(): void {
    if (this.stopped) return
    this.stopped = true
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.handlePageHide)
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange)
    }
    this.clearReconnectTimer()
    this.clearHeartbeat()
    this.clearTypingTimers()
    this.closeSource()
    if (this.everConnected && this.status !== 'revoked' && this.status !== 'offline') {
      this.sendLeave(this.options.treeId, this.options.clientId)
    }
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.status === next) return
    this.status = next
    this.options.onStatus(next)
  }

  private open(): void {
    if (this.stopped || !this.createEventSource) return
    this.closeSource()
    this.clearHeartbeat()
    if (this.status !== 'reconnecting') this.setStatus('connecting')

    const since = this.options.getSeenRevision()
    const url =
      `/admin/api/trees/${encodeURIComponent(this.options.treeId)}/events` +
      `?clientId=${encodeURIComponent(this.options.clientId)}` +
      `&since=${encodeURIComponent(String(since))}`

    const source = this.createEventSource(url)
    this.source = source

    const parse = (event: MessageEvent): RealtimeEvent | null => {
      try {
        return JSON.parse(String(event.data)) as RealtimeEvent
      } catch {
        return null
      }
    }

    source.addEventListener('connected', (raw) => {
      if (this.stopped || this.source !== source) return
      const event = parse(raw)
      if (!event || event.type !== 'connected') return
      this.attempt = 0
      this.everConnected = true
      this.setStatus('connected')
      this.startHeartbeat()
      this.options.onEvent(event)
      if (this.desired.nodeId !== null) {
        this.flushPresenceNow()
      } else {
        this.lastSent = { nodeId: null, keyPath: null, typing: false }
      }
    })

    source.addEventListener('draft-updated', (raw) => {
      if (this.stopped || this.source !== source) return
      const event = parse(raw)
      if (event && event.type === 'draft-updated') this.options.onEvent(event)
    })

    source.addEventListener('presence', (raw) => {
      if (this.stopped || this.source !== source) return
      const event = parse(raw)
      if (event && event.type === 'presence') this.options.onEvent(event)
    })

    source.addEventListener('revoked', (raw) => {
      if (this.stopped || this.source !== source) return
      const event = parse(raw)
      if (!event || event.type !== 'revoked') return
      this.closeSource()
      this.clearHeartbeat()
      this.clearReconnectTimer()
      this.clearTypingTimers()
      this.options.onEvent(event)
      if (event.reason === 'session-ended') {
        this.setStatus('offline')
        this.options.onAuthRequired()
      } else {
        this.setStatus('revoked')
        this.options.onRevoked(event.reason)
      }
    })

    source.onerror = () => {
      if (this.stopped || this.source !== source) return
      this.closeSource()
      this.clearHeartbeat()
      this.setStatus('reconnecting')
      void this.disambiguateAndRetry()
    }
  }

  private async disambiguateAndRetry(): Promise<void> {
    const status = await this.probeAccess(this.options.treeId)
    if (this.stopped) return
    if (status === 401) {
      this.setStatus('offline')
      this.options.onAuthRequired()
      return
    }
    if (status === 403 || status === 404 || status === 409) {
      this.setStatus('revoked')
      this.options.onRevoked(status === 404 ? 'tree-deleted' : 'collaborator-removed')
      return
    }
    const base = RECONNECT_LADDER_MS[Math.min(this.attempt, RECONNECT_LADDER_MS.length - 1)]!
    this.attempt += 1
    const jittered = Math.round(base * (0.8 + this.random() * 0.4))
    this.clearReconnectTimer()
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.open()
    }, jittered)
  }

  private flushPresenceNow(): void {
    const current = this.desired
    this.lastSent = current
    void this.postPresence(this.options.treeId, {
      clientId: this.options.clientId,
      nodeId: current.nodeId,
      keyPath: current.keyPath,
      typing: current.typing,
    })
  }

  private startHeartbeat(): void {
    this.clearHeartbeat()
    this.heartbeatTimer = setInterval(() => {
      if (this.stopped || this.status !== 'connected') return
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      this.flushPresenceNow()
    }, PRESENCE_HEARTBEAT_MS)
  }

  private readonly handlePageHide = (): void => {
    if (this.stopped || !this.everConnected) return
    if (this.status === 'revoked' || this.status === 'offline') return
    this.sendLeave(this.options.treeId, this.options.clientId)
  }

  private readonly handleVisibilityChange = (): void => {
    if (this.stopped || this.status !== 'connected') return
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.flushPresenceNow()
    }
  }

  private closeSource(): void {
    if (this.source) {
      const current = this.source
      this.source = null
      current.onerror = null
      current.close()
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  private clearThrottleTimer(): void {
    if (this.typingThrottleTimer !== null) {
      clearTimeout(this.typingThrottleTimer)
      this.typingThrottleTimer = null
    }
  }

  private clearTypingTimers(): void {
    this.clearThrottleTimer()
    if (this.typingIdleTimer !== null) {
      clearTimeout(this.typingIdleTimer)
      this.typingIdleTimer = null
    }
  }
}

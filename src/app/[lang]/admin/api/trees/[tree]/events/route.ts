import { authenticated, json, refuse } from '../../../../../../../admin/authenticated.ts'
import { answered } from '../../../../../../../admin/requests.ts'
import { store } from '../../../../../../../config.ts'
import { isStoreError } from '../../../../../../../store/errors.ts'
import {
  encodeSseFrame,
  isTooManyConnectionsError,
  KEEPALIVE_MS,
  newClientId,
  parseClientId,
  toActorSummary,
  type RealtimeEvent,
  type RealtimeSubscription,
  type RevokeReason,
} from '../../../../../../../store/realtime.ts'
import type { DraftNode, Violation } from '../../../../../../../tree/types.ts'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const ENCODER = new TextEncoder()
const PING_FRAME = ENCODER.encode(': ping\n\n')
const SHUTTING_DOWN = Symbol.for('elsa.shuttingDown')

function isShuttingDown(): boolean {
  return (globalThis as Record<symbol, unknown>)[SHUTTING_DOWN] === true
}

function shutdownAbortError(): Error {
  const error = new Error('Server shutting down')
  error.name = 'AbortError'
  return error
}

const SSE_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, no-transform',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Accel-Buffering': 'no',
  'X-Content-Type-Options': 'nosniff',
}

function parseRevision(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw.trim())) return null
  const value = Number(raw.trim())
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tree: string }> },
): Promise<Response> {
  const session = await authenticated(request)
  if (session instanceof Response) return session
  const { tree } = await params
  const url = new URL(request.url)

  const rawClientId = url.searchParams.get('clientId')
  const clientId = rawClientId === null ? newClientId() : parseClientId(rawClientId)
  if (!clientId) return refuse(422, 'malformed', 'clientId')

  const sinceRevision =
    parseRevision(request.headers.get('last-event-id')) ??
    parseRevision(url.searchParams.get('since'))

  return answered(async () => {
    const s = await store()
    s.drafts.permitted(session.account, tree, 'edit')
    const currentRevision = s.drafts.entry(session.account, tree).meta.revision

    let controller: ReadableStreamDefaultController<Uint8Array> | null = null
    const pending: Uint8Array[] = []
    let cleaned = false
    let subscription: RealtimeSubscription | null = null
    let keepaliveTimer: ReturnType<typeof setInterval> | null = null

    const enqueue = (chunk: Uint8Array): void => {
      if (cleaned) return
      if (!controller) {
        pending.push(chunk)
        return
      }
      try {
        controller.enqueue(chunk)
      } catch {
        cleanup()
      }
    }

    const cleanup = (): void => {
      if (cleaned) return
      cleaned = true
      if (keepaliveTimer !== null) {
        clearInterval(keepaliveTimer)
        keepaliveTimer = null
      }
      request.signal.removeEventListener('abort', cleanup)
      const sub = subscription
      subscription = null
      sub?.unsubscribe()
      if (controller) {
        const active = controller
        controller = null
        try {
          // On SIGTERM/SIGINT, erroring with AbortError triggers Next.js pipeToNodeResponse's
          // silent res.destroy() path so HTTP/1.1 keep-alive sockets release immediately.
          if (isShuttingDown()) active.error(shutdownAbortError())
          else active.close()
        } catch {
          return
        }
      }
    }

    const sendEvent = (event: RealtimeEvent): void => {
      enqueue(ENCODER.encode(encodeSseFrame(event)))
    }

    const buildSnapshot = async (): Promise<Extract<RealtimeEvent, { type: 'draft-updated' }>> => {
      const draft = s.drafts.draft(session.account, tree)
      const entry = s.drafts.entry(session.account, tree)
      const nodes: Record<string, DraftNode> = {}
      for (const nodeId of draft.nodeIds()) {
        const loaded = await draft.getNode(nodeId)
        if (loaded) nodes[nodeId] = loaded
      }
      const violationsByNode: Record<string, Violation[]> = {}
      for (const violation of draft.advisory) {
        ;(violationsByNode[violation.file] ??= []).push(violation)
      }
      const updater = s.accounts.get(entry.meta.updatedBy)
      const actor = updater ? toActorSummary(updater) : { id: entry.meta.updatedBy, name: '' }
      return {
        type: 'draft-updated',
        treeId: tree,
        revision: entry.meta.revision,
        scope: 'snapshot',
        actor,
        originClientId: null,
        changedNodeIds: Object.keys(nodes),
        deletedNodeIds: [],
        nodes,
        violationsByNode,
        manifest: draft.manifest,
        tree: {
          advisory: draft.advisory.length,
          published: entry.published,
          servable: entry.servable,
        },
        structural: true,
        at: Date.now(),
      }
    }

    try {
      subscription = await s.realtime.subscribe({
        treeId: tree,
        account: toActorSummary(session.account),
        tokenHash: session.tokenHash,
        clientId,
        sinceRevision,
        currentRevision,
        buildSnapshot,
        send: sendEvent,
        close: cleanup,
      })
    } catch (error) {
      if (isTooManyConnectionsError(error)) {
        return json({ error: 'too-many-connections' }, 429, { 'Retry-After': '5' })
      }
      throw error
    }

    if (cleaned || request.signal.aborted) {
      cleanup()
    } else {
      request.signal.addEventListener('abort', cleanup, { once: true })
      keepaliveTimer = setInterval(() => {
        if (cleaned) return
        if (!s.sessions.isLive(session.tokenHash)) {
          sendEvent({ type: 'revoked', treeId: tree, reason: 'session-ended' })
          cleanup()
          return
        }
        const liveAccount = s.accounts.get(session.account.id)
        if (!liveAccount || !liveAccount.active) {
          sendEvent({ type: 'revoked', treeId: tree, reason: 'account-deactivated' })
          cleanup()
          return
        }
        try {
          s.drafts.permitted(liveAccount, tree, 'edit')
        } catch (error) {
          const reason: RevokeReason =
            isStoreError(error) && error.status === 404 ? 'tree-deleted' : 'collaborator-removed'
          sendEvent({ type: 'revoked', treeId: tree, reason })
          cleanup()
          return
        }
        enqueue(PING_FRAME)
      }, KEEPALIVE_MS)
      keepaliveTimer.unref?.()
    }

    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c
        for (const chunk of pending.splice(0)) {
          try {
            c.enqueue(chunk)
          } catch {
            cleanup()
            return
          }
        }
        if (cleaned) {
          controller = null
          try {
            if (isShuttingDown()) c.error(shutdownAbortError())
            else c.close()
          } catch {
            return
          }
        }
      },
      cancel() {
        cleanup()
      },
    })

    return new Response(stream, { status: 200, headers: SSE_HEADERS })
  })
}

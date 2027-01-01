'use client'

/**
 * The editor's provider (docs/specs/application.md 29, 34.4; ADR-133-autosave): wraps the
 * editor page, holds the write queue, the Nodes as the last responses left them, the
 * to-do lists and refusals per field, the indicator's state and the session Sheet, and
 * hands the fields what they need through React context. It is the one place the page
 * decides what the creator sees of a write.
 *
 * `SaveIndicator` is the `role="status"` region of the chrome bar (29.3): saving, saved with
 * the time for five seconds, or not saved with the reason -- a refusal's message, the retry
 * ladder with its button, an uneditable Tree -- and after the state word the message of
 * the field being edited,
 * and `changedElsewhere` for five seconds after a collaborator's value arrived (29.7).
 *
 * **[#141]** It also holds which explainer's Sheet is open, of which Node (32.2): the `mark`
 * button and a click on a marked term open it, from wherever on the page the description is.
 *
 * **[#176]** And the request to open the to-do bubble, which the panel's refused publish makes
 * (33.3): the two are Sheets of their own at the top right, and only this provider holds both.
 *
 * **[#234]** It fills the `SlideGate` from its queue, so that a slide's navigation waits for the
 * autosave and a slide never starts while the queue retries a failed write (42.8); and a render
 * of the page newer than every revision it has seen -- the draft read again after a history step
 * -- replaces its Nodes, and the fields repaint by 29.7's rule.
 *
 * Imports of `src/`: types, and **[#234]** `components/slide-gate.ts` (34.4).
 */
import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LiveBubbleShapeContext } from '../components/bubble-shape-context.ts'
import { SlideGate } from '../components/slide-gate.ts'
import type { ClientId, PresenceEntry, RealtimeEvent } from '../store/realtime.ts'
import type { BubbleShapeConfig, DraftNode, LocalisedText, Manifest, StartPage, Violation } from '../tree/types.ts'
import { fieldValues, keyOf } from './fields.ts'
import { ExplainerSheet } from './ExplainerSheet.tsx'
import { LoginForm, type LoginWords } from './LoginForm.tsx'
import type { EditorWords } from './mode.ts'
import { WriteQueue, type QueueState, type Write } from './queue.ts'
import {
  createClientId,
  normalizePresenceNodeId,
  RealtimeClient,
  type ConnectionStatus,
} from './realtime-client.ts'
import {
  clearActiveClientId,
  sendChange,
  setActiveClientId,
  type Answer,
  type Change,
  type WriteResponse,
} from './writes.ts'

/** How long the saved time, an accent outline and `changedElsewhere` stay (29.3, 29.7). */
const SHOWN_MS = 5_000

/** What the fields reach through context. */
export interface EditorApi {
  /** The Tree the page edits: the upload route and the admin image route name it (22.6). */
  treeId: string
  lang: string
  words: EditorWords
  /** After a 403, 404 or 409: every region read-only (29.4). */
  readOnly: boolean
  /** Every Node of the page as the last response left it, by id. */
  nodes: Record<string, DraftNode>
  /** Steps once per response: what a field's repaint effect keys on (29.7). */
  version: number
  /** The violations at one field: the Node's advisory list and the field's refusal, if any (28.4, 29.4). */
  violationsAt(nodeId: string, keyPath: string): Violation[]
  /** Whether a collaborator's value arrived at this field within the last five seconds (29.7). */
  changedAt(nodeId: string, keyPath: string): boolean
  /** The field to focus after an operation created it (28.1): `keyOf(node, path)`. */
  focusKey: string | null
  write(nodeId: string, keyPath: string, value: string): void
  writeNow(nodeId: string, keyPath: string, value: unknown, then?: (answer: Answer) => void): void
  flush(nodeId: string, keyPath: string): void
  /**
   * An operation of 22.2, written at once; `focusKey` names the field to focus once the page
   * has re-rendered. **[#139]** `then` hears the answer -- a 2xx as applied, a refusal -- so a
   * structure control can navigate to the Node it made or show why it was refused (30), and a
   * removed Image's file is deleted only once its entry is gone (31.4).
   */
  operate(nodeId: string, change: Change, focusKey?: string, then?: (answer: Answer) => void): void
  hasWrite(nodeId: string, keyPath: string): boolean
  /**
   * **[#205]** Writes every field value waiting out its 600 ms at once and resolves when the queue
   * next holds nothing not yet accepted: what the preview button waits on before it leaves (40.6).
   */
  settle(): Promise<void>
  settleOrFail(): Promise<boolean>
  isRetrying: boolean
  /** The field being edited, whose message the indicator shows (28.4); null clears the focus, not the last edited. */
  setCurrent(field: { nodeId: string; keyPath: string } | null): void
  /** A blocking rule caught before sending -- V-HTML -- shown as a refusal at the field (28.5). */
  refuseLocally(nodeId: string, keyPath: string, violation: Violation): void
  /** **[#140]** What the upload route refused, said in the indicator (31.6); null clears it. */
  refusePicture(message: string | null): void
  /** Opens the explainer Sheet of the explainer `id` of the Node `nodeId` (32.2). */
  openExplainer(nodeId: string, id: string): void
  /** **[#142]** The Tree's state as the page's load and the last response left it: what the panel's button says (33.1). */
  tree: TreeState
  /** **[#142]** The panel's own answers -- publish, unpublish, a re-read -- which no write response carries. */
  setTree(change: Partial<TreeState>): void
  bubbleShape: BubbleShapeConfig | undefined
  setBubbleShape(shape: BubbleShapeConfig | undefined): void
  manifest: Manifest | undefined
  presence: readonly PresenceEntry[]
  presenceAt(nodeId: string, keyPath?: string): readonly PresenceEntry[]
  connectionStatus: ConnectionStatus
  reportTyping(nodeId: string, keyPath: string): void
  draggingNodeId: string | null
  setDraggingNode(nodeId: string | null): void
  structuralVersion: number
  loadNodeDetail(payload: {
    node: DraftNode
    asides: Readonly<Record<string, DraftNode>>
    violations?: readonly Violation[]
  }): void
  activePreviewHref: string | null
  setActivePreviewHref(href: string | null): void
}

/** **[#142]** The whole Tree's state of 22.3's `tree`, and whether the public routes serve it (18.3). */
export interface TreeState {
  advisory: number
  published: boolean
  servable: boolean
}

const EditorContext = createContext<EditorApi | null>(null)

/** The API of the editor around this component; throws outside one, which is a bug. */
export function useEditor(): EditorApi {
  const api = useContext(EditorContext)
  if (!api) throw new Error('outside the Editor')
  return api
}

interface Refused {
  violations: Violation[]
  /** The refusal's code where it carried no violation: a 413, a malformed body. */
  code: string | null
  /** Caught at the field before sending (28.5): newer than any write of the field still in flight. */
  local: boolean
}

export function Editor({
  treeId,
  lang,
  languages,
  words,
  loginWords,
  adminHref,
  nodes: initialNodes,
  revision = 0,
  violations: initialViolations,
  tree: initialTree,
  initialBubbleShape,
  initialManifest,
  currentNodeId,
  currentAccountId,
  fallbackHref,
  children,
}: {
  treeId: string
  /** The page's language: what every field edits (28.2). */
  lang: string
  /** The draft's declared languages, in the manifest's order: the explainer Sheet's sections (32.2). */
  languages: readonly string[]
  words: EditorWords
  loginWords: LoginWords
  /** `/admin` in the chrome language: the link out of the session Sheet (29.6). */
  adminHref: string
  /** The Nodes the page carries, by id: the centre, its chain and its asides. */
  nodes: Record<string, DraftNode>
  /**
   * **[#234]** The draft's revision the page was drawn at (22.3): a render after a refresh is taken
   * when it is newer than every one seen. Absent, no render replaces the Nodes the page was given.
   */
  revision?: number
  /** The draft's advisory violations for those Nodes (19.2). */
  violations: Violation[]
  /** The Tree's state at load (22.1). */
  tree: TreeState
  initialBubbleShape?: BubbleShapeConfig
  initialManifest?: Manifest
  currentNodeId?: string
  currentAccountId?: string
  fallbackHref?: string
  children: ReactNode
}) {
  const router = useRouter()
  const localClientId = useRef<ClientId>(createClientId())
  const [nodes, setNodes] = useState(initialNodes)
  const [manifest, setManifest] = useState<Manifest | undefined>(initialManifest)
  const [advisory, setAdvisory] = useState<Record<string, Violation[]>>(() => byNode(initialViolations))
  const [refusals, setRefusals] = useState<Record<string, Refused>>({})
  const [notEditable, setNotEditable] = useState<string | null>(null)
  const [deletedNotice, setDeletedNotice] = useState(false)
  const [tree, setTreeState] = useState(initialTree)
  const [bubbleShape, setBubbleShape] = useState<BubbleShapeConfig | undefined>(
    initialBubbleShape ?? initialManifest?.theme?.bubbleShape,
  )
  const [changed, setChanged] = useState<Record<string, number>>({})
  const [changedUntil, setChangedUntil] = useState(0)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [queueState, setQueueState] = useState<QueueState>({ saving: false, savedAt: null, failure: null, paused: false })
  const [focused, setFocused] = useState<{ nodeId: string; keyPath: string } | null>(null)
  const [lastEdited, setLastEdited] = useState<{ nodeId: string; keyPath: string } | null>(null)
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const [pictureRefused, setPictureRefused] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [structuralVersion, setStructuralVersion] = useState(0)
  const [presence, setPresence] = useState<readonly PresenceEntry[]>([])
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting')
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null)
  const [activePreviewHref, setActivePreviewHref] = useState<string | null>(null)
  const [explainer, setExplainer] = useState<{ nodeId: string; id: string } | null>(null)
  const openExplainer = useCallback((nodeId: string, id: string) => setExplainer({ nodeId, id }), [])
  const [, tick] = useState(0)
  const known = useRef(initialNodes)
  known.current = nodes
  const manifestRef = useRef(manifest)
  manifestRef.current = manifest
  const focusedRef = useRef(focused)
  focusedRef.current = focused
  const seen = useRef(revision)
  const pendingStructuralRefresh = useRef(false)
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const realtimeRef = useRef<RealtimeClient | null>(null)

  const scheduleStructuralRefresh = useCallback(() => {
    if (focusedRef.current !== null || queue.current?.busy()) {
      pendingStructuralRefresh.current = true
      return
    }
    pendingStructuralRefresh.current = false
    if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null
      if (focusedRef.current !== null || queue.current?.busy()) {
        pendingStructuralRefresh.current = true
        return
      }
      router.refresh()
    }, 150)
  }, [router])

  const apply = useCallback(
    (write: Write, answer: Answer): void => {
      const { status, body } = answer
      if (status >= 200 && status < 300 && body && 'node' in body) {
        const response = body as WriteResponse
        seen.current = Math.max(seen.current, response.revision)
        const arrived = [response, ...(response.also ?? [])].filter((r) => r.node !== null)
        const next = { ...known.current }
        const marks: Record<string, number> = {}
        const now = Date.now()
        for (const r of arrived) {
          const node = r.node!
          const before = next[node.id]
          // Only a field write's response can show another's field write: an operation
          // changes the Node's shape, and every shifted field would read as a collaborator's.
          if (before && write.key !== null) {
            const was = fieldValues(before)
            const is = fieldValues(node)
            for (const [keyPath, value] of Object.entries(is)) {
              const key = keyOf(node.id, keyPath)
              if (was[keyPath] !== value && key !== write.key && !queue.current!.hasWrite(node.id, keyPath)) marks[key] = now + SHOWN_MS
            }
          }
          next[node.id] = node
        }
        setNodes(next)
        if (response.manifest !== undefined) {
          setManifest(response.manifest)
          setBubbleShape(response.manifest.theme?.bubbleShape)
        }
        if (write.nodeId === '') {
          setAdvisory((held) => ({ ...held, manifest: response.violations }))
        } else {
          setAdvisory((held) => {
            const out = { ...held }
            for (const r of arrived) out[r.node!.id] = r.violations
            return out
          })
        }
        if (Object.keys(marks).length > 0) {
          setChanged((held) => ({ ...held, ...marks }))
          setChangedUntil(now + SHOWN_MS)
        }
        // An accepted value clears the field's refusal, unless the field refused a newer one
        // itself while this write was in flight: only a changed value clears that (29.4).
        const written = write.key
        if (written !== null) setRefusals(({ [written]: gone, ...rest }) => (gone?.local ? { ...rest, [written]: gone } : rest))
        setTreeState((held) => ({ ...held, ...response.tree }))
        setVersion((v) => v + 1)
        // The shape changed: the server components draw the new list; the fields keep their state.
        if (write.key === null) router.refresh()
        write.then?.(answer)
        return
      }
      if (status === 401) {
        setSessionExpired(true)
        return
      }
      write.then?.(answer)
      if (status === 403 || status === 404 || status === 409) {
        const code = body && 'error' in body ? (body.error ?? null) : null
        setNotEditable(code ?? String(status))
        return
      }
      // 422 and the rest: a refusal, kept at the field until its value changes (29.4).
      const key = write.key ?? keyOf(write.nodeId, '')
      const violations = body && 'violations' in body ? (body.violations ?? []) : []
      setRefusals((held) => ({ ...held, [key]: { violations, code: body && 'error' in body ? (body.error ?? null) : String(status), local: false } }))
    },
    [router],
  )

  const queue = useRef<WriteQueue | null>(null)
  if (queue.current === null) {
    queue.current = new WriteQueue((write) => sendChange(treeId, write.nodeId, write.change), {
      onState: setQueueState,
      onAnswer: (write, answer) => apply(write, answer),
    })
  }

  useEffect(() => {
    const id = localClientId.current
    setActiveClientId(id)
    return () => clearActiveClientId(id)
  }, [])

  const handleRealtimeEvent = useCallback(
    (event: RealtimeEvent): void => {
      switch (event.type) {
        case 'connected': {
          if (event.catchUp === 'up-to-date') {
            seen.current = Math.max(seen.current, event.serverRevision)
          }
          setPresence(
            event.presence.filter(
              (entry) =>
                entry.clientId !== localClientId.current &&
                (currentAccountId === undefined || entry.accountId !== currentAccountId),
            ),
          )
          return
        }
        case 'presence': {
          setPresence(
            event.presence.filter(
              (entry) =>
                entry.clientId !== localClientId.current &&
                (currentAccountId === undefined || entry.accountId !== currentAccountId),
            ),
          )
          return
        }
        case 'revoked': {
          setPresence([])
          return
        }
        case 'draft-updated': {
          if (event.revision <= seen.current) return
          seen.current = event.revision

          if (event.originClientId === localClientId.current) {
            if (event.manifest !== undefined) {
              setManifest(event.manifest)
              setBubbleShape(event.manifest.theme?.bubbleShape)
            }
            setTreeState(event.tree)
            return
          }

          const now = Date.now()
          const marks: Record<string, number> = {}
          const prevNodes = known.current
          let nextNodes: Record<string, DraftNode>

          if (event.scope === 'snapshot') {
            nextNodes = { ...event.nodes }
            setAdvisory(cloneViolationsMap(event.violationsByNode))
          } else {
            nextNodes = { ...prevNodes }
            for (const [id, node] of Object.entries(event.nodes)) {
              nextNodes[id] = node
            }
            for (const deletedId of event.deletedNodeIds) {
              delete nextNodes[deletedId]
            }
            setAdvisory((held) => {
              const out = { ...held }
              for (const [file, list] of Object.entries(event.violationsByNode)) {
                out[file] = [...list]
              }
              for (const deletedId of event.deletedNodeIds) {
                delete out[deletedId]
              }
              return out
            })
          }

          for (const [id, nextNode] of Object.entries(event.nodes)) {
            const prevNode = prevNodes[id]
            if (!prevNode) continue
            const was = fieldValues(prevNode)
            const is = fieldValues(nextNode)
            for (const [keyPath, value] of Object.entries(is)) {
              if (was[keyPath] !== value && !queue.current!.hasWrite(id, keyPath)) {
                marks[keyOf(id, keyPath)] = now + SHOWN_MS
              }
            }
          }

          if (event.manifest !== undefined) {
            diffStartPage(
              manifestRef.current?.startPage,
              event.manifest.startPage,
              (nodeId, keyPath) => queue.current!.hasWrite(nodeId, keyPath),
              now + SHOWN_MS,
              marks,
            )
            setManifest(event.manifest)
            setBubbleShape(event.manifest.theme?.bubbleShape)
          }

          known.current = nextNodes
          setNodes(nextNodes)
          setTreeState(event.tree)

          if (Object.keys(marks).length > 0) {
            setChanged((held) => ({ ...held, ...marks }))
            setChangedUntil(now + SHOWN_MS)
          }

          setVersion((v) => v + 1)

          if (event.structural) {
            setStructuralVersion((v) => v + 1)
            scheduleStructuralRefresh()
          }

          const currentDeleted =
            currentNodeId !== undefined &&
            (event.deletedNodeIds.includes(currentNodeId) ||
              (event.scope === 'snapshot' && !(currentNodeId in event.nodes)))
          if (currentDeleted) {
            setDeletedNotice(true)
            void queue.current!.flushAll().then(() => {
              if (fallbackHref && typeof window !== 'undefined') window.location.assign(fallbackHref)
            })
          }
          return
        }
        default: {
          const exhaustive: never = event
          return exhaustive
        }
      }
    },
    [currentAccountId, currentNodeId, fallbackHref, scheduleStructuralRefresh],
  )

  const handleRealtimeEventRef = useRef(handleRealtimeEvent)
  handleRealtimeEventRef.current = handleRealtimeEvent

  useEffect(() => {
    const client = new RealtimeClient({
      treeId,
      clientId: localClientId.current,
      getSeenRevision: () => seen.current,
      onEvent: (event) => handleRealtimeEventRef.current(event),
      onStatus: setConnectionStatus,
      onAuthRequired: () => setSessionExpired(true),
      onRevoked: (reason) => {
        setPresence([])
        setNotEditable(reason)
      },
    })
    realtimeRef.current = client
    client.start()
    return () => {
      client.stop()
      if (realtimeRef.current === client) realtimeRef.current = null
      if (refreshTimer.current !== null) {
        clearTimeout(refreshTimer.current)
        refreshTimer.current = null
      }
    }
  }, [treeId])

  useEffect(() => {
    if (focused === null && !queueState.saving && pendingStructuralRefresh.current) {
      scheduleStructuralRefresh()
    }
  }, [focused, queueState.saving, scheduleStructuralRefresh])

  useEffect(() => {
    if (revision <= seen.current) return
    seen.current = revision
    setNodes((held) => ({ ...held, ...initialNodes }))
    if (initialManifest !== undefined) {
      setManifest(initialManifest)
      setBubbleShape(initialManifest.theme?.bubbleShape)
    }
    setVersion((v) => v + 1)
  }, [initialNodes, initialManifest, revision])

  useEffect(() => {
    setBubbleShape(initialBubbleShape)
  }, [initialBubbleShape?.seed, initialBubbleShape?.style])

  // The saved time and the accent marks go after five seconds: one re-render when they do.
  useEffect(() => {
    const due = [queueState.savedAt === null ? 0 : queueState.savedAt + SHOWN_MS, changedUntil].filter((at) => at > Date.now())
    if (due.length === 0) return
    const timer = setTimeout(() => tick((n) => n + 1), Math.min(...due) - Date.now() + 10)
    return () => clearTimeout(timer)
  }, [queueState.savedAt, changedUntil])

  // A file dropped beside a picker does nothing (31.1): the browser would open it in place of the editor.
  useEffect(() => {
    const ignore = (event: DragEvent): void => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    window.addEventListener('dragover', ignore)
    window.addEventListener('drop', ignore)
    return () => {
      window.removeEventListener('dragover', ignore)
      window.removeEventListener('drop', ignore)
    }
  }, [])

  // The browser's one confirmation while a write is not accepted (29.5).
  useEffect(() => {
    const ask = (event: BeforeUnloadEvent): void => {
      if (!queue.current?.busy()) return
      event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [])

  const api = useMemo<EditorApi>(
    () => ({
      treeId,
      lang,
      words,
      readOnly: notEditable !== null,
      nodes,
      version,
      focusKey,
      violationsAt: (nodeId, keyPath) => {
        const bucket = nodeId === '' ? 'manifest' : nodeId
        return [
          ...(advisory[bucket] ?? []).filter((violation) => violation.keyPath === keyPath),
          ...(refusals[keyOf(nodeId, keyPath)]?.violations ?? []),
        ]
      },
      changedAt: (nodeId, keyPath) => (changed[keyOf(nodeId, keyPath)] ?? 0) > Date.now(),
      write: (nodeId, keyPath, value) => {
        if (notEditable !== null) return
        setRefusals(({ [keyOf(nodeId, keyPath)]: _gone, ...rest }) => rest)
        setLastEdited({ nodeId, keyPath })
        queue.current!.field(nodeId, keyPath, value)
      },
      writeNow: (nodeId, keyPath, value, then) => {
        if (notEditable !== null) return
        setRefusals(({ [keyOf(nodeId, keyPath)]: _gone, ...rest }) => rest)
        queue.current!.fieldNow(nodeId, keyPath, value, then)
      },
      flush: (nodeId, keyPath) => queue.current!.flush(nodeId, keyPath),
      operate: (nodeId, change, focus, then) => {
        if (notEditable !== null) return
        setFocusKey(focus ?? null)
        setPictureRefused(null)
        queue.current!.operation(nodeId, change, then)
      },
      hasWrite: (nodeId, keyPath) => queue.current!.hasWrite(nodeId, keyPath),
      settle: () => queue.current!.flushAll(),
      settleOrFail: () => queue.current!.settleOrFail(),
      isRetrying: queueState.failure !== null,
      setCurrent: (field) => {
        focusedRef.current = field
        setFocused(field)
        realtimeRef.current?.reportFocus(field ? field.nodeId : null, field ? field.keyPath : null)
      },
      refuseLocally: (nodeId, keyPath, violation) => {
        setLastEdited({ nodeId, keyPath })
        queue.current!.drop(nodeId, keyPath)
        setRefusals((held) => ({ ...held, [keyOf(nodeId, keyPath)]: { violations: [violation], code: 'blocking', local: true } }))
      },
      refusePicture: setPictureRefused,
      openExplainer,
      tree,
      setTree: (change) => setTreeState((held) => ({ ...held, ...change })),
      bubbleShape,
      setBubbleShape,
      manifest,
      presence,
      presenceAt: (nodeId, keyPath) => {
        const normalized = normalizePresenceNodeId(nodeId)
        if (normalized === null) return []
        return presence.filter(
          (entry) => entry.nodeId === normalized && (keyPath === undefined || entry.keyPath === keyPath),
        )
      },
      connectionStatus,
      reportTyping: (nodeId, keyPath) => {
        if (notEditable !== null) return
        realtimeRef.current?.reportTyping(nodeId, keyPath)
      },
      draggingNodeId,
      setDraggingNode: setDraggingNodeId,
      structuralVersion,
      loadNodeDetail: (payload) => {
        setNodes((held) => {
          const next = { ...held, [payload.node.id]: payload.node }
          for (const [id, aside] of Object.entries(payload.asides)) {
            next[id] = aside
          }
          known.current = next
          return next
        })
        if (payload.violations) {
          setAdvisory((held) => ({
            ...held,
            [payload.node.id]: [...payload.violations!],
          }))
        }
        setVersion((v) => v + 1)
      },
      activePreviewHref,
      setActivePreviewHref,
    }),
    [
      treeId,
      lang,
      words,
      notEditable,
      nodes,
      version,
      focusKey,
      advisory,
      refusals,
      changed,
      openExplainer,
      tree,
      bubbleShape,
      manifest,
      presence,
      connectionStatus,
      draggingNodeId,
      structuralVersion,
      activePreviewHref,
      queueState.failure,
    ],
  )

  const liveBubbleShape = useMemo(() => ({ shape: bubbleShape }), [bubbleShape])

  // **[#234]** What a slide asks before it navigates (42.8): the queue is the page's, made once.
  const gate = useMemo<SlideGate>(
    () => ({
      ready: () => queue.current!.state().failure === null,
      settle: () => queue.current!.settleOrFail(),
    }),
    [],
  )

  const current = focused ?? lastEdited
  const indicator: IndicatorState = {
    queue: queueState,
    notEditable,
    deletedNotice,
    changedElsewhere: changedUntil > Date.now(),
    message: current ? api.violationsAt(current.nodeId, current.keyPath)[0] ?? null : null,
    refusedCode: current ? (refusals[keyOf(current.nodeId, current.keyPath)]?.code ?? null) : null,
    pictureRefused,
    retry: () => queue.current!.retry(),
  }

  return (
    <EditorContext.Provider value={api}>
      <IndicatorContext.Provider value={indicator}>
        <LiveBubbleShapeContext.Provider value={liveBubbleShape}>
          <SlideGate.Provider value={gate}>{children}</SlideGate.Provider>
        </LiveBubbleShapeContext.Provider>
        {explainer !== null && (
          <ExplainerSheet nodeId={explainer.nodeId} id={explainer.id} languages={languages} onClose={() => setExplainer(null)} />
        )}
        {sessionExpired && (
          <div className="editor-session">
            <div className="sheet-backdrop" />
            <div className="sheet-panel editor-session-panel" data-editor-ui="" role="dialog" aria-modal="true" aria-labelledby="session-expired">
              <h2 id="session-expired">{words.sessionExpired}</h2>
              <LoginForm
                words={loginWords}
                onSuccess={() => {
                  setSessionExpired(false)
                  queue.current!.resume()
                  realtimeRef.current?.reconnectNow()
                }}
              />
              <a className="admin-link" href={adminHref}>
                {words.toOverview}
              </a>
            </div>
          </div>
        )}
      </IndicatorContext.Provider>
    </EditorContext.Provider>
  )
}

interface IndicatorState {
  queue: QueueState
  notEditable: string | null
  deletedNotice: boolean
  changedElsewhere: boolean
  /** The first violation at the field being edited, if any (28.4, 29.4). */
  message: Violation | null
  /** The code of a refusal at that field that carried no violation. */
  refusedCode: string | null
  /** What the upload route refused, in the chrome language (31.6). */
  pictureRefused: string | null
  retry: () => void
}

const IndicatorContext = createContext<IndicatorState | null>(null)

/** The `role="status"` region of the chrome bar (29.3). Never a token, an account id or a request body. */
export function SaveIndicator({ words }: { words: EditorWords }) {
  const state = useContext(IndicatorContext)
  if (!state) throw new Error('outside the Editor')
  const { queue, notEditable, deletedNotice, changedElsewhere, message, refusedCode, pictureRefused } = state
  const refused = message !== null && !(message.advisory ?? true)
  const notSaved = notEditable !== null || queue.failure !== null || refused || refusedCode !== null || pictureRefused !== null
  const recent = queue.savedAt !== null && queue.savedAt + SHOWN_MS > Date.now()

  let word: string
  let tone = ''
  if (notSaved) {
    word = words.notSaved
    tone = ' editor-status--danger'
  } else if (queue.saving || queue.paused) word = words.saving
  else if (queue.savedAt !== null) word = recent ? `${words.saved} ${new Date(queue.savedAt).toLocaleTimeString()}` : words.saved
  else word = ''

  const parts: ReactNode[] = []
  if (deletedNotice) parts.push(words.collaboratorNodeDeleted)
  if (notEditable !== null) parts.push(`${words.notEditable} (${notEditable})`)
  if (queue.failure !== null) {
    parts.push(
      <>
        {words.retrying}{' '}
        <button type="button" className="admin-link" onClick={state.retry}>
          {words.retry}
        </button>
      </>,
    )
  }
  if (pictureRefused !== null) parts.push(pictureRefused)
  if (message !== null) {
    parts.push(
      <span className="editor-violation" data-rule={message.rule}>
        <code>{message.rule}</code> {message.keyPath}: {message.message}
      </span>,
    )
  } else if (refusedCode !== null) parts.push(refusedCode)
  if (changedElsewhere) parts.push(words.changedElsewhere)

  return (
    <div className={`editor-status${tone}`} role="status" data-saving={queue.saving || undefined} data-clamp="">
      <span className="editor-status-word">{word}</span>
      {parts.map((part, index) => (
        <span key={index} className="editor-status-part">
          {' · '}
          {part}
        </span>
      ))}
    </div>
  )
}

function byNode(violations: Violation[]): Record<string, Violation[]> {
  const out: Record<string, Violation[]> = {}
  for (const violation of violations) (out[violation.file] ??= []).push(violation)
  return out
}

function cloneViolationsMap(
  violationsByNode: Readonly<Record<string, readonly Violation[]>>,
): Record<string, Violation[]> {
  const out: Record<string, Violation[]> = {}
  for (const [file, list] of Object.entries(violationsByNode)) out[file] = [...list]
  return out
}

function diffStartPage(
  before: StartPage | undefined,
  after: StartPage | undefined,
  hasWrite: (nodeId: string, keyPath: string) => boolean,
  until: number,
  marks: Record<string, number>,
): void {
  if (!before || !after) return
  const checkLoc = (prefix: string, prev: LocalisedText | undefined, next: LocalisedText | undefined): void => {
    const langs = new Set([...Object.keys(prev ?? {}), ...Object.keys(next ?? {})])
    for (const lang of langs) {
      const kp = `${prefix}.${lang}`
      if ((prev?.[lang] ?? '') !== (next?.[lang] ?? '') && !hasWrite('', kp)) {
        marks[keyOf('', kp)] = until
      }
    }
  }
  checkLoc('startPage.title', before.title, after.title)
  checkLoc('startPage.description', before.description, after.description)
  checkLoc('startPage.buttonLabel', before.buttonLabel, after.buttonLabel)
  checkLoc('startPage.image.description', before.image?.description, after.image?.description)
  if ((before.image?.credit ?? '') !== (after.image?.credit ?? '') && !hasWrite('', 'startPage.image.credit')) {
    marks[keyOf('', 'startPage.image.credit')] = until
  }
}

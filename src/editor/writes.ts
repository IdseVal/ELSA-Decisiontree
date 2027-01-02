/**
 * The editor's calls to its own API (docs/specs/application.md 22.1, 34.4): the one module
 * under `src/editor/` that calls `fetch` against `/admin/api/`, one function per row of 22.1
 * the editor uses. A JSON body as `application/json` from this origin, which is what the
 * CSRF layer of 20.6 wants and no HTML form can send.
 */
import type { PanelLogoState } from '../store/panel-logo.ts'
import type { ClientId, ManifestPresenceNodeId } from '../store/realtime.ts'
import type {
  DraftNode,
  ExternalTargetNodesResponse,
  ExternalTargetTree,
  GraphTopology,
  LocalisedText,
  Manifest,
  NodeDetailPayload,
  StartPageImage,
  Theme,
  Violation,
} from '../tree/types.ts'

/**
 * **[#139]** `POST .../nodes` (22.1, 30.2 to 30.4): a Node and the Link to it from `from.node`
 * in one write -- an Answer or an Option, the Option's title in the page's language -- or,
 * with `link: 'end'`, `from.node` made a Terminal with **[#179]** `label`, the ending's words
 * in the page's language (36.3).
 */
export interface Creation {
  from: { node: string; link: 'relation' | 'option' | 'end'; label?: Record<string, string> }
  title?: Record<string, string>
}

/**
 * One field or one operation on one Node (22.2); **[#139]** or a creation, or the Node's
 * deletion (30.8), which the editor sends with the other verbs of 22.1 through the same queue.
 */
export type Change = { path: string; value: unknown } | { op: string; [argument: string]: unknown } | { create: Creation } | { delete: true }

/** The write response of 22.3, as the browser reads it. */
export interface WriteResponse {
  revision: number
  node: DraftNode | null
  manifest?: Manifest
  violations: Violation[]
  tree: { advisory: number; published: boolean }
  also?: WriteResponse[]
}

/** A refusal's body (22.3, `answered`): the code, and the violations where a rule was broken. */
export interface Refusal {
  error?: string
  violations?: Violation[]
}

/**
 * What a request came back with: the status and the parsed body. Status **0** is a request
 * that never got an answer -- the network -- which the queue retries like a 5xx (29.5).
 */
export interface Answer {
  status: number
  body: WriteResponse | Refusal | null
}

export async function patchManifest(treeId: string, change: Change): Promise<Answer> {
  return request('PATCH', treeUrl(treeId), change)
}

/** `PATCH /admin/api/trees/<t>/nodes/<n>` with one change (22.1). Never rejects. */
export async function patchNode(treeId: string, nodeId: string, change: Change): Promise<Answer> {
  return request('PATCH', `${treeUrl(treeId)}/nodes/${encodeURIComponent(nodeId)}`, change)
}

/** **[#139]** `POST /admin/api/trees/<t>/nodes` (22.1): the 201 carries the new Node, and its parent in `also`. Never rejects. */
export async function postNode(treeId: string, creation: Creation): Promise<Answer> {
  return request('POST', `${treeUrl(treeId)}/nodes`, creation)
}

/** **[#139]** `DELETE /admin/api/trees/<t>/nodes/<n>` (22.1): `node` null, the Nodes that lost a Link in `also`. Never rejects. */
export async function deleteNode(treeId: string, nodeId: string): Promise<Answer> {
  return request('DELETE', `${treeUrl(treeId)}/nodes/${encodeURIComponent(nodeId)}`, {})
}

/** **[#139]** Sends one change of the queue with the verb of 22.1 it takes (29.2: one queue for every write). */
export function sendChange(treeId: string, nodeId: string, change: Change): Promise<Answer> {
  if ('op' in change || 'path' in change) {
    return nodeId === '' ? patchManifest(treeId, change) : patchNode(treeId, nodeId, change)
  }
  if ('delete' in change) return deleteNode(treeId, nodeId)
  return postNode(treeId, change.create)
}

export const startPageCalls = {
  enable: (treeId: string) => request('PATCH', treeUrl(treeId), { op: 'enable-start-page' }) as Promise<Typed<WriteResponse>>,
  disable: (treeId: string) => request('PATCH', treeUrl(treeId), { op: 'disable-start-page' }) as Promise<Typed<WriteResponse>>,
  setImage: (treeId: string, image: StartPageImage | null) =>
    request('PATCH', treeUrl(treeId), { path: 'startPage.image', value: image }) as Promise<Typed<WriteResponse>>,
}

/** **[#142]** What the top panel reads of a Tree's entry (22.1): its roles, its state, its to-do list. */
export interface EntryAnswer {
  meta: { creator: string; collaborators: string[]; publishedAt?: string }
  manifest?: Manifest | null
  published: boolean
  servable: boolean
  advisory: Violation[]
  written: Record<string, number>
}

export interface AccountAnswer {
  id: string
  name: string
  labId: string | null
  labName: string | null
}

/**
 * **[#142]** The top panel's calls (33): each answers the status and the parsed body, and
 * never rejects. `GET .../trees/<t>` and `GET /admin/api/accounts` are re-read when the
 * panel opens; the rest are the rows of 22.1 the panel's controls send.
 */
export const panelCalls = {
  entry: (treeId: string) => request('GET', treeUrl(treeId)) as Promise<Typed<EntryAnswer>>,
  accounts: () => request('GET', '/admin/api/accounts') as Promise<Typed<AccountAnswer[]>>,
  publish: (treeId: string, published: boolean) =>
    request('PUT', `${treeUrl(treeId)}/published`, { published }) as Promise<Typed<{ published: boolean; publishedAt: string | null }>>,
  invite: (treeId: string, accountId: string) => request('PUT', `${treeUrl(treeId)}/collaborators/${encodeURIComponent(accountId)}`) as Promise<Typed<EntryAnswer['meta']>>,
  remove: (treeId: string, accountId: string) =>
    request('DELETE', `${treeUrl(treeId)}/collaborators/${encodeURIComponent(accountId)}`) as Promise<Typed<EntryAnswer['meta']>>,
  handOver: (treeId: string, accountId: string) => request('PUT', `${treeUrl(treeId)}/creator`, { accountId }) as Promise<Typed<EntryAnswer['meta']>>,
  deleteTree: (treeId: string) => request('DELETE', treeUrl(treeId)),
  /** **[#147]** One of the manifest's three language operations (22.2, 33.5), answered with the write response. */
  language: (treeId: string, op: 'add-language' | 'remove-language' | 'set-default-language', tag: string) =>
    request('PATCH', treeUrl(treeId), { op, tag }) as Promise<Typed<WriteResponse>>,
  deleteNode,
}

/** An answer whose 2xx body is `T`; any other status's is a `Refusal` or null. */
export interface Typed<T> {
  status: number
  body: T | Refusal | null
}

function treeUrl(treeId: string): string {
  return `/admin/api/trees/${encodeURIComponent(treeId)}`
}

/** What the upload route answers on 201 (22.6): the server's file name and the picture's size. */
export interface Uploaded {
  file: string
  width: number
  height: number
}

/**
 * `POST /admin/api/trees/<t>/images` with one file as `multipart/form-data` (22.6), the one
 * body of the editor that is not JSON; the browser writes the boundary. Never rejects.
 */
export async function uploadImage(treeId: string, file: File): Promise<{ status: number; body: Uploaded | Refusal | null }> {
  const form = new FormData()
  form.append('file', file)
  return (await send('POST', imagesUrl(treeId), form)) as { status: number; body: Uploaded | Refusal | null }
}

/**
 * `DELETE /admin/api/trees/<t>/images/<file>` (22.6): best effort after a cancelled attach or
 * a removed Image, so its answer -- a 409 while the file is named somewhere -- is the caller's
 * to ignore (31.2, 31.4). Never rejects.
 */
export async function deleteImage(treeId: string, file: string): Promise<Answer> {
  return send('DELETE', `${imagesUrl(treeId)}/${encodeURIComponent(file)}`)
}

/**
 * **[#273]** The tags' one call (33.5): `PATCH /admin/api/trees/<t>` with the whole list in
 * its place, an empty one taking the key away, answered with the write response. Never rejects.
 */
export async function writeTags(treeId: string, tags: LocalisedText[]): Promise<Typed<WriteResponse>> {
  return request('PATCH', treeUrl(treeId), { path: 'tags', value: tags }) as Promise<Typed<WriteResponse>>
}

/**
 * **[#144]** The Theme panel's calls (33.8): `PATCH /admin/api/trees/<t>` with one part of the
 * Theme, whole, or null to remove it -- answered with the write response, the manifest in it
 * -- and `POST /admin/api/trees/<t>/theme` with one logo or font file, answered with the
 * server's name. Neither rejects.
 */
export const themeCalls = {
  write: <Part extends keyof Theme>(treeId: string, part: Part, value: Theme[Part] | null) =>
    request('PATCH', treeUrl(treeId), { path: `theme.${part}`, value }) as Promise<Typed<WriteResponse>>,
  /** **[#180]** A family of the font library copied into the Tree and written as `role`'s (37.3). */
  useLibraryFont: (treeId: string, role: 'body' | 'heading', family: string) =>
    request('PATCH', treeUrl(treeId), { op: 'use-library-font', role, family }) as Promise<Typed<WriteResponse>>,
  /** **[#180]** A font's answer carries `family`, the font's own name, when its file states a usable one (37.4). */
  upload: async (treeId: string, file: File): Promise<Typed<{ file: string; family?: string }>> => {
    const form = new FormData()
    form.append('file', file)
    return (await send('POST', `${treeUrl(treeId)}/theme`, form)) as Typed<{ file: string; family?: string }>
  },
}

export const panelLogoCalls = {
  get: (treeId: string) => request('GET', `${treeUrl(treeId)}/panel-logo`) as Promise<Typed<PanelLogoState>>,
  set: (
    treeId: string,
    body: { kind: 'auto' } | { kind: 'lab'; labId: string } | { kind: 'custom'; alt?: string },
  ) => request('PUT', `${treeUrl(treeId)}/panel-logo`, body) as Promise<Typed<PanelLogoState>>,
  upload: async (treeId: string, file: File, alt?: string): Promise<Typed<PanelLogoState>> => {
    const form = new FormData()
    form.append('file', file)
    if (alt !== undefined && alt.trim() !== '') form.append('alt', alt.trim())
    return (await send('POST', `${treeUrl(treeId)}/panel-logo/image`, form)) as Typed<PanelLogoState>
  },
}

export const externalTargetCalls = {
  trees: (excludeTreeId?: string) => {
    const query = excludeTreeId ? `?exclude=${encodeURIComponent(excludeTreeId)}` : ''
    return request('GET', `/admin/api/external-targets${query}`) as Promise<Typed<{ trees: ExternalTargetTree[] }>>
  },
  nodes: (treeId: string) =>
    request('GET', `/admin/api/external-targets/${encodeURIComponent(treeId)}/nodes`) as Promise<
      Typed<ExternalTargetNodesResponse>
    >,
}

export interface DraftNodeDetailAnswer extends NodeDetailPayload {
  readonly violations: Violation[]
  readonly titles: Record<string, LocalisedText>
}

export const graphCalls = {
  draftTopology: (treeId: string) =>
    request('GET', `${treeUrl(treeId)}/graph`) as Promise<Typed<GraphTopology>>,
  draftNode: (treeId: string, nodeId: string) =>
    request('GET', `${treeUrl(treeId)}/nodes/${encodeURIComponent(nodeId)}`) as Promise<
      Typed<DraftNodeDetailAnswer>
    >,
}

export interface PresenceRequest {
  readonly clientId: ClientId
  readonly nodeId: string | ManifestPresenceNodeId | null
  readonly keyPath: string | null
  readonly typing: boolean
  readonly leave?: boolean
}

let activeClientId: ClientId | null = null

export function setActiveClientId(clientId: ClientId | null): void {
  activeClientId = clientId
}

export function clearActiveClientId(clientId: ClientId): void {
  if (activeClientId === clientId) activeClientId = null
}

export async function sendPresence(treeId: string, payload: PresenceRequest): Promise<number> {
  try {
    const response = await fetch(`${treeUrl(treeId)}/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'same-origin',
    })
    return response.status
  } catch {
    return 0
  }
}

export function leavePresence(treeId: string, clientId: ClientId): void {
  try {
    const payload: PresenceRequest = {
      clientId,
      nodeId: null,
      keyPath: null,
      typing: false,
      leave: true,
    }
    void fetch(`${treeUrl(treeId)}/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'same-origin',
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    return
  }
}

export async function probeTreeAccess(treeId: string): Promise<number> {
  try {
    const response = await fetch(treeUrl(treeId), {
      method: 'GET',
      credentials: 'same-origin',
    })
    return response.status
  } catch {
    return 0
  }
}

function imagesUrl(treeId: string): string {
  return `${treeUrl(treeId)}/images`
}

async function request(method: string, url: string, body?: unknown): Promise<Answer> {
  return send(method, url, body === undefined ? undefined : JSON.stringify(body))
}

async function send(method: string, url: string, body?: string | FormData): Promise<Answer> {
  try {
    const headers: Record<string, string> = {}
    if (typeof body === 'string') headers['Content-Type'] = 'application/json'
    if (activeClientId !== null && method !== 'GET') headers['X-ELSA-Client-Id'] = activeClientId
    const response = await fetch(url, {
      method,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body,
      credentials: 'same-origin',
    })
    const text = await response.text()
    let parsed: Answer['body'] = null
    try {
      parsed = text ? (JSON.parse(text) as Answer['body']) : null
    } catch {
      parsed = null
    }
    return { status: response.status, body: parsed }
  } catch {
    return { status: 0, body: null }
  }
}

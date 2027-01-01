import { authenticated, json, refuse } from '../../../../../../../admin/authenticated.ts'
import { answered, readCapped } from '../../../../../../../admin/requests.ts'
import { store } from '../../../../../../../config.ts'
import {
  MANIFEST_PRESENCE_NODE_ID,
  MAX_PRESENCE_BODY_BYTES,
  parseClientId,
  toActorSummary,
} from '../../../../../../../store/realtime.ts'
import { isId } from '../../../../../../../tree/validate.ts'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_KEY_PATH_LENGTH = 128
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

function validNodeId(value: unknown): value is string | null {
  if (value === null) return true
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) return false
  return value === MANIFEST_PRESENCE_NODE_ID || isId(value)
}

function validKeyPath(value: unknown): value is string | null {
  if (value === null) return true
  return typeof value === 'string' && value.length >= 1 && value.length <= MAX_KEY_PATH_LENGTH && !CONTROL_CHARS.test(value)
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ tree: string }> },
): Promise<Response> {
  const session = await authenticated(request)
  if (session instanceof Response) return session
  const { tree } = await params

  return answered(async () => {
    const s = await store()
    s.drafts.permitted(session.account, tree, 'edit')

    const bytes = await readCapped(request, MAX_PRESENCE_BODY_BYTES)
    if (bytes === null) return refuse(413, 'too-large')

    let parsed: unknown
    try {
      parsed = JSON.parse(new TextDecoder().decode(bytes))
    } catch {
      return refuse(422, 'malformed')
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return refuse(422, 'malformed')
    }
    const body = parsed as Record<string, unknown>

    const clientId = parseClientId(body.clientId)
    if (!clientId) return refuse(422, 'malformed', 'clientId')

    if (body.leave !== undefined && typeof body.leave !== 'boolean') {
      return refuse(422, 'malformed', 'leave')
    }
    if (body.leave === true) {
      s.realtime.removePresence(tree, clientId, session.account.id)
      return json(undefined, 204)
    }

    if (!validNodeId(body.nodeId)) return refuse(422, 'malformed', 'nodeId')
    if (!validKeyPath(body.keyPath)) return refuse(422, 'malformed', 'keyPath')
    if (body.keyPath !== null && body.nodeId === null) return refuse(422, 'malformed', 'keyPath')

    const typing = body.typing === undefined ? false : body.typing
    if (typeof typing !== 'boolean') return refuse(422, 'malformed', 'typing')

    s.realtime.updatePresence(tree, toActorSummary(session.account), {
      clientId,
      nodeId: body.nodeId,
      keyPath: body.keyPath,
      typing,
    })
    return json(undefined, 204)
  })
}

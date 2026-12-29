import { authenticated, json } from '../../../../../../../admin/authenticated.ts'
import { answered } from '../../../../../../../admin/requests.ts'
import { store } from '../../../../../../../config.ts'

export const dynamic = 'force-dynamic'

/**
 * `GET /admin/api/trees/<tree-id>/graph` (docs/specs/application.md 5.3):
 * draft `GraphTopology` projection for authenticated readers with `'read'` permission.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ tree: string }> },
): Promise<Response> {
  const session = await authenticated(request)
  if (session instanceof Response) return session
  const { tree } = await params
  return answered(async () => json((await store()).draftGraphTopology(session.account, tree)))
}

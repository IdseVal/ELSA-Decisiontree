import { authenticated, json, refuse } from '../../../../../../../admin/authenticated.ts'
import { store } from '../../../../../../../config.ts'

export const dynamic = 'force-dynamic'

/**
 * `GET /admin/api/external-targets/<tree-id>/nodes` (docs/specs/application.md 5.4):
 * read-only list of `step` and `terminal` Nodes of a servable published Tree.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ tree: string }> },
): Promise<Response> {
  const session = await authenticated(request)
  if (session instanceof Response) return session
  const { tree } = await params
  const payload = (await store()).externalTargetNodes(tree)
  if (!payload) return refuse(404, 'no-tree')
  return json(payload)
}

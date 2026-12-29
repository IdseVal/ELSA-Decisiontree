import { authenticated, json } from '../../../../../admin/authenticated.ts'
import { store } from '../../../../../config.ts'

export const dynamic = 'force-dynamic'

/**
 * `GET /admin/api/external-targets?exclude=<tree-id>` (docs/specs/application.md 5.4):
 * read-only list of servable published Trees for the Editor's cross-tree relation picker.
 */
export async function GET(request: Request): Promise<Response> {
  const session = await authenticated(request)
  if (session instanceof Response) return session
  const exclude = new URL(request.url).searchParams.get('exclude')?.trim() || undefined
  const trees = (await store()).externalTargetTrees(exclude)
  return json({ trees })
}

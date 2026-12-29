import { store } from '../../../../config.ts'

export const dynamic = 'force-dynamic'

/**
 * `GET /<tree-id>/graph.json` (docs/specs/application.md 5.3):
 * lightweight `GraphTopology` projection for servable published Trees only.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lang: string; tree: string }> },
): Promise<Response> {
  const { tree: treeId } = await params
  const topology = (await store()).graphTopology(treeId)
  if (!topology) return new Response(null, { status: 404 })
  return new Response(JSON.stringify(topology), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

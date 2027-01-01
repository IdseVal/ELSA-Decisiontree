import { store } from '../../../../config.ts'

export const dynamic = 'force-dynamic'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ lang: string; tree: string }> },
): Promise<Response> {
  const { tree: treeId } = await params
  const nodeId = new URL(request.url).searchParams.get('id')
  if (!nodeId) return new Response(null, { status: 404 })
  const detail = await (await store()).nodeDetail(treeId, nodeId)
  if (!detail) return new Response(null, { status: 404 })
  return new Response(JSON.stringify(detail), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

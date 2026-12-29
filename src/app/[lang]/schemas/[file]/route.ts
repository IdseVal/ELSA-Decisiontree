import path from 'node:path'
import { CODE_LICENCE_URL, datasetResponse } from '../../../../assets.ts'

/**
 * `GET /schemas/elsa-graph-1.json` (docs/specs/application.md 15):
 * publishes the `elsa-graph/1` JSON Schema with MIT licence and `application/schema+json`.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ lang: string; file: string }> },
) {
  const { file } = await params
  const published =
    file === 'elsa-graph-1.json'
      ? path.join(process.cwd(), 'schemas', 'elsa-graph-1.json')
      : null
  return datasetResponse(
    {
      path: published,
      licence: CODE_LICENCE_URL,
      contentType: 'application/schema+json; charset=utf-8',
    },
    request,
  )
}

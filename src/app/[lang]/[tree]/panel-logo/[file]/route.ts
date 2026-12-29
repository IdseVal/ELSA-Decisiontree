import { assetResponse, LOGO_TYPES } from '../../../../../assets.ts'
import { store } from '../../../../../config.ts'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lang: string; tree: string; file: string }> },
): Promise<Response> {
  const { tree, file } = await params
  return assetResponse((await store()).panelLogoImagePath(tree, file), LOGO_TYPES)
}

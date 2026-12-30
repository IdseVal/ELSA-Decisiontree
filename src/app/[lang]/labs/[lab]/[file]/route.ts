import { assetResponse, LOGO_TYPES } from '../../../../../assets.ts'
import { store } from '../../../../../config.ts'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lang: string; lab: string; file: string }> },
): Promise<Response> {
  const { lab, file } = await params
  return assetResponse((await store()).labImagePath(lab, file), LOGO_TYPES)
}

import { ADMIN_HEADERS } from '../../../../../../../../admin/headers.ts'
import { answered, caller } from '../../../../../../../../admin/requests.ts'
import { assetResponse, LOGO_TYPES } from '../../../../../../../../assets.ts'

export const dynamic = 'force-dynamic'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tree: string; file: string }> },
): Promise<Response> {
  const who = await caller(request)
  if (who instanceof Response) return who
  const { tree, file } = await params
  return answered(() => {
    const response = assetResponse(who.drafts.draftPanelLogoPath(who.account, tree, file), LOGO_TYPES)
    for (const [name, value] of Object.entries(ADMIN_HEADERS)) response.headers.set(name, value)
    return response
  })
}

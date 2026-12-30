import { json } from '../../../../../../../../admin/authenticated.ts'
import { answered, caller, uploadedLogo } from '../../../../../../../../admin/requests.ts'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, { params }: { params: Promise<{ tree: string }> }): Promise<Response> {
  const who = await caller(request, { upload: true })
  if (who instanceof Response) return who
  const { tree } = await params
  return answered(async () => {
    who.drafts.permitted(who.account, tree, 'upload')
    const uploaded = await uploadedLogo(request)
    if (uploaded instanceof Response) return uploaded
    return json(await who.drafts.uploadPanelLogo(who.account, tree, uploaded.bytes, uploaded.name, uploaded.alt), 201)
  })
}

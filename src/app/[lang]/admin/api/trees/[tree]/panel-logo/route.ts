import { json } from '../../../../../../../admin/authenticated.ts'
import { answered, caller, limitedBody } from '../../../../../../../admin/requests.ts'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ tree: string }> }

export async function GET(request: Request, { params }: Context): Promise<Response> {
  const who = await caller(request)
  if (who instanceof Response) return who
  const { tree } = await params
  return answered(() => json(who.drafts.panelLogoState(who.account, tree)))
}

export async function PUT(request: Request, { params }: Context): Promise<Response> {
  const who = await caller(request)
  if (who instanceof Response) return who
  const { tree } = await params
  return answered(async () => {
    who.drafts.permitted(who.account, tree, 'edit')
    const body = await limitedBody(request)
    if (body instanceof Response) return body
    return json(await who.drafts.setPanelLogo(who.account, tree, body))
  })
}

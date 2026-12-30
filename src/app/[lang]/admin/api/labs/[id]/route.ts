import { authenticated, bodyOf, json, refuse } from '../../../../../../admin/authenticated.ts'
import { store } from '../../../../../../config.ts'
import { isLabError, type LabChange } from '../../../../../../store/labs.ts'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Context): Promise<Response> {
  const session = await authenticated(request)
  if (session instanceof Response) return session
  if (!session.account.administrator) return refuse(403, 'forbidden')
  const body = await bodyOf(request)
  if (!body) return refuse(422, 'malformed')
  const { id } = await params
  const change: LabChange = {
    name: body.name,
    active: body.active,
    image: body.image,
  }
  try {
    const lab = await (await store()).labs.update(session.account, id, change)
    return json(lab)
  } catch (error) {
    if (isLabError(error)) return refuse(error.status, error.message, error.field)
    throw error
  }
}

export async function DELETE(request: Request, { params }: Context): Promise<Response> {
  const session = await authenticated(request)
  if (session instanceof Response) return session
  if (!session.account.administrator) return refuse(403, 'forbidden')
  const { id } = await params
  try {
    await (await store()).labs.delete(session.account, id)
    return json(undefined, 204)
  } catch (error) {
    if (isLabError(error)) {
      if (error.status === 409 && error.details) {
        return json({ error: error.message, accounts: error.details.accounts, trees: error.details.trees }, 409)
      }
      return refuse(error.status, error.message, error.field)
    }
    throw error
  }
}

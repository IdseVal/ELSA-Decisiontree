import { authenticated, bodyOf, json, refuse } from '../../../../../admin/authenticated.ts'
import { store } from '../../../../../config.ts'
import { isLabError } from '../../../../../store/labs.ts'

export const dynamic = 'force-dynamic'

export async function GET(request: Request): Promise<Response> {
  const session = await authenticated(request)
  if (session instanceof Response) return session
  if (!session.account.administrator) return refuse(403, 'forbidden')
  return json((await store()).labs.adminAll())
}

export async function POST(request: Request): Promise<Response> {
  const session = await authenticated(request)
  if (session instanceof Response) return session
  if (!session.account.administrator) return refuse(403, 'forbidden')
  const body = await bodyOf(request)
  if (!body) return refuse(422, 'malformed')
  try {
    const lab = await (await store()).labs.create(session.account, body.name)
    return json(lab, 201)
  } catch (error) {
    if (isLabError(error)) return refuse(error.status, error.message, error.field)
    throw error
  }
}

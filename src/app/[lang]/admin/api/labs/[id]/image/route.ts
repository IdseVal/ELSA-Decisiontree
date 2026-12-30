import { authenticated, json, refuse } from '../../../../../../../admin/authenticated.ts'
import { uploadedLogo } from '../../../../../../../admin/requests.ts'
import { store } from '../../../../../../../config.ts'
import { isLabError } from '../../../../../../../store/labs.ts'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await authenticated(request, { upload: true })
  if (session instanceof Response) return session
  if (!session.account.administrator) return refuse(403, 'forbidden')
  const uploaded = await uploadedLogo(request)
  if (uploaded instanceof Response) return uploaded
  const { id } = await params
  try {
    const lab = await (await store()).labs.uploadImage(session.account, id, uploaded.bytes, uploaded.name)
    return json(lab)
  } catch (error) {
    if (isLabError(error)) return refuse(error.status, error.message, error.field)
    throw error
  }
}

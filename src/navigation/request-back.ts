import { headers } from 'next/headers'
import { REQUEST_PATH_HEADER } from '../url.ts'
import { extractFromParam, sameOriginReferrerPath } from './back-context.ts'

export interface RequestBackContext {
  readonly currentPath: string
  readonly fromParam: string | null
  readonly referrerPath: string | null
}

function firstParam(value: string | string[] | undefined): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value[0] ?? null
  return null
}

export async function requestBackContext(
  explicitFrom?: string | string[] | undefined,
): Promise<RequestBackContext> {
  const headerList = await headers()
  const currentPath = headerList.get(REQUEST_PATH_HEADER) ?? '/'
  const forwardedHost = headerList.get('x-forwarded-host')?.split(',')[0]?.trim()
  const host = forwardedHost || headerList.get('host')
  const fromParam = firstParam(explicitFrom) ?? extractFromParam(currentPath)
  const referrerPath = sameOriginReferrerPath(headerList.get('referer'), host)
  return { currentPath, fromParam, referrerPath }
}

export interface Answer {
  status: number
  body: {
    id?: string
    error?: string
    field?: string | null
    violations?: { keyPath: string }[]
    accounts?: number
    trees?: number
  } | null
}

async function parseAnswer(response: Response): Promise<Answer> {
  const text = await response.text()
  let parsed: Answer['body'] = null
  try {
    parsed = text ? (JSON.parse(text) as Answer['body']) : null
  } catch {
    parsed = null
  }
  return { status: response.status, body: parsed }
}

export async function send(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  body?: unknown,
): Promise<Answer | null> {
  try {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    })
    return await parseAnswer(response)
  } catch {
    return null
  }
}

export async function upload(url: string, file: File): Promise<Answer | null> {
  try {
    const form = new FormData()
    form.append('file', file)
    const response = await fetch(url, {
      method: 'POST',
      body: form,
      credentials: 'same-origin',
    })
    return await parseAnswer(response)
  } catch {
    return null
  }
}

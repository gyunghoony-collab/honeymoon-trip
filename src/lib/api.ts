export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; raw?: Blob } = {}): Promise<T> {
  const headers: Record<string, string> = { 'x-hm': '1' }
  let body: BodyInit | undefined
  if (opts.raw) {
    body = opts.raw
    headers['content-type'] = opts.raw.type || 'application/octet-stream'
  } else if (opts.body !== undefined) {
    body = JSON.stringify(opts.body)
    headers['content-type'] = 'application/json'
  }
  const res = await fetch(path, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body, credentials: 'same-origin' })
  const isJson = res.headers.get('content-type')?.includes('json')
  const data = isJson ? await res.json() : undefined
  if (!res.ok) throw new ApiError(res.status, data?.error || data?.message || `요청 실패 (${res.status})`)
  return data as T
}

// Read at most the permitted number of bytes, even without Content-Length.
export async function boundedJson(response: Response, maxBytes: number): Promise<unknown> {
  const declared = Number(response.headers.get('content-length'))
  if (declared > maxBytes) {
    await response.body?.cancel()
    throw Error('Response exceeds size limit')
  }
  const reader = response.body?.getReader()
  if (!reader) throw Error('Missing response body')
  const decoder = new TextDecoder()
  const parts: string[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        throw Error('Response exceeds size limit')
      }
      parts.push(decoder.decode(value, { stream: true }))
    }
    parts.push(decoder.decode())
    return JSON.parse(parts.join('')) as unknown
  } finally {
    reader.releaseLock()
  }
}

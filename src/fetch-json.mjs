export const headers = { "User-Agent": "SkateMatch-MVP/0.1 (catalog synchronization)" }

export async function fetchJson(url, attempt = 1, extraHeaders = {}) {
  try {
    const response = await fetch(url, {
      headers: { ...headers, ...extraHeaders },
      signal: AbortSignal.timeout(45_000)
    })
    if (response.ok) return response.json()
    if (attempt < 3 && (response.status === 429 || response.status >= 500)) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, attempt * 1_500))
      return fetchJson(url, attempt + 1, extraHeaders)
    }
    throw new Error(`${response.status} ${response.statusText} · ${url}`)
  } catch (error) {
    const retryable = error.name === "AbortError"
      || error.name === "TimeoutError"
      || /aborted|fetch failed|network|timeout/i.test(error.message)
    if (attempt < 3 && retryable) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, attempt * 1_500))
      return fetchJson(url, attempt + 1, extraHeaders)
    }
    throw error
  }
}

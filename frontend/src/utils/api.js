const BASE = '/api'

async function req(path, opts = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json', ...opts.headers },
    ...opts,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }))
    throw new Error(err.error || res.statusText)
  }
  return res.json()
}

// ---- Health ----
export const getHealth = () => req('/health')

// ---- Models ----
export const listModels = () => req('/models')
export const listInstalled = () => req('/models/installed')
export const getModelInfo = (name) => req(`/models/${encodeURIComponent(name)}/info`)
export const deleteModel = (name) => req(`/models/${encodeURIComponent(name)}`, { method: 'DELETE' })

export function pullModelStream(name, onChunk) {
  return fetch(`${BASE}/models/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  }).then(async (res) => {
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const text = decoder.decode(value)
      for (const line of text.split('\n')) {
        if (line.startsWith('data: ')) {
          try { onChunk(JSON.parse(line.slice(6))) } catch {}
        }
      }
    }
  })
}

// ---- Chat ----
export const createConversation = (body) => req('/chat/conversations', { method: 'POST', body: JSON.stringify(body) })
export const listConversations = () => req('/chat/conversations')
export const getConversation = (id) => req(`/chat/conversations/${id}`)
export const deleteConversation = (id) => req(`/chat/conversations/${id}`, { method: 'DELETE' })
export const exportConversation = (id) => req(`/chat/conversations/${id}/export`)

export function chatStream(body, onToken, onDone, onError) {
  return fetch(`${BASE}/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(async (res) => {
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const text = decoder.decode(value)
      for (const line of text.split('\n')) {
        if (!line.startsWith('data: ')) continue
        try {
          const data = JSON.parse(line.slice(6))
          if (data.error) { onError?.(data.error); return }
          if (data.type === 'token') onToken(data.content)
          if (data.type === 'done') onDone?.(data.metrics)
        } catch {}
      }
    }
  }).catch(onError)
}

// ---- Benchmark ----
export const getBenchmarkCategories = () => req('/benchmark/categories')
export const getBenchmarkPrompts = () => req('/benchmark/prompts')

export function runBenchmarkStream(body, onProgress, onDone, onError) {
  return fetch(`${BASE}/benchmark/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(async (res) => {
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const text = decoder.decode(value)
      for (const line of text.split('\n')) {
        if (!line.startsWith('data: ')) continue
        try {
          const data = JSON.parse(line.slice(6))
          if (data.type === 'progress') onProgress?.(data)
          if (data.type === 'done') onDone?.(data)
          if (data.type === 'error') onError?.(data.message)
        } catch {}
      }
    }
  }).catch(onError)
}

// ---- Results ----
export const listResults = () => req('/results')
export const getResult = (id) => req(`/results/${id}`)

// ---- System ----
export const getSystemStats = () => req('/system/stats')
export const getSystemInfo = () => req('/system/info')
export const getStorageStats = () => req('/system/storage')

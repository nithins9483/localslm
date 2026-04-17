import { create } from 'zustand'

export const useStore = create((set, get) => ({
  // Selected model for chat
  activeModel: 'llama3:8b',
  setActiveModel: (m) => set({ activeModel: m }),

  // Installed models cache
  installedModels: [],
  setInstalledModels: (models) => set({ installedModels: models }),

  // Ollama connection
  ollamaConnected: false,
  setOllamaConnected: (v) => set({ ollamaConnected: v }),

  // Active conversation
  activeConvId: null,
  setActiveConvId: (id) => set({ activeConvId: id }),

  // Conversations list
  conversations: [],
  setConversations: (convs) => set({ conversations: convs }),
  addConversation: (conv) => set((s) => ({ conversations: [conv, ...s.conversations] })),
  removeConversation: (id) => set((s) => ({
    conversations: s.conversations.filter(c => c.id !== id),
    activeConvId: s.activeConvId === id ? null : s.activeConvId,
  })),

  // Benchmark state
  benchmarkRunning: false,
  benchmarkProgress: null,
  latestBenchmarkResult: null,
  setBenchmarkRunning: (v) => set({ benchmarkRunning: v }),
  setBenchmarkProgress: (p) => set({ benchmarkProgress: p }),
  setLatestBenchmarkResult: (r) => set({ latestBenchmarkResult: r }),

  // System stats
  systemStats: null,
  setSystemStats: (s) => set({ systemStats: s }),

  // Chat settings
  chatSettings: {
    temperature: 0.7,
    topP: 0.9,
    maxTokens: 2048,
    systemPrompt: '',
  },
  setChatSettings: (s) => set((prev) => ({
    chatSettings: { ...prev.chatSettings, ...s }
  })),
}))

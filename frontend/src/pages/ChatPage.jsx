import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Send, Plus, Trash2, Settings, Download,
  ChevronDown, User, Bot, Copy, Check,
  RotateCcw, MessageSquare
} from 'lucide-react'
import { useStore } from '../store/useStore.js'
import {
  createConversation, listConversations, getConversation,
  deleteConversation, exportConversation, chatStream, listModels
} from '../utils/api.js'
import styles from './ChatPage.module.css'

function renderContent(text) {
  // Basic markdown-like rendering
  const lines = text.split('\n')
  const result = []
  let inCode = false
  let codeLang = ''
  let codeLines = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.startsWith('```')) {
      if (!inCode) {
        inCode = true
        codeLang = line.slice(3).trim()
        codeLines = []
      } else {
        result.push(
          <pre key={i} className={styles.codeBlock}>
            <div className={styles.codeLang}>{codeLang || 'code'}</div>
            <code>{codeLines.join('\n')}</code>
          </pre>
        )
        inCode = false
        codeLines = []
      }
      continue
    }
    if (inCode) { codeLines.push(line); continue }

    let processed = line
      .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')

    if (line === '') {
      result.push(<br key={i} />)
    } else {
      result.push(
        <p key={i} dangerouslySetInnerHTML={{ __html: processed }} />
      )
    }
  }
  return <div className={`prose ${styles.prose}`}>{result}</div>
}

const QUICK_MODELS = ['llama3:8b', 'mistral:7b', 'phi3:mini', 'gemma2:2b', 'codellama:7b']

export default function ChatPage() {
  const { convId } = useParams()
  const navigate = useNavigate()
  const {
    activeModel, setActiveModel,
    conversations, setConversations, addConversation, removeConversation,
    chatSettings, setChatSettings,
  } = useStore()

  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamingText, setStreamingText] = useState('')
  const [lastMetrics, setLastMetrics] = useState(null)
  const [showSettings, setShowSettings] = useState(false)
  const [installedModels, setInstalledModels] = useState([])
  const [copiedId, setCopiedId] = useState(null)

  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  const abortRef = useRef(null)

  // Load conversations list
  useEffect(() => {
    listConversations().then(setConversations).catch(() => {})
    listModels().then(d => setInstalledModels(d.models?.filter(m => m.installed) || [])).catch(() => {})
  }, [])

  // Load conversation messages when convId changes
  useEffect(() => {
    if (!convId) { setMessages([]); return }
    getConversation(convId).then(data => {
      if (data.messages) setMessages(data.messages)
    }).catch(() => {})
  }, [convId])

  // Auto-scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamingText])

  const handleNewChat = async () => {
    try {
      const conv = await createConversation({
        model: activeModel,
        title: 'New Chat',
        system_prompt: chatSettings.systemPrompt,
      })
      addConversation(conv)
      setMessages([])
      navigate(`/chat/${conv.id}`)
    } catch (e) {
      console.error(e)
    }
  }

  const handleDeleteConv = async (id, e) => {
    e.preventDefault(); e.stopPropagation()
    await deleteConversation(id).catch(() => {})
    removeConversation(id)
    if (convId === id) { navigate('/chat'); setMessages([]) }
  }

  const handleExport = async () => {
    if (!convId) return
    const data = await exportConversation(convId)
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url
    a.download = `conversation-${convId.slice(0, 8)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleSend = async () => {
    if (!input.trim() || streaming) return

    let currentConvId = convId
    if (!currentConvId) {
      try {
        const conv = await createConversation({
          model: activeModel,
          title: input.slice(0, 40),
          system_prompt: chatSettings.systemPrompt,
        })
        addConversation(conv)
        currentConvId = conv.id
        navigate(`/chat/${conv.id}`, { replace: true })
      } catch (e) { return }
    }

    const userMsg = { id: Date.now().toString(), role: 'user', content: input }
    const allMessages = [...messages, userMsg]
    setMessages(allMessages)
    setInput('')
    setStreaming(true)
    setStreamingText('')

    const historyForAPI = allMessages.map(m => ({ role: m.role, content: m.content }))

    await chatStream(
      {
        conversation_id: currentConvId,
        model: activeModel,
        messages: historyForAPI,
        system_prompt: chatSettings.systemPrompt,
        temperature: chatSettings.temperature,
        top_p: chatSettings.topP,
        max_tokens: chatSettings.maxTokens,
        save: true,
      },
      (token) => setStreamingText(prev => prev + token),
      (metrics) => {
        setLastMetrics(metrics)
        setStreaming(false)
        setMessages(prev => [
          ...prev,
          {
            id: Date.now().toString() + '_ai',
            role: 'assistant',
            content: streamingText + (typeof token === 'string' ? token : ''),
            metrics,
          }
        ])
        setStreamingText('')
      },
      (err) => {
        setStreaming(false)
        setStreamingText('')
        setMessages(prev => [...prev, {
          id: Date.now() + '_err',
          role: 'assistant',
          content: `⚠️ Error: ${err}`,
        }])
      }
    )
  }

  // Fix: capture streaming text correctly
  useEffect(() => {
    if (!streaming && streamingText) {
      setMessages(prev => [
        ...prev,
        { id: Date.now() + '_ai', role: 'assistant', content: streamingText, metrics: lastMetrics }
      ])
      setStreamingText('')
    }
  }, [streaming])

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const modelOptions = installedModels.length > 0
    ? installedModels.map(m => m.name || m)
    : QUICK_MODELS

  return (
    <div className={styles.root}>
      {/* Conversation Sidebar */}
      <aside className={styles.convSidebar}>
        <div className={styles.convHeader}>
          <span className={styles.convTitle}>Conversations</span>
          <button className={styles.newBtn} onClick={handleNewChat} title="New chat">
            <Plus size={14} />
          </button>
        </div>
        <div className={styles.convList}>
          {conversations.length === 0 && (
            <div className={styles.emptyConvs}>
              <MessageSquare size={24} />
              <p>No conversations yet</p>
            </div>
          )}
          {conversations.map(conv => (
            <div
              key={conv.id}
              className={`${styles.convItem} ${convId === conv.id ? styles.convItemActive : ''}`}
              onClick={() => navigate(`/chat/${conv.id}`)}
            >
              <div className={styles.convItemTitle}>{conv.title}</div>
              <div className={styles.convItemMeta}>
                <span className={styles.convModel}>{conv.model?.split(':')[0]}</span>
                <button
                  className={styles.convDelete}
                  onClick={(e) => handleDeleteConv(conv.id, e)}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Chat Main */}
      <div className={styles.chatMain}>
        {/* Toolbar */}
        <div className={styles.toolbar}>
          <div className={styles.modelPicker}>
            <Bot size={14} className={styles.modelIcon} />
            <select
              value={activeModel}
              onChange={e => setActiveModel(e.target.value)}
              className={styles.modelSelect}
            >
              {modelOptions.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <ChevronDown size={12} className={styles.chevron} />
          </div>

          <div className={styles.toolbarRight}>
            {lastMetrics && (
              <div className={styles.metricsBadge}>
                <span>{lastMetrics.tokens_per_second?.toFixed(1)} t/s</span>
                <span className={styles.metricsDot}>·</span>
                <span>{lastMetrics.total_time_ms?.toFixed(0)}ms</span>
              </div>
            )}
            <button
              className={`${styles.iconBtn} ${showSettings ? styles.iconBtnActive : ''}`}
              onClick={() => setShowSettings(s => !s)}
              title="Settings"
            >
              <Settings size={14} />
            </button>
            {convId && (
              <button className={styles.iconBtn} onClick={handleExport} title="Export">
                <Download size={14} />
              </button>
            )}
            {convId && (
              <button className={styles.iconBtn} onClick={handleNewChat} title="New chat">
                <Plus size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Settings Panel */}
        {showSettings && (
          <div className={styles.settingsPanel}>
            <div className={styles.settingRow}>
              <label>System Prompt</label>
              <textarea
                value={chatSettings.systemPrompt}
                onChange={e => setChatSettings({ systemPrompt: e.target.value })}
                placeholder="You are a helpful assistant..."
                className={styles.systemInput}
                rows={2}
              />
            </div>
            <div className={styles.settingRow}>
              <label>Temperature <span>{chatSettings.temperature}</span></label>
              <input
                type="range" min="0" max="2" step="0.05"
                value={chatSettings.temperature}
                onChange={e => setChatSettings({ temperature: +e.target.value })}
                className={styles.slider}
              />
            </div>
            <div className={styles.settingRow}>
              <label>Top P <span>{chatSettings.topP}</span></label>
              <input
                type="range" min="0" max="1" step="0.05"
                value={chatSettings.topP}
                onChange={e => setChatSettings({ topP: +e.target.value })}
                className={styles.slider}
              />
            </div>
            <div className={styles.settingRow}>
              <label>Max Tokens <span>{chatSettings.maxTokens}</span></label>
              <input
                type="range" min="128" max="4096" step="128"
                value={chatSettings.maxTokens}
                onChange={e => setChatSettings({ maxTokens: +e.target.value })}
                className={styles.slider}
              />
            </div>
          </div>
        )}

        {/* Messages */}
        <div className={styles.messages}>
          {messages.length === 0 && !streaming && (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>◈</div>
              <h2>Private AI, zero cloud</h2>
              <p>Your conversations never leave this machine.</p>
              <div className={styles.emptyChips}>
                {['Explain quantum entanglement', 'Write a Python web scraper', 'Summarize the GDPR in plain English'].map(t => (
                  <button key={t} className={styles.chip} onClick={() => { setInput(t); inputRef.current?.focus() }}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map(msg => (
            <div
              key={msg.id}
              className={`${styles.message} ${msg.role === 'user' ? styles.userMsg : styles.assistantMsg} animate-fade`}
            >
              <div className={styles.msgAvatar}>
                {msg.role === 'user' ? <User size={13} /> : <Bot size={13} />}
              </div>
              <div className={styles.msgBody}>
                <div className={styles.msgContent}>
                  {msg.role === 'assistant' ? renderContent(msg.content) : (
                    <p>{msg.content}</p>
                  )}
                </div>
                {msg.metrics && (
                  <div className={styles.msgMetrics}>
                    <span>{msg.metrics.tokens_per_second?.toFixed(1)} t/s</span>
                    <span>·</span>
                    <span>{msg.metrics.total_time_ms?.toFixed(0)}ms</span>
                    <span>·</span>
                    <span>{msg.metrics.tokens_generated} tokens</span>
                  </div>
                )}
              </div>
              <button
                className={styles.copyBtn}
                onClick={() => handleCopy(msg.id, msg.content)}
              >
                {copiedId === msg.id ? <Check size={12} /> : <Copy size={12} />}
              </button>
            </div>
          ))}

          {streaming && (
            <div className={`${styles.message} ${styles.assistantMsg} animate-fade`}>
              <div className={styles.msgAvatar}><Bot size={13} /></div>
              <div className={styles.msgBody}>
                <div className={styles.msgContent}>
                  {streamingText ? renderContent(streamingText) : (
                    <div className={styles.thinkingDots}>
                      <span /><span /><span />
                    </div>
                  )}
                  <span className={`${styles.cursor} animate-blink`} />
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className={styles.inputArea}>
          <div className={styles.inputBox}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Message ${activeModel.split(':')[0]}…`}
              className={styles.textarea}
              rows={1}
              disabled={streaming}
            />
            <button
              className={`${styles.sendBtn} ${(!input.trim() || streaming) ? styles.sendDisabled : ''}`}
              onClick={handleSend}
              disabled={!input.trim() || streaming}
            >
              {streaming
                ? <span className={`${styles.spinner} animate-spin`} />
                : <Send size={14} />
              }
            </button>
          </div>
          <p className={styles.inputHint}>Enter to send · Shift+Enter for newline · All data stays local</p>
        </div>
      </div>
    </div>
  )
}

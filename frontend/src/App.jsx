import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/shared/Layout.jsx'
import ChatPage from './pages/ChatPage.jsx'
import BenchmarkPage from './pages/BenchmarkPage.jsx'
import ModelsPage from './pages/ModelsPage.jsx'
import ResultsPage from './pages/ResultsPage.jsx'
import SystemPage from './pages/SystemPage.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/chat" replace />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/chat/:convId" element={<ChatPage />} />
          <Route path="/benchmark" element={<BenchmarkPage />} />
          <Route path="/models" element={<ModelsPage />} />
          <Route path="/results" element={<ResultsPage />} />
          <Route path="/results/:runId" element={<ResultsPage />} />
          <Route path="/system" element={<SystemPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

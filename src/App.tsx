import { BrowserRouter, Route, Routes } from 'react-router-dom'
import ScrollToTop from './components/layout/ScrollToTop'
import HomePage from './pages/HomePage'
import HappyMomentsPage from './pages/HappyMomentsPage'
import LetItGoPage from './pages/LetItGoPage'
import NotFoundPage from './pages/NotFoundPage'
import PlaygroundPage from './pages/PlaygroundPage'

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/let-it-go" element={<LetItGoPage />} />
        <Route path="/happy-moments" element={<HappyMomentsPage />} />
        <Route path="/playroom" element={<PlaygroundPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}

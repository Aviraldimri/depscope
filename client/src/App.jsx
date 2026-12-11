import { Routes, Route } from 'react-router-dom';
import Home from './pages/Home';

// TODO (build with Code0): Login, Register, Projects, ProjectDetail (scan + history), ScanDetail
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
    </Routes>
  );
}

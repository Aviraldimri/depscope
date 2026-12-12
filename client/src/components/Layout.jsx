import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import Footer from './Footer';

// The frame around every page. <Outlet /> is where the current page is drawn.
export default function Layout() {
  return (
    <div className="app">
      <Navbar />
      <main className="main">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

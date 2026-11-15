import { useRef, useState } from "react";
import { Outlet } from "react-router-dom";
import Navbar from "../components/Navbar.jsx";
import Sidebar from "../components/Sidebar.jsx";

const DashboardLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const openSidebar = () => setIsSidebarOpen(true);
  const closeSidebar = () => setIsSidebarOpen(false);

  return (
    <div className="flex min-h-screen overflow-x-clip bg-background">
      <Sidebar isOpen={isSidebarOpen} onClose={closeSidebar} menuButtonRef={menuButtonRef} />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <Navbar menuButtonRef={menuButtonRef} onMenuClick={openSidebar} isSidebarOpen={isSidebarOpen} />
        <main id="main-content" className="min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;

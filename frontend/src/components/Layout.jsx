import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Bell,
  CalendarClock,
  ClipboardList,
  Clock3,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Share2,
  Timer,
  Users,
  BarChart3,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import NotificationBell from "./NotificationBell";
import rosLogo from "../images/aurozelogo.png";

const links = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/tasks", label: "Task Management", icon: ClipboardList },
  { to: "/hours", label: "My Working Hours", icon: Clock3 },
  { to: "/attendance", label: "Attendance", icon: CalendarClock },
  { to: "/overtime", label: "Overtime", icon: Timer },
  { to: "/social", label: "Social Media Management", icon: Share2 },
  { to: "/users", label: "Users", icon: Users, admin: true },
  { to: "/reports", label: "Reports", icon: BarChart3, admin: true },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/settings", label: "Settings", icon: Settings },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { unread } = useNotifications();

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  async function onLogout() {
    await logout();
    navigate("/login");
  }

  const nav = links.filter((l) => !l.admin || user?.role === "ADMIN");

  return (
    <div className="min-h-dvh bg-slate-50">
      {open && (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(18.5rem,88vw)] flex-col border-r border-slate-100 bg-white p-5 pt-[max(1.25rem,env(safe-area-inset-top))] transition-transform duration-200 lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="mb-6">
          <div className="mb-4 flex items-start justify-between gap-2">
            <img
              src={rosLogo}
              alt="AUROZE"
              className="h-14 w-auto max-w-[11rem] object-contain object-left"
            />
            <button type="button" className="rounded-xl p-2 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation">
              <X size={18} />
            </button>
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">ROS Workspace</p>
        </div>
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto pb-6">
          {nav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium ${
                    isActive ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50"
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <Icon size={18} />
                  {item.label}
                </span>
                {item.to === "/notifications" && unread > 0 && (
                  <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] text-white">{unread}</span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </aside>
      <div className="min-w-0 w-full lg:pl-[18.5rem]">
        <header className="sticky top-0 z-30 flex w-full items-center gap-3 border-b border-slate-100 bg-white/95 px-3 py-2.5 backdrop-blur sm:px-4 pt-[max(0.6rem,env(safe-area-inset-top))]">
          <button type="button" className="rounded-xl p-2 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu size={22} />
          </button>
          <p className="hidden text-sm text-slate-500 lg:block">Asia/Colombo</p>
          <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
            <NotificationBell />
            <div className="min-w-0 text-right">
              <p className="truncate text-sm font-semibold max-w-[42vw] sm:max-w-none">{user?.fullName}</p>
              <p className="text-xs text-slate-500">{user?.role === "ADMIN" ? "Administrator" : "Employee"}</p>
            </div>
            <button className="btn-secondary px-3" onClick={onLogout} aria-label="Sign out">
              <LogOut size={16} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>
        <main className="safe-bottom p-3 sm:p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

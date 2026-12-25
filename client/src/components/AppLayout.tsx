import {
  Bot,
  LayoutDashboard,
  MessageSquare,
  Radio,
  Shield,
  Trophy,
  User,
} from 'lucide-react';
import { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Navbar } from './Navbar';

const SIDEBAR_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/match/ind-aus-t20', label: 'Match Centre', icon: Radio },
  { to: '/predictions', label: 'Predictions', icon: Trophy },
  { to: '/chat', label: 'Fan Chat', icon: MessageSquare },
  { to: '/assistant', label: 'AI Assistant', icon: Bot },
  { to: '/admin', label: 'Admin Sim', icon: Shield },
  { to: '/profile', label: 'Profile', icon: User },
];

export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#050811] text-slate-100">
      <Navbar />

      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6">
        <aside
          aria-label="Sidebar navigation"
          className="hidden w-56 shrink-0 lg:block"
        >
          <div className="sticky top-20 space-y-1 rounded-2xl border border-slate-800/90 bg-[#0b1224] p-3">
            {SIDEBAR_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'text-slate-300 border border-transparent hover:bg-slate-800/60 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </div>
        </aside>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

import { useEffect, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import clsx from 'clsx';
import {
  Activity,
  FolderKanban,
  GitBranch,
  Database,
  Swords,
  Grid3X3,
  Radar,
  Scale,
  LogOut,
  Search,
  ChevronDown,
} from 'lucide-react';
import type { ProjectDTO, UserDTO } from '@promptlab/shared';
import { useAppStore, type NavSection } from '../../store/useAppStore';
import { CommandPalette } from './CommandPalette';

interface AppShellProps {
  user: UserDTO;
  projects: ProjectDTO[];
  activeProject: ProjectDTO | null;
  dbMode: string;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  kbd: string;
  phase: number;
  icon: typeof Activity;
}> = [
  { id: 'command-center', label: 'Command Center', kbd: '⌘1', phase: 1, icon: Activity },
  { id: 'projects', label: 'Projects', kbd: '⌘2', phase: 1, icon: FolderKanban },
  { id: 'prompts', label: 'Prompt Lab', kbd: '⌘3', phase: 2, icon: GitBranch },
  { id: 'datasets', label: 'Datasets', kbd: '⌘4', phase: 2, icon: Database },
  { id: 'arena', label: 'The Arena', kbd: '⌘5', phase: 3, icon: Swords },
  { id: 'heatmap', label: 'Test Heatmap', kbd: '⌘6', phase: 5, icon: Grid3X3 },
  { id: 'radar', label: 'Regression Radar', kbd: '⌘7', phase: 5, icon: Radar },
  { id: 'judge-lab', label: 'Judge Lab', kbd: '⌘8', phase: 4, icon: Scale },
];

export function AppShell({
  user,
  projects,
  activeProject,
  dbMode,
  onLogout,
  children,
}: AppShellProps) {
  const {
    activeNav,
    setActiveNav,
    setActiveProjectId,
    setCmdkOpen,
    socketConnected,
    setSocketConnected,
    logs,
    pushLog,
  } = useAppStore();

  useEffect(() => {
    const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
    const socket = io(socketUrl, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      setSocketConnected(true);
    });
    socket.on('disconnect', () => {
      setSocketConnected(false);
    });
    socket.on('system:event', (payload: { type?: string; message?: string }) => {
      pushLog('ok', payload.type ?? 'SOCKET::EVENT', payload.message ?? 'Connected');
    });

    return () => {
      socket.disconnect();
    };
  }, [pushLog, setSocketConnected]);

  // Keyboard shortcuts Cmd/Ctrl + 1..8
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const num = Number(e.key);
      if (num >= 1 && num <= NAV_ITEMS.length) {
        const target = NAV_ITEMS[num - 1];
        if (target) {
          e.preventDefault();
          setActiveNav(target.id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setActiveNav]);

  return (
    <div className="flex min-h-screen w-full text-[#F4F7FF]">
      {/* SIDEBAR */}
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-white/10 bg-[#090A12]/90 px-3 py-4 backdrop-blur-xl">
        <div className="mb-4 flex items-center gap-3 border-b border-white/10 px-2 pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#C6FF3D]/60 bg-gradient-to-br from-[#C6FF3D]/25 to-[#19F0FF]/15 font-mono text-sm font-extrabold text-[#C6FF3D] shadow-glow-lime">
            PL
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-wider">PROMPTLAB</div>
            <div className="font-mono text-[10px] tracking-[0.2em] text-[#C6FF3D]">ARENA // OPS</div>
          </div>
        </div>

        <div className="px-2 pb-2 font-mono text-[10px] tracking-[0.18em] text-[#58627C]">
          MISSION CONTROL
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={clsx(
                  'group flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#19F0FF]',
                  active
                    ? 'border-[#C6FF3D]/40 bg-gradient-to-r from-[#C6FF3D]/15 to-[#19F0FF]/5 text-[#F4F7FF] shadow-[inset_3px_0_0_#C6FF3D]'
                    : 'border-transparent text-[#8B94AD] hover:border-white/10 hover:bg-white/[0.04] hover:text-[#F4F7FF]',
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={clsx(
                      'h-4 w-4 transition-colors',
                      active ? 'text-[#C6FF3D]' : 'text-[#6D7791] group-hover:text-[#19F0FF]',
                    )}
                  />
                  <span>{item.label}</span>
                </span>
                <span
                  className={clsx(
                    'rounded border px-1.5 py-0.5 font-mono text-[9.5px]',
                    active
                      ? 'border-[#C6FF3D]/40 text-[#C6FF3D]'
                      : 'border-white/10 bg-white/[0.03] text-[#5B647D]',
                  )}
                >
                  {item.kbd}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="mt-3 rounded-lg border border-[#19F0FF]/25 bg-[#0F1220]/90 p-3 font-mono text-[10.5px]">
          <div className="mb-1.5 flex items-center justify-between text-[#8B94AD]">
            <span>SOCKET</span>
            <span className={socketConnected ? 'font-bold text-[#C6FF3D]' : 'text-[#FFB020]'}>
              {socketConnected ? '● LIVE' : '○ RETRY'}
            </span>
          </div>
          <div className="mb-1.5 flex items-center justify-between text-[#8B94AD]">
            <span>DATABASE</span>
            <span className="font-semibold text-[#19F0FF] uppercase">{dbMode}</span>
          </div>
          <div className="flex items-center justify-between text-[#8B94AD]">
            <span>PROVIDERS</span>
            <span className="font-semibold text-[#D7DFEF]">3 + MOCK</span>
          </div>
        </div>
      </aside>

      {/* RIGHT COLUMN */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* TOP HUD BAR */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-white/10 bg-[#0A0B13]/85 px-6 backdrop-blur-xl">
          <div className="flex items-center gap-3 font-mono text-xs">
            <span className="hidden text-[#68728C] sm:inline">WORKSPACE /</span>
            <div className="relative flex items-center">
              <select
                aria-label="Active workspace"
                value={activeProject?.id ?? ''}
                onChange={(e) => {
                  setActiveProjectId(e.target.value);
                  const chosen = projects.find((p) => p.id === e.target.value);
                  if (chosen) pushLog('info', 'WORKSPACE::SWITCH', `Loaded ${chosen.slug}`);
                }}
                className="appearance-none rounded-md border border-white/15 bg-white/[0.06] py-1.5 pl-3 pr-8 font-mono text-xs font-bold text-[#F4F7FF] focus:border-[#19F0FF] focus:outline-none"
              >
                {projects.length === 0 ? (
                  <option value="" className="bg-[#0C0D15]">
                    No workspaces
                  </option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#0C0D15]">
                      {p.name}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[#8B94AD]" />
            </div>
            {activeProject && (
              <span className="hidden rounded border border-[#C6FF3D]/40 bg-[#C6FF3D]/12 px-2 py-0.5 text-[10.5px] font-bold uppercase text-[#C6FF3D] md:inline">
                {activeProject.environment}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 font-mono text-xs">
            <button
              type="button"
              onClick={() => setCmdkOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-[#C6D0E6] transition-colors hover:border-[#C6FF3D]/45 hover:text-[#F4F7FF]"
            >
              <Search className="h-3.5 w-3.5 text-[#8B94AD]" />
              <span className="hidden sm:inline">Quick Launch</span>
              <span className="rounded bg-[#C6FF3D]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#C6FF3D]">
                ⌘K
              </span>
            </button>

            <div className="hidden items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 md:flex">
              <span className="flex h-5 w-5 items-center justify-center rounded bg-[#19F0FF]/20 text-[10px] font-bold text-[#19F0FF]">
                {user.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="max-w-[120px] truncate text-[11px] text-[#D7DFEF]">{user.name}</span>
            </div>

            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-[#8B94AD] transition-colors hover:border-[#FF2E88]/50 hover:text-[#FF5AA3]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* MAIN CONTENT */}
        <main className="flex-1 overflow-y-auto px-6 py-6 pb-16">{children}</main>

        {/* PERSISTENT BOTTOM WORKER LOG TICKER */}
        <footer className="fixed bottom-0 left-60 right-0 z-20 flex h-8 items-center gap-3 border-t border-white/10 bg-[#06070C]/95 px-4 font-mono text-[10.5px] backdrop-blur-md">
          <span className="relative z-10 shrink-0 rounded bg-[#C6FF3D] px-2 py-0.5 text-[9.5px] font-extrabold tracking-wider text-[#07070B]">
            WORKER LOG
          </span>
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="animate-ticker gap-8 whitespace-nowrap text-[#8B94AD]">
              {[...logs, ...logs].map((ev, idx) => (
                <span key={`${ev.id}-${idx}`} className="inline-flex items-center gap-2">
                  <span className="text-[#55607B]">[{ev.ts}]</span>
                  <span
                    className={clsx(
                      'font-semibold',
                      ev.level === 'ok' && 'text-[#C6FF3D]',
                      ev.level === 'info' && 'text-[#19F0FF]',
                      ev.level === 'warn' && 'text-[#FFB020]',
                      ev.level === 'err' && 'text-[#FF5AA3]',
                    )}
                  >
                    {ev.tag}
                  </span>
                  <span>{ev.message}</span>
                </span>
              ))}
            </div>
          </div>
        </footer>
      </div>

      <CommandPalette projects={projects} activeProject={activeProject} />
    </div>
  );
}

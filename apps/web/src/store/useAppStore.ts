import { create } from 'zustand';

export type NavSection =
  | 'command-center'
  | 'projects'
  | 'prompts'
  | 'datasets'
  | 'arena'
  | 'heatmap'
  | 'radar'
  | 'judge-lab';

export interface WorkerLogEvent {
  id: string;
  ts: string;
  level: 'ok' | 'info' | 'warn' | 'err';
  tag: string;
  message: string;
}

interface AppState {
  activeNav: NavSection;
  activeProjectId: string | null;
  cmdkOpen: boolean;
  createProjectModalOpen: boolean;
  socketConnected: boolean;
  logs: WorkerLogEvent[];
  setActiveNav: (nav: NavSection) => void;
  setActiveProjectId: (id: string | null) => void;
  setCmdkOpen: (open: boolean) => void;
  setCreateProjectModalOpen: (open: boolean) => void;
  setSocketConnected: (connected: boolean) => void;
  pushLog: (level: WorkerLogEvent['level'], tag: string, message: string) => void;
}

function nowStamp(): string {
  return new Date().toTimeString().slice(0, 8);
}

export const useAppStore = create<AppState>((set) => ({
  activeNav: 'command-center',
  activeProjectId: null,
  cmdkOpen: false,
  createProjectModalOpen: false,
  socketConnected: false,
  logs: [
    {
      id: 'boot-1',
      ts: nowStamp(),
      level: 'info',
      tag: 'SYSTEM::BOOT',
      message: 'PROMPTLAB ARENA v1.0 Mission Control initialized',
    },
    {
      id: 'boot-2',
      ts: nowStamp(),
      level: 'ok',
      tag: 'PROVIDERS::READY',
      message: 'OpenAI · Anthropic · Gemini · Mock Arena adapter registry online',
    },
    {
      id: 'boot-3',
      ts: nowStamp(),
      level: 'info',
      tag: 'GATE::POLICY',
      message: 'Automated regression gate threshold armed (min avg >= 0.80)',
    },
  ],
  setActiveNav: (activeNav) => set({ activeNav }),
  setActiveProjectId: (activeProjectId) => set({ activeProjectId }),
  setCmdkOpen: (cmdkOpen) => set({ cmdkOpen }),
  setCreateProjectModalOpen: (createProjectModalOpen) => set({ createProjectModalOpen }),
  setSocketConnected: (socketConnected) => set({ socketConnected }),
  pushLog: (level, tag, message) =>
    set((state) => ({
      logs: [
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ts: nowStamp(), level, tag, message },
        ...state.logs,
      ].slice(0, 14),
    })),
}));

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateProjectInput, ProjectDTO } from '@promptlab/shared';
import { api, ApiClientError } from './lib/api';
import { useAppStore } from './store/useAppStore';
import { CyberBackdrop } from './components/fx/CyberBackdrop';
import { TerminalBootLoader } from './components/ui/TerminalSkeleton';
import { AppShell } from './components/layout/AppShell';
import { ProjectModal } from './components/projects/ProjectModal';
import { AuthPage } from './pages/AuthPage';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { PromptLabPage } from './pages/PromptLabPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { ArenaRunPage } from './pages/ArenaRunPage';
import { HeatmapPage } from './pages/HeatmapPage';
import { RegressionRadarPage } from './pages/RegressionRadarPage';
import { JudgeLabPage } from './pages/JudgeLabPage';

export function App() {
  const qc = useQueryClient();
  const {
    activeNav,
    activeProjectId,
    setActiveProjectId,
    createProjectModalOpen,
    setCreateProjectModalOpen,
    pushLog,
  } = useAppStore();

  const [editingProject, setEditingProject] = useState<ProjectDTO | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: api.health,
    retry: 1,
  });

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: api.auth.me,
    retry: false,
  });

  const user = meQuery.data?.user ?? null;

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: api.projects.list,
    enabled: Boolean(user),
  });

  const projects = projectsQuery.data?.projects ?? [];

  useEffect(() => {
    if (projects.length > 0 && !projects.some((p) => p.id === activeProjectId)) {
      setActiveProjectId(projects[0]!.id);
    } else if (projects.length === 0 && activeProjectId !== null) {
      setActiveProjectId(null);
    }
  }, [projects, activeProjectId, setActiveProjectId]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  const createMutation = useMutation({
    mutationFn: (body: CreateProjectInput) => api.projects.create(body),
    onSuccess: ({ project }) => {
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setActiveProjectId(project.id);
      setCreateProjectModalOpen(false);
      setModalError(null);
      pushLog('ok', 'WORKSPACE::CREATED', `Provisioned "${project.name}" (${project.environment})`);
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Failed to create workspace');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: CreateProjectInput }) =>
      api.projects.update(id, body),
    onSuccess: ({ project }) => {
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setEditingProject(null);
      setModalError(null);
      pushLog('info', 'WORKSPACE::UPDATED', `Updated "${project.name}" settings`);
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Failed to update workspace');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.projects.remove(id),
    onSuccess: ({ id }) => {
      void qc.invalidateQueries({ queryKey: ['projects'] });
      if (activeProjectId === id) setActiveProjectId(null);
      pushLog('warn', 'WORKSPACE::DELETED', `Removed workspace ${id}`);
    },
  });

  const logoutMutation = useMutation({
    mutationFn: api.auth.logout,
    onSuccess: () => {
      qc.setQueryData(['auth', 'me'], null);
      qc.removeQueries({ queryKey: ['projects'] });
      setActiveProjectId(null);
      pushLog('info', 'AUTH::LOGOUT', 'Operator session terminated');
    },
  });

  return (
    <>
      <CyberBackdrop />

      {meQuery.isLoading ? (
        <div className="flex min-h-screen items-center justify-center">
          <TerminalBootLoader label="BOOTING PROMPTLAB ARENA..." />
        </div>
      ) : !user ? (
        <AuthPage
          onSuccess={(authedUser) => {
            qc.setQueryData(['auth', 'me'], { user: authedUser });
            void qc.invalidateQueries({ queryKey: ['projects'] });
            pushLog('ok', 'AUTH::GRANTED', `Welcome back, ${authedUser.name}`);
          }}
        />
      ) : (
        <>
          <AppShell
            user={user}
            projects={projects}
            activeProject={activeProject}
            dbMode={healthQuery.data?.dbMode ?? 'mongodb'}
            onLogout={() => logoutMutation.mutate()}
          >
            {projectsQuery.isLoading ? (
              <TerminalBootLoader label="LOADING WORKSPACES..." />
            ) : activeNav === 'command-center' ? (
              <CommandCenterPage projects={projects} activeProject={activeProject} />
            ) : activeNav === 'projects' ? (
              <ProjectsPage
                projects={projects}
                activeProjectId={activeProject?.id ?? null}
                onEdit={(project) => {
                  setModalError(null);
                  setEditingProject(project);
                }}
                onDelete={(project) => deleteMutation.mutate(project.id)}
                deletingId={deleteMutation.isPending ? (deleteMutation.variables ?? null) : null}
              />
            ) : activeNav === 'prompts' ? (
              <PromptLabPage project={activeProject} />
            ) : activeNav === 'datasets' ? (
              <DatasetsPage project={activeProject} />
            ) : activeNav === 'arena' ? (
              <ArenaRunPage project={activeProject} />
            ) : activeNav === 'heatmap' ? (
              <HeatmapPage project={activeProject} />
            ) : activeNav === 'radar' ? (
              <RegressionRadarPage project={activeProject} />
            ) : (
              <JudgeLabPage project={activeProject} />
            )}
          </AppShell>

          <ProjectModal
            open={createProjectModalOpen || Boolean(editingProject)}
            initial={editingProject}
            loading={createMutation.isPending || updateMutation.isPending}
            error={modalError}
            onClose={() => {
              setCreateProjectModalOpen(false);
              setEditingProject(null);
              setModalError(null);
            }}
            onSubmit={(data) => {
              if (editingProject) {
                updateMutation.mutate({ id: editingProject.id, body: data });
              } else {
                createMutation.mutate(data);
              }
            }}
          />
        </>
      )}
    </>
  );
}
export default App;

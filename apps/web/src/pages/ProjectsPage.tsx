import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Check, CheckCircle2, Copy, FolderPlus, KeyRound, Pencil, Terminal, Trash2 } from 'lucide-react';
import type { ProjectDTO } from '@promptlab/shared';
import { api } from '../lib/api';
import { GlassPanel } from '../components/ui/GlassPanel';
import { NeonButton } from '../components/ui/NeonButton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState } from '../components/ui/TerminalSkeleton';
import { useAppStore } from '../store/useAppStore';

interface ProjectsPageProps {
  projects: ProjectDTO[];
  activeProjectId: string | null;
  onEdit: (project: ProjectDTO) => void;
  onDelete: (project: ProjectDTO) => void;
  deletingId: string | null;
}

export function ProjectsPage({
  projects,
  activeProjectId,
  onEdit,
  onDelete,
  deletingId,
}: ProjectsPageProps) {
  const qc = useQueryClient();
  const { setActiveProjectId, setCreateProjectModalOpen, pushLog } = useAppStore();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState('GitHub Actions CI');
  const [mintedRawKey, setMintedRawKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  const keysQuery = useQuery({
    queryKey: ['api-keys', activeProject?.id],
    queryFn: () => api.apiKeys.list(activeProject!.id),
    enabled: Boolean(activeProject),
  });

  const createKeyMutation = useMutation({
    mutationFn: () => api.apiKeys.create(activeProject!.id, { name: newKeyName.trim() }),
    onSuccess: ({ apiKey, rawKey }) => {
      void qc.invalidateQueries({ queryKey: ['api-keys', activeProject?.id] });
      setMintedRawKey(rawKey);
      setNewKeyName('');
      pushLog('ok', 'CI::KEY_MINTED', `Created API key "${apiKey.name}" (${apiKey.keyPrefix})`);
    },
  });

  const deleteKeyMutation = useMutation({
    mutationFn: (keyId: string) => api.apiKeys.remove(activeProject!.id, keyId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['api-keys', activeProject?.id] });
      pushLog('warn', 'CI::KEY_REVOKED', 'Revoked project CI API key');
    },
  });

  const handleMintKey = (e: FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim() || !activeProject) return;
    createKeyMutation.mutate();
  };

  const apiKeys = keysQuery.data?.apiKeys ?? [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="flex flex-col gap-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] tracking-[0.2em] text-[#19F0FF]">
            WORKSPACES // ISOLATED PROMPT &amp; REGRESSION ENVIRONMENTS
          </div>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">PROJECTS</h1>
            <StatusBadge tone="cyan">{projects.length} ACTIVE</StatusBadge>
          </div>
        </div>

        <NeonButton variant="lime" onClick={() => setCreateProjectModalOpen(true)}>
          <FolderPlus className="h-4 w-4" />
          New Workspace
        </NeonButton>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          title="No Project Workspaces Configured"
          description="Create your first project workspace to organize prompts, evaluation datasets, quality gates, and multi-model runs."
          actionLabel="Provision First Workspace"
          onAction={() => setCreateProjectModalOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project, idx) => {
            const isSelected = project.id === activeProjectId;
            return (
              <motion.div
                key={project.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.05 }}
              >
                <GlassPanel
                  accent={isSelected ? 'lime' : 'none'}
                  glow={isSelected}
                  className="flex h-full flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="truncate font-mono text-base font-bold text-[#F4F7FF]">
                            {project.name}
                          </h2>
                          {isSelected && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#C6FF3D]" />}
                        </div>
                        <div className="mt-0.5 font-mono text-[10.5px] text-[#66708A]">
                          /{project.slug}
                        </div>
                      </div>
                      <StatusBadge
                        tone={
                          project.environment === 'production'
                            ? 'lime'
                            : project.environment === 'staging'
                              ? 'cyan'
                              : 'amber'
                        }
                      >
                        {project.environment}
                      </StatusBadge>
                    </div>

                    <p className="mt-3 min-h-[42px] font-mono text-xs leading-relaxed text-[#949FB8]">
                      {project.description || 'No description provided for this workspace.'}
                    </p>

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-[#06070C]/75 p-2.5 text-center font-mono">
                      <div>
                        <div className="text-[9.5px] text-[#66708A]">GATE MIN</div>
                        <div className="mt-0.5 text-xs font-bold text-[#C6FF3D]">
                          {(project.defaultGateThreshold * 100).toFixed(0)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[9.5px] text-[#66708A]">MAX REGR</div>
                        <div className="mt-0.5 text-xs font-bold text-[#FF5AA3]">
                          {project.maxRegressionPct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[9.5px] text-[#66708A]">RUNS</div>
                        <div className="mt-0.5 text-xs font-bold text-[#19F0FF]">
                          {project.stats.runCount}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3.5">
                    <NeonButton
                      variant={isSelected ? 'cyan' : 'ghost'}
                      size="sm"
                      onClick={() => {
                        setActiveProjectId(project.id);
                        pushLog('info', 'WORKSPACE::ACTIVE', `Switched to ${project.slug}`);
                      }}
                    >
                      {isSelected ? 'Active' : 'Select'}
                    </NeonButton>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEdit(project)}
                        title="Edit workspace"
                        className="rounded-md border border-white/12 bg-white/[0.04] p-1.5 text-[#949FB8] transition-colors hover:border-[#19F0FF]/50 hover:text-[#19F0FF]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      {confirmId === project.id ? (
                        <NeonButton
                          variant="magenta"
                          size="sm"
                          loading={deletingId === project.id}
                          onClick={() => {
                            onDelete(project);
                            setConfirmId(null);
                          }}
                        >
                          Confirm
                        </NeonButton>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmId(project.id)}
                          title="Delete workspace"
                          className="rounded-md border border-white/12 bg-white/[0.04] p-1.5 text-[#949FB8] transition-colors hover:border-[#FF2E88]/50 hover:text-[#FF5AA3]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </GlassPanel>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* CI/CD & API KEYS HUB FOR ACTIVE WORKSPACE */}
      {activeProject && (
        <GlassPanel accent="cyan" className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
            <div>
              <div className="flex items-center gap-2 font-mono text-[10.5px] font-bold tracking-[0.2em] text-[#19F0FF]">
                <KeyRound className="h-3.5 w-3.5" />
                CI/CD REGRESSION GATE &amp; API KEYS // {activeProject.slug}
              </div>
              <p className="mt-1 font-mono text-xs text-[#8B94AD]">
                Mint a scoped key to trigger <code className="text-[#C6FF3D]">POST /api/v1/ci/run</code> or run the{' '}
                <code className="text-[#C6FF3D]">promptlab run</code> CLI inside GitHub Actions.
              </p>
            </div>

            <form onSubmit={handleMintKey} className="flex items-center gap-2">
              <input
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="Key label (e.g. GitHub CI)"
                className="rounded-lg border border-white/15 bg-[#06070C] px-3 py-2 font-mono text-xs text-white placeholder:text-[#5B647D] focus:border-[#19F0FF] focus:outline-none"
              />
              <NeonButton type="submit" variant="lime" size="sm" loading={createKeyMutation.isPending}>
                <KeyRound className="h-3.5 w-3.5" />
                Generate Key
              </NeonButton>
            </form>
          </div>

          {mintedRawKey && (
            <div className="mb-4 rounded-lg border border-[#C6FF3D]/60 bg-[#C6FF3D]/12 p-3.5 font-mono text-xs">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-bold text-[#C6FF3D]">
                  COPY THIS SECRET NOW — IT WILL NOT BE SHOWN AGAIN
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(mintedRawKey);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-[#C6FF3D]/50 bg-[#C6FF3D]/15 px-2.5 py-1 text-[10.5px] font-bold text-[#C6FF3D]"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'COPIED' : 'COPY KEY'}
                </button>
              </div>
              <code className="block break-all rounded bg-[#06070C] px-3 py-2 text-[#F4F7FF]">
                {mintedRawKey}
              </code>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="flex flex-col gap-2 lg:col-span-6">
              <div className="font-mono text-[10px] font-bold tracking-widest text-[#8B94AD]">
                ACTIVE KEYS ({apiKeys.length})
              </div>
              {apiKeys.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/12 bg-[#06070C]/50 p-4 font-mono text-xs text-[#68728C]">
                  No API keys generated for {activeProject.slug} yet.
                </div>
              ) : (
                apiKeys.map((k) => (
                  <div
                    key={k.id}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-[#06070C]/80 px-3.5 py-2.5 font-mono text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">{k.name}</div>
                      <div className="text-[10.5px] text-[#8B94AD]">
                        {k.keyPrefix} · {k.lastUsedAt ? `used ${new Date(k.lastUsedAt).toLocaleDateString()}` : 'never used'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteKeyMutation.mutate(k.id)}
                      className="rounded border border-white/10 p-1.5 text-[#8B94AD] hover:border-[#FF2E88]/50 hover:text-[#FF5AA3]"
                      title="Revoke key"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-col gap-2 lg:col-span-6">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-widest text-[#19F0FF]">
                <Terminal className="h-3.5 w-3.5" />
                CLI REGRESSION GATE COMMAND
              </div>
              <pre className="overflow-x-auto rounded-lg border border-white/10 bg-[#05060B] p-3.5 font-mono text-[11px] leading-relaxed text-[#D7DFEF]">
{`export PROMPTLAB_API_KEY="${mintedRawKey ?? 'pl_live_your_key_here'}"
promptlab run \\
  --project ${activeProject.slug} \\
  --prompt refund-policy-copilot \\
  --version latest \\
  --min-score ${activeProject.defaultGateThreshold} \\
  --max-regression ${activeProject.maxRegressionPct}`}
              </pre>
            </div>
          </div>
        </GlassPanel>
      )}
    </motion.div>
  );
}

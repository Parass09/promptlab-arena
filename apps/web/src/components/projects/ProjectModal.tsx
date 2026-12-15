import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { CreateProjectInput, ProjectDTO } from '@promptlab/shared';
import { NeonButton } from '../ui/NeonButton';
import { NeonInput, NeonSelect, NeonTextarea } from '../ui/NeonInput';

interface ProjectModalProps {
  open: boolean;
  initial?: ProjectDTO | null;
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (data: CreateProjectInput) => void;
}

export function ProjectModal({
  open,
  initial,
  loading = false,
  error,
  onClose,
  onSubmit,
}: ProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [environment, setEnvironment] = useState<'production' | 'staging' | 'sandbox'>('production');
  const [defaultGateThreshold, setDefaultGateThreshold] = useState('0.80');
  const [maxRegressionPct, setMaxRegressionPct] = useState('10');

  useEffect(() => {
    if (open) {
      setName(initial?.name ?? '');
      setDescription(initial?.description ?? '');
      setEnvironment(initial?.environment ?? 'production');
      setDefaultGateThreshold(String(initial?.defaultGateThreshold ?? 0.8));
      setMaxRegressionPct(String(initial?.maxRegressionPct ?? 10));
    }
  }, [open, initial]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      environment,
      defaultGateThreshold: Number(defaultGateThreshold),
      maxRegressionPct: Number(maxRegressionPct),
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#05060B]/80 px-4 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-[#19F0FF]/45 bg-[#0D0F1A]/95 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.85),0_0_32px_rgba(25,240,255,0.16)]"
          >
            <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <div className="font-mono text-[10px] tracking-[0.2em] text-[#19F0FF]">
                  WORKSPACE // {initial ? 'CONFIGURE' : 'PROVISION'}
                </div>
                <h2 className="mt-0.5 text-lg font-bold">
                  {initial ? 'Edit Project Workspace' : 'New Project Workspace'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/10 p-1.5 text-[#8B94AD] hover:border-white/25 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <NeonInput
                label="Workspace Name"
                placeholder="e.g. rag-citation-evaluator"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
              />

              <NeonTextarea
                label="Description"
                rows={3}
                placeholder="What prompts and evaluation criteria live in this workspace?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />

              <div className="grid grid-cols-3 gap-3">
                <NeonSelect
                  label="Environment"
                  value={environment}
                  onChange={(e) =>
                    setEnvironment(e.target.value as 'production' | 'staging' | 'sandbox')
                  }
                >
                  <option value="production" className="bg-[#0C0D15]">
                    production
                  </option>
                  <option value="staging" className="bg-[#0C0D15]">
                    staging
                  </option>
                  <option value="sandbox" className="bg-[#0C0D15]">
                    sandbox
                  </option>
                </NeonSelect>

                <NeonInput
                  label="Min Gate Score"
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={defaultGateThreshold}
                  onChange={(e) => setDefaultGateThreshold(e.target.value)}
                />

                <NeonInput
                  label="Max Regress %"
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={maxRegressionPct}
                  onChange={(e) => setMaxRegressionPct(e.target.value)}
                />
              </div>

              {error && (
                <div className="rounded-lg border border-[#FF2E88]/50 bg-[#FF2E88]/12 px-3 py-2 font-mono text-xs text-[#FF5AA3]">
                  {error}
                </div>
              )}

              <div className="mt-2 flex justify-end gap-2.5">
                <NeonButton type="button" variant="ghost" onClick={onClose}>
                  Cancel
                </NeonButton>
                <NeonButton type="submit" variant="lime" loading={loading}>
                  {initial ? 'Save Changes' : 'Create Workspace'}
                </NeonButton>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, Sparkles, Terminal, Zap } from 'lucide-react';
import type { UserDTO } from '@promptlab/shared';
import { api, ApiClientError } from '../lib/api';
import { GlassPanel } from '../components/ui/GlassPanel';
import { NeonButton } from '../components/ui/NeonButton';
import { NeonInput } from '../components/ui/NeonInput';
import { StatusBadge } from '../components/ui/StatusBadge';

interface AuthPageProps {
  onSuccess: (user: UserDTO) => void;
}

export function AuthPage({ onSuccess }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitAuth = async (payload: { mode: 'login' | 'signup'; name?: string; email: string; password: string }) => {
    setError(null);
    setLoading(true);
    try {
      const res =
        payload.mode === 'signup'
          ? await api.auth.signup({
              name: payload.name ?? '',
              email: payload.email,
              password: payload.password,
            })
          : await api.auth.login({
              email: payload.email,
              password: payload.password,
            });
      onSuccess(res.user);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to reach PROMPTLAB API. Ensure the backend server is running.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitAuth({ mode, name, email, password });
  };

  const handleDemoLogin = () => {
    setMode('login');
    setEmail('demo@promptlab.dev');
    setPassword('PromptLab123!');
    void submitAuth({
      mode: 'login',
      email: 'demo@promptlab.dev',
      password: 'PromptLab123!',
    });
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="grid w-full max-w-5xl grid-cols-1 items-center gap-8 lg:grid-cols-12">
        {/* LEFT HERO */}
        <motion.div
          initial={{ opacity: 0, x: -18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.45 }}
          className="flex flex-col gap-5 lg:col-span-7"
        >
          <StatusBadge tone="cyan" className="w-fit">
            <Terminal className="h-3 w-3" />
            SYSTEM BOOT // EVALUATION ENGINE v1.0
          </StatusBadge>

          <h1 className="text-5xl font-bold leading-[1.03] tracking-tight sm:text-6xl">
            PROMPTLAB{' '}
            <span className="text-[#C6FF3D] drop-shadow-[0_0_24px_rgba(198,255,61,0.45)]">
              ARENA
            </span>
          </h1>

          <p className="max-w-xl font-mono text-sm leading-relaxed text-[#949FB8]">
            Jest + Git + a Battle Arena for LLM prompts. Version templates, run parallel multi-model
            benchmarks, catch regressions with automated LLM-as-Judge gates, and track cost vs
            quality.
          </p>

          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              {
                icon: Zap,
                tone: '#C6FF3D',
                title: 'VERSUS ARENA',
                desc: 'Stream GPT-4o, Claude & Gemini side-by-side',
              },
              {
                icon: ShieldCheck,
                tone: '#19F0FF',
                title: 'QUALITY GATES',
                desc: 'Fail CI automatically on score regressions',
              },
              {
                icon: Sparkles,
                tone: '#FF2E88',
                title: 'JUDGE LAB',
                desc: 'Anti-bias rubrics + human agreement gauge',
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <GlassPanel key={feat.title} className="p-3.5">
                  <Icon className="mb-2 h-4 w-4" style={{ color: feat.tone }} />
                  <div className="font-mono text-[11px] font-bold tracking-wider">{feat.title}</div>
                  <div className="mt-1 font-mono text-[10.5px] leading-relaxed text-[#8B94AD]">
                    {feat.desc}
                  </div>
                </GlassPanel>
              );
            })}
          </div>
        </motion.div>

        {/* RIGHT AUTH CARD */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08 }}
          className="lg:col-span-5"
        >
          <GlassPanel accent="lime" glow className="p-6 sm:p-7">
            <div className="mb-5 flex rounded-lg border border-white/10 bg-[#06070C]/80 p-1 font-mono text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 rounded-md py-2 font-bold uppercase tracking-wider transition-all ${
                  mode === 'login'
                    ? 'bg-[#C6FF3D] text-[#07070B]'
                    : 'text-[#8B94AD] hover:text-white'
                }`}
              >
                Operator Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`flex-1 rounded-md py-2 font-bold uppercase tracking-wider transition-all ${
                  mode === 'signup'
                    ? 'bg-[#C6FF3D] text-[#07070B]'
                    : 'text-[#8B94AD] hover:text-white'
                }`}
              >
                New Account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {mode === 'signup' && (
                <NeonInput
                  label="Operator Name"
                  placeholder="Alex Rivera"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                />
              )}

              <NeonInput
                label="Email Address"
                type="email"
                placeholder="operator@promptlab.dev"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              <NeonInput
                label="Password"
                type="password"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === 'signup' ? 8 : 1}
                hint={mode === 'signup' ? 'Minimum 8 characters' : undefined}
              />

              {error && (
                <div className="rounded-lg border border-[#FF2E88]/50 bg-[#FF2E88]/12 px-3 py-2 font-mono text-xs text-[#FF5AA3]">
                  {error}
                </div>
              )}

              <NeonButton type="submit" variant="lime" size="lg" loading={loading} className="mt-1 w-full">
                {mode === 'login' ? 'Enter Mission Control' : 'Initialize Workspace'}
              </NeonButton>
            </form>

            <div className="my-5 flex items-center gap-3 font-mono text-[10px] text-[#5B647D]">
              <div className="h-px flex-1 bg-white/10" />
              <span>INSTANT SANDBOX ACCESS</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <NeonButton
              type="button"
              variant="cyan"
              size="md"
              loading={loading}
              onClick={handleDemoLogin}
              className="w-full"
            >
              Launch Demo Operator (demo@promptlab.dev)
            </NeonButton>
          </GlassPanel>
        </motion.div>
      </div>
    </div>
  );
}

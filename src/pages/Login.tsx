// ─────────────────────────────────────────────────────────────
// Acesso — conta virtual da simulação.
// Com Supabase configurado: autenticação por e-mail/senha.
// Sem configuração: modo local com identificação de conta.
// ─────────────────────────────────────────────────────────────
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowRight, Loader2, Lock, Mail } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/db/supabase';
import { useStore } from '../lib/store';
import { Button, Field, Input, useToast } from '../components/ui';

function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="5" fill="#10151B" stroke="#28313D" />
      <rect x="7" y="12" width="4" height="10" fill="#3EC587" />
      <rect x="8.3" y="8" width="1.4" height="18" fill="#3EC587" />
      <rect x="14" y="16" width="4" height="8" fill="#E06060" />
      <rect x="15.3" y="12" width="1.4" height="16" fill="#E06060" />
      <rect x="21" y="10" width="4" height="8" fill="#8CA3C0" />
      <rect x="22.3" y="7" width="1.4" height="14" fill="#8CA3C0" />
    </svg>
  );
}

export default function Login() {
  const nav = useNavigate();
  const toast = useToast();
  const createLocalAccount = useStore((s) => s.createLocalAccount);
  const attachSupabaseAccount = useStore((s) => s.attachSupabaseAccount);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');

  async function handleSupabase(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { getClient } = await import('../lib/db/supabase');
      const sb = await getClient();
      if (!sb) throw new Error('Supabase não configurado.');
      const res =
        mode === 'signin'
          ? await sb.auth.signInWithPassword({ email, password })
          : await sb.auth.signUp({ email, password });
      if (res.error) throw res.error;
      const user = res.data.user;
      if (!user) throw new Error('Confirme o e-mail de verificação antes de entrar.');
      attachSupabaseAccount(user.id, email);
      nav('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na autenticação.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="h-full flex flex-col items-center justify-center bg-base p-4 relative overflow-hidden">
      {/* Malha técnica sutil — fundo institucional, não decorativo */}
      <div
        className="absolute inset-0 opacity-[0.35] pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(#12171D 1px, transparent 1px), linear-gradient(90deg, #12171D 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
      />
      <div className="relative w-full max-w-[368px] animate-rise">
        <div className="flex items-center gap-3 mb-5">
          <BrandMark />
          <div>
            <div className="text-md font-semibold tracking-[0.16em] text-ink-hi">
              WEALTH<span className="text-ink-low font-normal">TERMINAL</span>
            </div>
            <div className="text-2xs text-ink-low tracking-wide">
              Ambiente profissional de simulação patrimonial
            </div>
          </div>
        </div>

        <div className="panel shadow-panel p-4 space-y-4">
          {isSupabaseConfigured ? (
            <>
              <div className="flex items-center gap-2 text-2xs text-ink-low">
                <Lock size={11} />
                Autenticação Supabase ativa
              </div>
              <form onSubmit={handleSupabase} className="space-y-3">
                <Field label="E-mail">
                  <div className="relative">
                    <Mail size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-faint" />
                    <Input
                      type="email"
                      required
                      className="pl-7"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="voce@exemplo.com"
                    />
                  </div>
                </Field>
                <Field label="Senha">
                  <div className="relative">
                    <Lock size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-faint" />
                    <Input
                      type="password"
                      required
                      minLength={6}
                      className="pl-7"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                </Field>
                {error && (
                  <div className="text-2xs text-neg-bright border border-neg-dim/40 bg-neg-tint rounded-sm px-2 py-1.5">
                    {error}
                  </div>
                )}
                <Button type="submit" variant="primary" className="w-full h-8" disabled={busy}>
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <ArrowRight size={13} />}
                  {mode === 'signin' ? 'Entrar' : 'Criar conta'}
                </Button>
              </form>
              <button
                className="w-full text-2xs text-ink-low hover:text-ink-mid transition-colors"
                onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
              >
                {mode === 'signin' ? 'Não tem conta? Criar acesso' : 'Já tem conta? Entrar'}
              </button>
            </>
          ) : (
            <>
              <div className="text-2xs text-ink-low leading-relaxed border border-line rounded-sm bg-panel-deep/60 px-2.5 py-2">
                Supabase não configurado — a plataforma inicia em{' '}
                <span className="text-ink-mid">modo local</span>. A simulação é persistida neste
                navegador. Configure <span className="font-mono">VITE_SUPABASE_URL</span> e{' '}
                <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> para autenticação e
                sincronização (veja o README).
              </div>
              <Button
                variant="primary"
                className="w-full h-8"
                onClick={() => {
                  const acc = createLocalAccount();
                  toast.push({
                    kind: 'info',
                    title: `Conta virtual ${acc.id} criada`,
                    body: 'Capital inicial será semeado com preços históricos reais.',
                  });
                  nav('/', { replace: true });
                }}
              >
                Abrir sessão local
                <ArrowRight size={13} />
              </Button>
            </>
          )}
        </div>

        <div className={clsx('mt-4 text-center text-2xs text-ink-faint leading-relaxed')}>
          Plataforma de <span className="text-ink-low">simulação</span>. Nenhum valor real é
          movimentado. Dados de mercado: Binance / CoinGecko (fontes públicas).
          <br />
          v1.0.0 · WEALTH TERMINAL
        </div>
      </div>
    </div>
  );
}
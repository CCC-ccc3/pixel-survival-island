'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CHARACTERS } from '@/game/data/characters';
import CharacterAvatar from '@/components/CharacterAvatar';
import { hasSession, setSession } from '@/lib/auth';
import { login, register, ApiError } from '@/lib/api';

type Mode = 'login' | 'register';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (hasSession()) router.replace('/menu');
  }, [router]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload =
        mode === 'login'
          ? await login({ username: username.trim(), password })
          : await register({ username: username.trim(), email: email.trim(), password });
      setSession(payload.token, payload.user);
      router.push('/menu');
    } catch (err) {
      const message = err instanceof ApiError ? err.message : '请求失败，请稍后重试';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-start px-4 py-8 lg:justify-center lg:px-8">
      <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        {/* 左侧：标题与三位角色 */}
        <section className="order-2 lg:order-1">
          <p className="mb-2 text-[11px] tracking-[0.35em] text-muted">PIXEL SURVIVAL ISLAND</p>
          <h1 className="text-shadow-hard text-4xl font-black tracking-[0.08em] text-sand sm:text-5xl">
            像素生存岛
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
            十二天，一场正在逼近的风暴，三个被冲上孤岛的人。
            <br />
            每天能做什么都是随机的。求救、造筏，还是干脆不走了？
            每一个选择，都要用食物、淡水、体力和信任去换。
          </p>

          <div className="mt-7 flex flex-wrap items-end gap-2 sm:gap-4">
            {CHARACTERS.map((character, index) => (
              <div key={character.id} className="flex min-w-0 flex-col items-center gap-1.5">
                <CharacterAvatar
                  character={character}
                  size={index === 0 ? 112 : 98}
                  framed={false}
                  variant="full"
                  priority={index === 0}
                />
                <div className="text-center">
                  <p className="text-sm font-bold text-sand">{character.name}</p>
                  <p className="text-[10px] tracking-wider text-muted">{character.role}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-7 grid grid-cols-3 gap-2 text-center">
            {[
              { label: '天数', value: '12 天' },
              { label: '难度', value: '3 档' },
              { label: '结局', value: '10 种' },
            ].map((item) => (
              <div key={item.label} className="pixel-panel-soft px-2 py-2">
                <p className="text-[10px] tracking-widest text-muted">{item.label}</p>
                <p className="mt-0.5 text-sm font-bold text-amber">{item.value}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 右侧：登录 / 注册 */}
        <section className="order-1 lg:order-2">
          <div className="pixel-panel p-5 sm:p-7">
            <div className="mb-5 flex items-center gap-1 border-2 border-line bg-[#0b141d] p-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`flex-1 py-1.5 text-xs font-bold tracking-[0.2em] transition-colors ${
                  mode === 'login' ? 'bg-amber text-[#1a1206]' : 'text-muted hover:text-sand'
                }`}
              >
                登录
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`flex-1 py-1.5 text-xs font-bold tracking-[0.2em] transition-colors ${
                  mode === 'register' ? 'bg-amber text-[#1a1206]' : 'text-muted hover:text-sand'
                }`}
              >
                注册
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-[11px] tracking-[0.18em] text-muted">
                  {mode === 'login' ? '用户名 / 邮箱' : '用户名'}
                </span>
                <input
                  className="pixel-input"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder={mode === 'login' ? 'naiva 或 naiva@example.com' : '3–20 位字母、数字或下划线'}
                  autoComplete="username"
                  required
                />
              </label>

              {mode === 'register' && (
                <label className="block">
                  <span className="mb-1 block text-[11px] tracking-[0.18em] text-muted">邮箱</span>
                  <input
                    className="pixel-input"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="naiva@example.com"
                    autoComplete="email"
                    required
                  />
                </label>
              )}

              <label className="block">
                <span className="mb-1 block text-[11px] tracking-[0.18em] text-muted">密码</span>
                <input
                  className="pixel-input"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="6–32 位"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                />
              </label>

              {error && (
                <p className="border-2 border-danger/50 bg-danger/10 px-2 py-1.5 text-xs text-danger">{error}</p>
              )}

              <button type="submit" disabled={submitting} className="pixel-btn pixel-btn-primary w-full text-sm">
                {submitting ? '处理中…' : mode === 'login' ? '登 录' : '注 册 并 登 录'}
              </button>
            </form>

            <p className="mt-4 text-center text-[10px] leading-relaxed text-muted">
              登录后才能进入游戏。存档保存在账号下，换设备登录可继续上一次进度。
            </p>
          </div>

          <p className="mt-3 text-center text-[10px] text-[#4f6373]">课程设计项目 · Next.js + Spring Boot + MySQL</p>
        </section>
      </div>
    </main>
  );
}

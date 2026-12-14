'use client';

/**
 * 登录页：改成一张「风暴将至」的封面。
 *
 * 左侧只留标题、两句设定与三项规模数据；右侧是一张窄的登录卡，
 * 用细线分隔、骨白主按钮，整屏只有这一处高亮。
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CHARACTER_BY_ID, DEFAULT_TRIO } from '@/game/data/characters';
import { TOTAL_DAYS } from '@/game/state';
import CharacterAvatar from '@/components/CharacterAvatar';
import PixelBackdrop from '@/components/PixelBackdrop';
import { hasSession, setSession } from '@/lib/auth';
import { login, register, resetPassword, ApiError } from '@/lib/api';

type Mode = 'login' | 'register' | 'reset';

/** 顶部只放「登录 / 注册」两个页签；忘记密码走单独的入口，不占页签 */
const AUTH_TABS: Mode[] = ['login', 'register'];

const STATS = [
  { label: '天数', value: '12' },
  { label: '难度', value: '3 档' },
  { label: '结局', value: '10 种' },
  { label: '角色', value: '7 名' },
];

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (hasSession()) router.replace('/menu');
  }, [router]);

  // 标记登录页：窄屏下 CSS 据此收起右下角音乐开关，避免压住「登录」按钮
  useEffect(() => {
    document.body.classList.add('is-login');
    return () => document.body.classList.remove('is-login');
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await resetPassword({
          username: username.trim(),
          email: email.trim(),
          newPassword: password,
        });
        // 重置成功不自动登录：清掉密码框，回到登录页让玩家用新密码进
        setPassword('');
        setMode('login');
        setNotice('密码已重置，请用新密码登录。');
        return;
      }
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
    setNotice(null);
  };

  const openReset = () => {
    setMode('reset');
    setError(null);
    setNotice(null);
    setPassword('');
  };

  return (
    <main className="relative flex min-h-screen flex-col">
      <PixelBackdrop weather="storm" />
      {/* 左侧再压一层：封面文字压在亮色海平面上时也要读得清 */}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(96deg,rgba(4,6,9,0.86)_0%,rgba(4,6,9,0.5)_48%,rgba(4,6,9,0.12)_78%,transparent_100%)]" />

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-7 sm:px-8 lg:px-10">
        {/* 顶部品牌条 */}
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-[15px] font-bold tracking-[0.34em] text-sand">奶岛生存</span>
            <span className="hidden text-[9px] tracking-[0.3em] text-[#55636d] sm:inline">
              MILK ISLAND · SURVIVAL
            </span>
          </div>
          <span className="eyebrow hidden sm:block">PROLOGUE / 10 DAYS</span>
        </header>

        <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[1fr_380px] lg:gap-20 lg:py-4">
          {/* 左：封面文案 */}
          <section className="max-w-2xl">
            <div className="flex items-center gap-2.5">
              <span className="h-1 w-1 animate-pulse bg-amber" />
              <p className="eyebrow">距风暴登陆，还有 {TOTAL_DAYS} 天</p>
            </div>

            <h1 className="font-display mt-5 text-[44px] font-black leading-[1.06] tracking-[0.08em] text-sand sm:text-6xl lg:text-[68px]">
              奶岛生存
            </h1>

            <p className="mt-5 max-w-lg text-[13px] leading-[2.05] text-[#b3bec7]">
              风暴正在逼近。食物、淡水、体力、信任，每一样都只够撑一小段。
              <br className="hidden sm:block" />
              今天谁出去、晚上谁守夜，第二天都会有人记着。
            </p>

            <div className="mt-7 max-w-md border-t border-line-soft pt-4">
              <dl className="flex flex-wrap items-baseline gap-x-7 gap-y-2">
                {STATS.map((item) => (
                  <div key={item.label} className="flex items-baseline gap-2">
                    <dt className="text-[10px] tracking-[0.2em] text-[#8e9ba5]">{item.label}</dt>
                    <dd className="text-[13px] font-bold tabular-nums text-sand">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* 三个开局角色：低饱和、低对比，作为场景的一部分而不是卖点 */}
            <div className="mt-8 flex items-end gap-4 sm:gap-6">
              {DEFAULT_TRIO.map((id) => {
                const character = CHARACTER_BY_ID[id];
                if (!character) return null;
                return (
                  <div key={id} className="flex flex-col items-center gap-1.5">
                    <div style={{ filter: 'saturate(0.5) brightness(0.94)' }}>
                      <CharacterAvatar character={character} size={54} framed={false} variant="full" />
                    </div>
                    <span className="text-[10px] tracking-[0.14em] text-[#a3b0b9]">{character.name}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 右：登录卡 */}
          <section className="w-full">
            <div className="border border-line bg-[#070b0f]/82 p-6 backdrop-blur-md sm:p-7">
              <div className="flex items-baseline justify-between">
                <p className="eyebrow">{mode === 'reset' ? '找回密码' : '登录 / 注册'}</p>
                <span className="text-[9px] tracking-[0.24em] text-[#4d5a63]">SAVE ON ACCOUNT</span>
              </div>

              {mode !== 'reset' && (
                <div className="mt-5 flex gap-6 border-b border-line-soft">
                  {AUTH_TABS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => switchMode(item)}
                    className={`-mb-px border-b pb-2.5 text-[13px] tracking-[0.16em] transition-colors ${
                      mode === item
                        ? 'border-amber text-sand'
                        : 'border-transparent text-[#66747e] hover:text-sand'
                    }`}
                  >
                    {item === 'login' ? '登录' : '注册'}
                  </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleSubmit} className={mode === 'reset' ? 'mt-4 space-y-4' : 'mt-5 space-y-4'}>
                <label className="block">
                  <span className="mb-1.5 block text-[10px] tracking-[0.22em] text-muted">
                    {mode === 'login' ? '用户名 / 邮箱' : '用户名'}
                  </span>
                  <input
                    className="pixel-input text-[13px]"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder={mode === 'login' ? 'naiva 或 naiva@example.com' : '3–20 位字母、数字或下划线'}
                    autoComplete="username"
                    required
                  />
                </label>

                {mode !== 'login' && (
                  <label className="block">
                    <span className="mb-1.5 block text-[10px] tracking-[0.22em] text-muted">
                      {mode === 'reset' ? '注册邮箱' : '邮箱'}
                    </span>
                    <input
                      className="pixel-input text-[13px]"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="naiva@example.com"
                      autoComplete="email"
                      required
                    />
                  </label>
                )}

                <div className="block">
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <label
                      htmlFor="auth-password"
                      className="text-[10px] tracking-[0.22em] text-muted"
                    >
                      {mode === 'reset' ? '新密码' : '密码'}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={openReset}
                        data-forgot-password
                        className="text-[10px] tracking-[0.08em] text-[#66747e] underline-offset-2 transition-colors hover:text-amber hover:underline"
                      >
                        忘记密码？
                      </button>
                    )}
                  </div>
                  <input
                    id="auth-password"
                    className="pixel-input text-[13px]"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={mode === 'reset' ? '6–32 位，重置后立即生效' : '6–32 位'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                  />
                </div>

                {notice && (
                  <p className="border-l border-[#4f8a63] bg-[#4f8a63]/10 px-2.5 py-1.5 text-[11px] leading-relaxed text-[#9ec9ae]">
                    {notice}
                  </p>
                )}

                {error && (
                  <p className="border-l border-danger bg-danger/5 px-2.5 py-1.5 text-[11px] leading-relaxed text-danger">
                    {error}
                  </p>
                )}

                <button type="submit" disabled={submitting} className="pixel-btn pixel-btn-primary w-full text-[13px]">
                  {submitting
                    ? '处理中…'
                    : mode === 'login'
                      ? '登 录'
                      : mode === 'reset'
                        ? '重 置 密 码'
                        : '注 册 并 登 录'}
                </button>
              </form>

              {mode === 'reset' ? (
                <div className="mt-4 space-y-2">
                  <p className="text-[10px] leading-relaxed text-[#5f6d77]">
                    用注册时填的用户名与邮箱核对身份。课程演示环境不发邮件，核对通过即可直接设置新密码。
                  </p>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-[10px] tracking-[0.14em] text-[#8e9ba5] underline-offset-2 transition-colors hover:text-sand hover:underline"
                  >
                    ← 返回登录
                  </button>
                </div>
              ) : (
                <p className="mt-4 text-[10px] leading-relaxed text-[#5f6d77]">
                  存档挂在这个账号下，换设备登录可接着上一次的进度。
                </p>
              )}
            </div>

            <p className="mt-4 text-center text-[9px] tracking-[0.22em] text-[#46535c]">
              课程设计 · NEXT.JS / SPRING BOOT / MYSQL
            </p>
          </section>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-4 text-[9px] tracking-[0.2em] text-[#46535c]">
          <span>奶岛生存 · v4</span>
          <span>每日随机行动 / 随机事件 / 三档难度 / 隐藏结局</span>
        </footer>
      </div>
    </main>
  );
}

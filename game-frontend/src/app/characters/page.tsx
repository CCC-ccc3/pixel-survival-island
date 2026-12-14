'use client';

/**
 * 角色介绍：菜单里独立的一页，完整展示 7 名可选角色。
 * 数据来自 roster / characters，和选人页、队伍栏是同一份定义，不会两边对不上。
 */

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import CharacterAvatar from '@/components/CharacterAvatar';
import PixelBackdrop from '@/components/PixelBackdrop';
import { CAST } from '@/game/data/characters';
import { hasSession } from '@/lib/auth';

export default function CharactersPage() {
  const router = useRouter();

  useEffect(() => {
    document.body.classList.add('backdrop-on');
    return () => document.body.classList.remove('backdrop-on');
  }, []);

  useEffect(() => {
    if (!hasSession()) router.replace('/');
  }, [router]);

  return (
    <>
      <PixelBackdrop weather="day" />
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[#05080b]/45" />
      <main className="mx-auto w-full max-w-6xl px-3 py-6 pb-24 sm:px-6 sm:pb-12">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-line-soft pb-3">
          <div>
            <p className="eyebrow">SURVIVOR FILES</p>
            <h1 className="font-display mt-1.5 text-[26px] font-black tracking-[0.1em] text-sand sm:text-3xl">
              角色介绍
            </h1>
            <p className="mt-1.5 max-w-xl text-[11.5px] leading-relaxed text-[#8e9ba5]">
              七个人，每人一个帮得上忙的本事，和一个迟早会拖后腿的毛病。开局只能带三个 —— 挑谁，以及让谁当队长，从第一步就决定了这局的走向。
            </p>
          </div>
          <button type="button" onClick={() => router.push('/menu')} className="pixel-btn px-3 py-1.5 text-[11px]">
            ← 返回菜单
          </button>
        </header>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-character-grid>
          {CAST.map((character, index) => (
            <article
              key={character.id}
              data-character-card={character.id}
              className="pixel-panel relative overflow-hidden"
            >
              {/* 角色主色光晕 */}
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-32 opacity-40"
                style={{ background: `radial-gradient(ellipse at 50% 0%, ${character.glow}55 0%, transparent 72%)` }}
              />

              <div className="relative flex gap-3 p-3.5">
                <div className="shrink-0">
                  <CharacterAvatar character={character} size={92} variant="full" priority={index < 3} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[9px] tracking-[0.25em] text-muted">NO. {String(index + 1).padStart(2, '0')}</p>
                  <h2 className="mt-0.5 truncate text-lg font-black tracking-wider text-sand" data-character-name>
                    {character.name}
                  </h2>
                  <p className="text-[10px] tracking-[0.15em] text-amber">{character.title} · {character.plus.name}</p>
                  <p className="mt-1.5 text-[11px] leading-snug text-[#b9c8d4]" data-character-tagline>
                    「{character.tagline}」
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {character.skills.map((skill) => (
                      <span key={skill} className="pixel-tag text-[9px]">{skill}</span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="relative space-y-2 border-t-2 border-line-soft px-3.5 py-3">
                <div className="border-l-2 border-good/70 pl-2.5" data-character-plus>
                  <p className="text-[10px] font-bold tracking-wider text-good">
                    ＋ {character.plus.name} · {character.plus.brief}
                  </p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-[#8fb2c6]">{character.plus.detail}</p>
                </div>
                <div className="border-l-2 border-danger/70 pl-2.5" data-character-minus>
                  <p className="text-[10px] font-bold tracking-wider text-danger">
                    − {character.minus.name} · {character.minus.brief}
                  </p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-[#8fb2c6]">{character.minus.detail}</p>
                </div>
                <p className="pt-0.5 text-[10px] italic leading-relaxed text-[#5d7386]">
                  「{character.voice}」
                </p>
              </div>
            </article>
          ))}
        </section>

        <footer className="pt-6 text-center text-[10px] text-[#4f6373]">
          共 {CAST.length} 名可选角色 · 每局挑 3 人，其中 1 人为队长（SAN +15，负责口粮与人员调动）
        </footer>
      </main>
    </>
  );
}

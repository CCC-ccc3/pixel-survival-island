import type { Metadata } from 'next';
import AudioProvider from '@/components/AudioProvider';
import './globals.css';

export const metadata: Metadata = {
  title: '像素生存岛 · 十二天短局生存',
  description:
    '像素风短局生存抉择游戏：十二天、七名可选角色、每人一正一负两条能力；开局选三人并指定队长，派遣人手、安排值夜与口粮，走向好 / 遗憾 / 坏三档结局。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className="h-full">
      <body className="min-h-full flex flex-col">
        <AudioProvider>{children}</AudioProvider>
      </body>
    </html>
  );
}

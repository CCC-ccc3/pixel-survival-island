import type { Metadata } from 'next';
import AudioProvider from '@/components/AudioProvider';
import './globals.css';

export const metadata: Metadata = {
  title: '奶岛生存 · 十二天随机生存',
  description:
    '冷色调像素短局生存抉择游戏：十二天、七名可选角色、每人一正一负两条能力；每天行动随机、大量随机事件、简单/适中/困难三档难度，结局收录与隐藏结局。',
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

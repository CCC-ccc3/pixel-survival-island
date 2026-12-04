import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '像素生存岛 · 60s 避难所式短局生存',
  description:
    '像素风短局生存抉择游戏：五天、两条逃生路线、六种结局。限时资源抉择、随机事件与多结局分支。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className="h-full">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

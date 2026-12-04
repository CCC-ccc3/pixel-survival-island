import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * /api/* → Spring Boot 的反向代理。
 * 浏览器只访问 3000 端口，避免跨域；Authorization 头原样透传。
 * 后端未启动时返回 200 + { error: 'BACKEND_UNREACHABLE' } 信封，由 src/lib/api.ts
 * 识别后切换本地演示模式。故意不用 5xx：那会在浏览器控制台留下一条红色的资源加载失败，
 * 而这个降级是预期行为，不该当成错误展示给使用者。
 */

const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:8080').replace(/\/$/, '');

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const target = `${BACKEND_URL}/api/${path.map((segment) => encodeURIComponent(segment)).join('/')}${request.nextUrl.search}`;

  const headers = new Headers();
  for (const key of ['authorization', 'content-type', 'accept']) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }

  const method = request.method.toUpperCase();
  const body = method === 'GET' || method === 'HEAD' ? undefined : await request.text();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const upstream = await fetch(target, {
      method,
      headers,
      body,
      signal: controller.signal,
      cache: 'no-store',
    });
    const text = await upstream.text();
    // 204/304 这类状态码不允许带响应体，传空字符串会直接抛 TypeError（进而被下面的 catch 误判为后端挂了）
    if (upstream.status === 204 || upstream.status === 304 || text.length === 0) {
      return new NextResponse(null, { status: upstream.status });
    }
    return new NextResponse(text, {
      status: upstream.status,
      headers: {
        'content-type': upstream.headers.get('content-type') ?? 'application/json; charset=utf-8',
      },
    });
  } catch {
    return NextResponse.json({
      error: 'BACKEND_UNREACHABLE',
      message: '后端未启动，已切换到本地演示模式',
    });
  } finally {
    clearTimeout(timer);
  }
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
  proxy as OPTIONS,
};

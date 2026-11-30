'use client';

import { basePath } from '@/lib/base-path';
import { useEffect, useRef, useState } from 'react';
import Matter from 'matter-js';

interface LogoMetadata {
  code: string;
  name: string;
  path: string;
  /** 后台品种 code 与官网 code 不一致时的映射（如 Gold→XAUUSD） */
  backendCode?: string;
}

interface FallingLogosProps {
  className?: string;
}

// 后台品种接口（经 next.config.ts rewrites 同源代理到 JP-system 后台 GET /api/products）。
// 品种 logo 来自后台管理"行情管理-品种信息管理"配置的图片；后台未配置（code 缺失
// 或 logo 为空）时回退到下方本地 /logos SVG。
const PRODUCTS_API = `${basePath}/backend/products`;

// 30+ global asset logos — same metadata as the SVGs in /public/logos.
const LOGOS: LogoMetadata[] = [
  // US Stocks (15)
  { code: 'AAPL', name: 'Apple Inc.', path: `${basePath}/logos/AAPL.svg` },
  { code: 'MSFT', name: 'Microsoft', path: `${basePath}/logos/MSFT.svg` },
  { code: 'GOOGL', name: 'Alphabet', path: `${basePath}/logos/GOOGL.svg`, backendCode: 'GOOG' },
  { code: 'AMZN', name: 'Amazon', path: `${basePath}/logos/AMZN.svg` },
  { code: 'META', name: 'Meta', path: `${basePath}/logos/META.svg` },
  { code: 'TSLA', name: 'Tesla', path: `${basePath}/logos/TSLA.svg` },
  { code: 'NVDA', name: 'NVIDIA', path: `${basePath}/logos/NVDA.svg` },
  { code: 'NFLX', name: 'Netflix', path: `${basePath}/logos/NFLX.svg` },
  { code: 'JPM', name: 'JPMorgan', path: `${basePath}/logos/JPM.svg` },
  { code: 'BABA', name: 'Alibaba', path: `${basePath}/logos/BABA.svg` },
  { code: 'V', name: 'Visa', path: `${basePath}/logos/V.svg` },
  { code: 'JNJ', name: 'Johnson & Johnson', path: `${basePath}/logos/JNJ.svg` },
  { code: 'WMT', name: 'Walmart', path: `${basePath}/logos/WMT.svg` },
  { code: 'DIS', name: 'Disney', path: `${basePath}/logos/DIS.svg` },
  { code: 'PYPL', name: 'PayPal', path: `${basePath}/logos/PYPL.svg` },
  // Crypto (5)
  { code: 'BTC', name: 'Bitcoin', path: `${basePath}/logos/BTC.svg` },
  { code: 'ETH', name: 'Ethereum', path: `${basePath}/logos/ETH.svg` },
  { code: 'BNB', name: 'BNB', path: `${basePath}/logos/BNB.svg` },
  { code: 'USDT', name: 'Tether', path: `${basePath}/logos/USDT.svg` },
  { code: 'SOL', name: 'Solana', path: `${basePath}/logos/SOL.svg` },
  // Commodities (4)
  { code: 'Gold', name: 'Gold', path: `${basePath}/logos/Gold.svg`, backendCode: 'XAUUSD' },
  { code: 'Silver', name: 'Silver', path: `${basePath}/logos/Silver.svg`, backendCode: 'XAGUSD' },
  { code: 'Oil', name: 'Crude Oil', path: `${basePath}/logos/Oil.svg`, backendCode: 'UKOUSD' },
  { code: 'Gas', name: 'Natural Gas', path: `${basePath}/logos/Gas.svg`, backendCode: 'XNGUSD' },
  // Forex (6) — 后台以外汇对存储（EURUSD 等），按 code→`CODEUSD`/`USDCODE` 推导
  { code: 'USD', name: 'US Dollar', path: `${basePath}/logos/USD.svg` },
  { code: 'EUR', name: 'Euro', path: `${basePath}/logos/EUR.svg` },
  { code: 'JPY', name: 'Japanese Yen', path: `${basePath}/logos/JPY.svg` },
  { code: 'GBP', name: 'British Pound', path: `${basePath}/logos/GBP.svg` },
  { code: 'AUD', name: 'Australian Dollar', path: `${basePath}/logos/AUD.svg` },
  { code: 'CAD', name: 'Canadian Dollar', path: `${basePath}/logos/CAD.svg` },
];

/** 解析单个官网品种 code 对应的后台 logo 地址（找不到返回 null，走本地兜底） */
function resolveBackendLogo(
  chip: LogoMetadata,
  backendByCode: Map<string, string>,
): string | null {
  if (chip.backendCode && backendByCode.has(chip.backendCode)) {
    return backendByCode.get(chip.backendCode)!;
  }
  if (backendByCode.has(chip.code)) return backendByCode.get(chip.code)!;
  // 外汇单币种 chip → 后台外汇对：EUR→EURUSD，JPY→USDJPY，CAD→USDCAD
  if (backendByCode.has(`${chip.code}USD`)) return backendByCode.get(`${chip.code}USD`)!;
  if (backendByCode.has(`USD${chip.code}`)) return backendByCode.get(`USD${chip.code}`)!;
  return null;
}

// Physics parameters — match open-design.ai's "接入 21+ Coding Agent" module exactly.
const GRAVITY = 0.9;
const STIFFNESS = 0.9;

export default function FallingLogos({ className }: FallingLogosProps = {}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  // 后台品种 logo 覆盖表：官网 chip code → 后台 logo 代理地址（/backend/uploads/...）
  const [logoUrls, setLogoUrls] = useState<Record<string, string>>({});

  // 拉取后台"行情管理-品种信息管理"配置的品种 logo。失败/未配置时静默回退本地 SVG。
  useEffect(() => {
    let cancelled = false;
    fetch(PRODUCTS_API)
      .then((res) => res.json())
      .then((json) => {
        const items: Array<{ code?: string; logo?: string | null }> = json?.data ?? [];
        const backendByCode = new Map<string, string>();
        for (const item of items) {
          if (item.code && item.logo) {
            // 后台 logo 为相对路径（/uploads/...），走 rewrites 同源代理
            backendByCode.set(item.code, `${basePath}/backend${item.logo}`);
          }
        }
        const overrides: Record<string, string> = {};
        for (const chip of LOGOS) {
          const url = resolveBackendLogo(chip, backendByCode);
          if (url) overrides[chip.code] = url;
        }
        if (!cancelled) setLogoUrls(overrides);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const target = targetRef.current;
    const canvasContainer = canvasRef.current;
    if (!container || !target || !canvasContainer) return;

    if (typeof window === 'undefined') return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    let started = false;
    let engine: Matter.Engine | null = null;
    let render: Matter.Render | null = null;
    let runner: Matter.Runner | null = null;
    let rafId = 0;

    const runPhysics = () => {
      const rect = container.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      if (width <= 0 || height <= 0) return;

      const { Engine, Render, World, Bodies, Runner, Mouse, MouseConstraint, Body } = Matter;

      engine = Engine.create();
      engine.world.gravity.y = GRAVITY;

      render = Render.create({
        element: canvasContainer,
        engine,
        options: {
          width,
          height,
          background: 'transparent',
          wireframes: false,
        },
      });

      // Static walls (invisible) — floor + side walls + ceiling.
      const wall = { isStatic: true, render: { fillStyle: 'transparent' } };
      const floor = Bodies.rectangle(width / 2, height + 25, width, 50, wall);
      const leftWall = Bodies.rectangle(-25, height / 2, 50, height, wall);
      const rightWall = Bodies.rectangle(width + 25, height / 2, 50, height, wall);
      const ceiling = Bodies.rectangle(width / 2, -25, width, 50, wall);

      // Measure each .falling-word element's natural position and create a
      // Matter rectangle body at that location. The chips are laid out as
      // inline-block elements in normal document flow, so their initial
      // positions come from the browser's layout engine — no JS calculation
      // needed. This is exactly how open-design.ai does it.
      const words = Array.from(target.querySelectorAll<HTMLElement>('.falling-word'));
      const bodies = words.map((elem) => {
        const r = elem.getBoundingClientRect();
        const x = r.left - rect.left + r.width / 2;
        const y = r.top - rect.top + r.height / 2;
        const body = Bodies.rectangle(x, y, r.width, r.height, {
          restitution: 0.8,
          frictionAir: 0.01,
          friction: 0.2,
          render: { fillStyle: 'transparent' },
        });
        Body.setVelocity(body, { x: (Math.random() - 0.5) * 5, y: 0 });
        Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.05);
        return { elem, body };
      });

      // Take over positioning: switch from inline-block flow to absolute
      // positioning so the physics loop can control the coordinates.
      for (const { elem } of bodies) {
        elem.style.position = 'absolute';
        elem.style.margin = '0';
      }

      // Mouse drag — uses MouseConstraint for natural throw/momentum behaviour.
      const mouse = Mouse.create(container);
      // Don't hijack page scroll over the canvas.
      const m = mouse as unknown as {
        element: HTMLElement;
        mousewheel: EventListener;
      };
      m.element.removeEventListener('wheel', m.mousewheel);
      m.element.removeEventListener('DOMMouseScroll', m.mousewheel);
      const mouseConstraint = MouseConstraint.create(engine, {
        mouse,
        constraint: { stiffness: STIFFNESS, render: { visible: false } },
      });
      render.mouse = mouse;

      World.add(engine.world, [
        floor,
        leftWall,
        rightWall,
        ceiling,
        mouseConstraint,
        ...bodies.map((b) => b.body),
      ]);

      runner = Runner.create();
      Runner.run(runner, engine);
      Render.run(render);

      // Sync DOM elements with physics bodies each frame.
      const loop = () => {
        for (const { body, elem } of bodies) {
          elem.style.left = `${body.position.x}px`;
          elem.style.top = `${body.position.y}px`;
          elem.style.transform = `translate(-50%, -50%) rotate(${body.angle}rad)`;
        }
        rafId = requestAnimationFrame(loop);
      };
      loop();
    };

    const start = () => {
      if (started) return;
      started = true;
      runPhysics();
    };

    // Trigger when container scrolls into roughly the top half of viewport.
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          start();
          io.disconnect();
        }
      },
      { threshold: 0, rootMargin: '0px 0px -45% 0px' },
    );
    io.observe(container);

    return () => {
      io.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      if (runner && engine) Matter.Runner.stop(runner);
      if (render) Matter.Render.stop(render);
      if (engine) Matter.World.clear(engine.world, false);
      if (engine) Matter.Engine.clear(engine);
    };
  }, []);

  return (
    <div className={`flex flex-col ${className ?? ''}`}>
      {/* The falling-text container — 1:1 with open-design.ai's structure.
          Chips are server-rendered as inline-block elements in normal document
          flow. When the container scrolls into view, matter-js reads their
          natural positions and takes over with physics.
          Background is fully transparent — the hero gradient shows through. */}
      <div
        ref={containerRef}
        className="falling-text relative w-full overflow-hidden cursor-grab"
        style={{ height: 'clamp(360px, 38vw, 460px)' }}
      >
        {/* Server-rendered chips — laid out as inline-block elements that
            wrap naturally like text. Their initial positions come from the
            browser's layout engine, NOT from JS. This eliminates SSR
            hydration issues because no window measurements are needed
            during render. */}
        <div
          ref={targetRef}
          className="falling-text-target relative z-10 text-center"
          style={{ paddingTop: '1.4em' }}
        >
          {LOGOS.map((logo) => {
            const backendUrl = logoUrls[logo.code];
            return (
              <span
                key={logo.code}
                className="falling-word falling-chip inline-flex items-center justify-center align-middle overflow-hidden"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={backendUrl ?? logo.path}
                  alt={logo.name}
                  draggable={false}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    // 后台 logo 加载失败（未配置/资源缺失）时回退本地 SVG
                    const img = e.currentTarget;
                    if (img.dataset.fallbackApplied) return;
                    img.dataset.fallbackApplied = '1';
                    img.src = logo.path;
                  }}
                  className="w-full h-full object-contain pointer-events-none select-none"
                />
              </span>
            );
          })}
        </div>

        {/* Matter.js renders its canvas here (transparent — only used for
            hit detection / mouse events) */}
        <div ref={canvasRef} className="falling-text-canvas absolute inset-0 z-0" />

        {/* Chip + cursor styles — matches open-design.ai's .falling-chip geometry.
            Chips are inline-block elements with fixed width/height and margin,
            wrapping naturally like text. When physics starts, JS sets
            position:absolute and margin:0 to take over positioning. */}
        <style jsx>{`
          :global(.falling-word) {
            display: inline-block;
            margin: 0 9px;
            user-select: none;
            white-space: nowrap;
          }
          :global(.falling-chip) {
            width: 60px;
            height: 60px;
            margin: 8px;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.06);
            backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.15);
            box-shadow: 0 8px 22px rgba(0, 0, 0, 0.25),
              inset 0 0 0 1px rgba(255, 255, 255, 0.05);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            vertical-align: middle;
            overflow: hidden;
          }
          @media (max-width: 640px) {
            :global(.falling-chip) {
              width: 48px;
              height: 48px;
              margin: 6px;
            }
          }
          :global(.falling-text:active) {
            cursor: grabbing;
          }
        `}</style>
      </div>
    </div>
  );
}

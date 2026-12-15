'use client';

import { compactCount } from '@/lib/utils';
import { startHeroCanvas } from '@/lib/heroCanvas';
import { useEffect, useRef, useState } from 'react';
import {
  motion,
  useScroll,
  useTransform,
  useSpring,
  useInView,
  useMotionValue,
  AnimatePresence,
} from 'framer-motion';
import MagneticButton from './MagneticButton';
import styles from './HeroSection.module.css';

/* ─────────────────────────────────────────────────────────────
   GATEWAY FLOW CANVAS
   Bezier paths converging to center with flowing particles.
   Extracted + adapted from the Gateway Flow component.
───────────────────────────────────────────────────────────── */
function GatewayFlowCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;

    interface Particle { t: number; speed: number }
    interface Path {
      isLeft: boolean;
      startY: number;
      particles: Particle[];
    }

    let paths: Path[] = [];

    function resize() {
      const dpr = window.devicePixelRatio || 1;
      width  = window.innerWidth;
      height = window.innerHeight;
      canvas!.width  = width  * dpr;
      canvas!.height = height * dpr;
      ctx!.scale(dpr, dpr);
      buildPaths();
    }

    function buildPaths() {
      const num = 50;
      paths = [];
      for (let i = 0; i < num; i++) {
        paths.push({
          isLeft: i % 2 === 0,
          startY: (i / num) * height * 1.5 - height * 0.25,
          particles: [{ t: Math.random(), speed: 0.0012 + Math.random() * 0.0018 }],
        });
      }
    }

    function bezierPoint(
      t: number,
      p0: {x:number;y:number}, p1: {x:number;y:number},
      p2: {x:number;y:number}, p3: {x:number;y:number}
    ) {
      const u = 1 - t;
      return {
        x: u**3*p0.x + 3*u**2*t*p1.x + 3*u*t**2*p2.x + t**3*p3.x,
        y: u**3*p0.y + 3*u**2*t*p1.y + 3*u*t**2*p2.y + t**3*p3.y,
      };
    }

    function render() {
      ctx!.clearRect(0, 0, width, height);

      const cx = width  / 2;
      const cy = height / 2;

      for (const path of paths) {
        const p0 = { x: path.isLeft ? 0    : width, y: path.startY };
        const p1 = { x: path.isLeft ? cx * 0.45 : width - cx * 0.45, y: path.startY };
        const p2 = { x: path.isLeft ? cx * 0.85 : width - cx * 0.85, y: cy };
        const p3 = { x: cx, y: cy };

        // Draw path line
        ctx!.beginPath();
        ctx!.moveTo(p0.x, p0.y);
        ctx!.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
        ctx!.strokeStyle = 'rgba(168, 230, 61, 0.04)';
        ctx!.lineWidth   = 0.8;
        ctx!.setLineDash([2, 6]);
        ctx!.stroke();
        ctx!.setLineDash([]);

        // Move + draw particles
        for (const p of path.particles) {
          p.t += p.speed;
          if (p.t > 1) {
            p.t = 0;
            path.startY += (Math.random() - 0.5) * 12;
          }
          const pos = bezierPoint(p.t, p0, p1, p2, p3);

          // Fade out particles near center to keep text clean
          const distFromCenter = Math.sqrt((pos.x - cx)**2 + (pos.y - cy)**2);
          const centerFade = Math.min(1, Math.max(0, (distFromCenter - 80) / 120));

          // Glow particle
          const grd = ctx!.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, 5);
          grd.addColorStop(0, `rgba(168,230,61,${0.55 * centerFade})`);
          grd.addColorStop(1, 'rgba(168,230,61,0)');
          ctx!.fillStyle = grd;
          ctx!.beginPath();
          ctx!.arc(pos.x, pos.y, 5, 0, Math.PI * 2);
          ctx!.fill();

          // Bright dot core
          ctx!.fillStyle = `rgba(200,255,100,${0.6 * centerFade})`;
          ctx!.fillRect(pos.x - 1, pos.y - 1, 2, 2);
        }
      }
    }

    return startHeroCanvas(canvas, resize, render);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 0 }}
    />
  );
}

/* ─── Number Ticker ──────────────────────────────────────────── */
// Starts at `value` (never shows 0 on first paint), then re-animates
// from 0 → value once the element scrolls into view.
function NumberTicker({ value, suffix = '' }: { value: number; suffix?: string }) {
  const ref    = useRef<HTMLSpanElement>(null);
  // Init at target so SSR / first paint always shows the real number
  const mVal   = useMotionValue(value);
  const spring = useSpring(mVal, { damping: 60, stiffness: 100 });
  const inView = useInView(ref, { once: true });

  useEffect(() => {
    if (!inView) return;
    // Animate from 0 → value when the stat enters the viewport
    mVal.set(0);
    const frame = requestAnimationFrame(() => mVal.set(value));
    return () => cancelAnimationFrame(frame);
  }, [inView, mVal, value]);

  useEffect(() =>
    spring.on('change', v => {
      if (ref.current) ref.current.textContent = Math.round(v).toLocaleString() + suffix;
    }),
    [spring, suffix],
  );
  // Render the real number on the server; animation runs on top client-side
  return <span ref={ref}>{value.toLocaleString()}{suffix}</span>;
}

/* ─── Rotating word ──────────────────────────────────────────── */
const WORDS = ['Jobs', 'Tools', 'Roadmaps', 'Blogs'];
function RotatingWord() {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIdx(i => (i + 1) % WORDS.length), 2400);
    return () => clearInterval(t);
  }, []);
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={idx}
        initial={{ y: 54, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: -54, opacity: 0 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="inline-block"
      >
        {WORDS[idx]}
      </motion.span>
    </AnimatePresence>
  );
}

/* ─── Floating character illustration ───────────────────────── */
function HeroCharacter() {
  return (
    <div
      className="pointer-events-none absolute bottom-0 right-8 xl:right-16 z-10 hidden lg:block"
      style={{ width: 260 }}
    >
      {/* Lime glow under character */}
      <div
        className="absolute inset-x-4 bottom-0 h-16 rounded-full blur-2xl"
        style={{ background: 'rgba(168,230,61,0.18)' }}
      />
      <div className={styles.character}>
      {/* unDraw "In the zone" (undraw.co), recoloured: public/illustrations/hero-in-the-zone.svg */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/illustrations/hero-in-the-zone.svg"
        alt=""
        aria-hidden="true"
        width={260}
        height={227}
        className="relative block w-full h-auto drop-shadow-[0_0_28px_rgba(168,230,61,0.2)]"
      />
      </div>
    </div>
  );
}

/* ─── Chip marquee ───────────────────────────────────────────── */
const CHIPS = ['Freshers Jobs','AI Tools','DSA Roadmap','Resume Templates','Free Courses','Interview Prep','Project Ideas','Tech Blogs'];

interface HeroStats {
  students: number;
  jobs:      number;
  tools:     number;
  resources: number;
}

/* ─── HeroSection ────────────────────────────────────────────── */
export default function HeroSection({ stats }: { stats?: HeroStats }) {
  // The server and first client render are static. Only start JS motion
  // after reading the browser preference, and stop on a live change.
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setAnimate(!preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  const liveStats = [
    { label: 'Students Reached', value: stats?.students ?? 0,   suffix: '+' },
    { label: 'Jobs Listed',       value: stats?.jobs      ?? 0,  suffix: '+' },
    { label: 'AI Tools',          value: stats?.tools     ?? 0,  suffix: '+' },
    { label: 'Free Resources',    value: stats?.resources ?? 50, suffix: '+' },
  ];
  const containerRef = useRef<HTMLDivElement>(null);

  /* Scroll parallax */
  const { scrollYProgress } = useScroll({ target: containerRef, offset: ['start start', 'end start'] });
  const yContent = useTransform(scrollYProgress, [0, 1], [0, -100]);
  const yStats   = useTransform(scrollYProgress, [0, 1], [0, -50]);
  const fade     = useTransform(scrollYProgress, [0, 0.55], [1, 0]);
  const scale    = useTransform(scrollYProgress, [0, 0.5], [1, 0.97]);

  /* Mouse parallax */
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const smX    = useSpring(mouseX, { stiffness: 50, damping: 25 });
  const smY    = useSpring(mouseY, { stiffness: 50, damping: 25 });
  const bx1    = useTransform(smX, [-400, 400], [-28, 28]);
  const by1    = useTransform(smY, [-400, 400], [-28, 28]);
  const bx2    = useTransform(smX, [-400, 400], [18, -18]);
  const by2    = useTransform(smY, [-400, 400], [18, -18]);

  useEffect(() => {
    if (!animate) return;
    const h = (e: MouseEvent) => {
      mouseX.set(e.clientX - window.innerWidth  / 2);
      mouseY.set(e.clientY - window.innerHeight / 2);
    };
    window.addEventListener('mousemove', h);
    return () => window.removeEventListener('mousemove', h);
  }, [animate, mouseX, mouseY]);

  return (
    <section
      ref={containerRef}
      className="relative min-h-screen flex flex-col items-center justify-center overflow-hidden pt-28"
      style={{ background: '#080808' }}
    >
      {/* ── Gateway Flow canvas background ── */}
      <GatewayFlowCanvas />

      {/* ── Dither grain overlay ── */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          zIndex: 2,
          opacity: 0.04,
          backgroundImage: "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 2 2' xmlns='http://www.w3.org/2000/svg'%3E%3Crect width='1' height='1' fill='%23ffffff'/%3E%3Crect x='1' y='1' width='1' height='1' fill='%23ffffff'/%3E%3C/svg%3E\")",
          backgroundSize: '2px 2px',
        }}
      />

      {/* ── Radial center vignette (draws eye to center) ── */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          zIndex: 3,
          background: 'radial-gradient(ellipse 70% 65% at 50% 50%, transparent 20%, rgba(8,8,8,0.85) 100%)',
        }}
      />

      {/* ── Top lime atmospheric glow ── */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          zIndex: 3,
          background: 'radial-gradient(ellipse 60% 35% at 50% -5%, rgba(168,230,61,0.12), transparent)',
        }}
      />

      {/* ── Mouse-parallax blobs ── */}
      <motion.div
        className="absolute rounded-full blur-3xl pointer-events-none"
        style={{
          zIndex: 2, width: 600, height: 600,
          top: '5%', left: '18%',
          background: 'radial-gradient(circle, rgba(155,127,232,0.14) 0%, transparent 70%)',
          x: animate ? bx1 : 0, y: animate ? by1 : 0,
        }}
      />
      <motion.div
        className="absolute rounded-full blur-2xl pointer-events-none"
        style={{
          zIndex: 2, width: 350, height: 350,
          bottom: '10%', right: '12%',
          background: 'radial-gradient(circle, rgba(168,230,61,0.1) 0%, transparent 70%)',
          x: animate ? bx2 : 0, y: animate ? by2 : 0,
        }}
      />

      {/* ── Illustration character ── */}
      <HeroCharacter />

      {/* ── Main content ── */}
      <motion.div
        className="relative text-center px-4 max-w-4xl mx-auto"
        style={{ zIndex: 10, y: animate ? yContent : 0, opacity: animate ? fade : 1, scale: animate ? scale : 1 }}
      >
        {/* Status pill */}
        <div
          className={`${styles.pill} inline-flex items-center gap-2 rounded-full px-4 py-1.5 mb-8 cursor-default`}
          style={{ background: 'rgba(168,230,61,0.07)', border: '1px solid rgba(168,230,61,0.22)' }}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-lime motion-safe:animate-pulse" />
          <span className="text-lime text-sm font-medium tracking-wide">Built for CS Students in India</span>
          <span className="w-1.5 h-1.5 rounded-full bg-lime motion-safe:animate-pulse" />
        </div>

        {/* Headline */}
        <div className="overflow-hidden mb-2">
          <h1 className={`${styles.headline} font-poppins font-extrabold text-5xl sm:text-6xl md:text-7xl leading-[1.1] text-center text-balance`}>
            <span className="text-white">Your One-Stop Hub for Tech </span>
            <span className="relative inline-block overflow-hidden align-bottom text-lime motion-safe:min-w-[200px]">
              {animate ? <RotatingWord /> : WORDS[0]}
            </span>
          </h1>
        </div>

        {/* Sub */}
        <p className={`${styles.description} text-gray-300 text-lg md:text-xl max-w-2xl mx-auto mt-5 mb-10 leading-relaxed font-light`}>
          Curated{' '}
          <span className="text-lime font-medium">jobs, AI tools, roadmaps & blogs</span>
          {' '}— everything a CS fresher needs to{' '}
          <span className="text-white font-medium">land their dream role.</span>
        </p>

        {/* CTAs */}
        <div className={`${styles.actions} flex flex-col sm:flex-row gap-4 justify-center mb-12`}>
          <MagneticButton motionEnabled={animate} href="/jobs" className="btn-lime btn-primary-pulse motion-reduce:!animate-none inline-block px-10 py-4 text-base font-bold rounded-xl">
            Browse Jobs
          </MagneticButton>
          <MagneticButton
            motionEnabled={animate}
            href="/resources"
            className="inline-block px-10 py-4 text-base rounded-xl font-semibold text-white/80 hover:text-white hover:bg-white/8 transition-all duration-200"
            style={{ border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(255,255,255,0.04)' }}
          >
            Explore Resources
          </MagneticButton>
        </div>

        {/* Social proof — real visitor count; hidden when it isn't available */}
        {(stats?.students ?? 0) > 0 && (
        <div className={`${styles.proof} flex items-center justify-center gap-2.5`}>
          <span className="inline-flex items-center gap-1.5 text-sm font-medium px-3 py-1 rounded-full"
            style={{ background: 'rgba(168,230,61,0.1)', color: '#A8E63D', border: '1px solid rgba(168,230,61,0.2)' }}>
            <span className="w-1.5 h-1.5 rounded-full bg-lime motion-safe:animate-pulse"/>
            {compactCount(stats?.students ?? 0)}+
          </span>
          <span className="text-gray-400 text-sm">students already learning together</span>
        </div>
        )}
      </motion.div>

      {/* ── Stats bar ── */}
      <motion.div
        style={{ zIndex: 10, y: animate ? yStats : 0 }}
        className={`${styles.stats} relative w-full max-w-3xl mx-auto mt-16 px-4`}
      >
        <div
          className="relative rounded-2xl px-6 py-6 grid grid-cols-2 md:grid-cols-4 gap-6 overflow-hidden"
          style={{
            background: 'rgba(8,8,8,0.9)',
            border: '1px solid rgba(168,230,61,0.12)',
            boxShadow: '0 4px 40px rgba(0,0,0,0.7), inset 0 1px 0 rgba(168,230,61,0.06)',
            backdropFilter: 'blur(20px)',
          }}
        >
          {/* Animated sweep line */}
          <div className="absolute top-0 left-0 right-0 h-px overflow-hidden pointer-events-none">
            {animate && <motion.div
              className="h-px w-28 rounded-full"
              style={{ background: 'linear-gradient(90deg, transparent, #A8E63D, transparent)' }}
              animate={{ x: ['-10%', '110%'] }}
              transition={{ duration: 3.5, repeat: Infinity, ease: 'linear', repeatDelay: 2 }}
            />}
          </div>
          {liveStats.map(({ label, value, suffix }, i) => (
            <div key={label} className={`${styles.stat} text-center`} style={{ animationDelay: `${1.1 + i * 0.08}s` }}>
              <p className="font-poppins font-bold text-2xl text-lime tabular-nums">
                {animate ? <NumberTicker value={value} suffix={suffix} /> : `${value.toLocaleString()}${suffix}`}
              </p>
              <p className="text-gray-400 text-xs mt-1 font-light">{label}</p>
            </div>
          ))}
        </div>
      </motion.div>

      {/* ── Chip marquee ── */}
      <div className={`${styles.marquee} relative z-10 w-full mt-10 overflow-hidden`}>
        <div className="absolute left-0 top-0 bottom-0 w-24 z-10 pointer-events-none motion-reduce:hidden"
          style={{ background: 'linear-gradient(to right, #080808, transparent)' }} />
        <div className="absolute right-0 top-0 bottom-0 w-24 z-10 pointer-events-none motion-reduce:hidden"
          style={{ background: 'linear-gradient(to left, #080808, transparent)' }} />
        <div className="flex gap-3 w-max animate-marquee-chips motion-reduce:!animate-none motion-reduce:w-full motion-reduce:flex-wrap motion-reduce:justify-center">
          {[...CHIPS, ...CHIPS].map((chip, i) => (
            <span key={i} aria-hidden={i >= CHIPS.length || undefined}
              className={`whitespace-nowrap px-4 py-1.5 rounded-full text-xs font-light text-slate-500 flex-shrink-0 tracking-wide ${i >= CHIPS.length ? 'motion-reduce:hidden' : ''}`}
              style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.06)' }}>
              {chip}
            </span>
          ))}
        </div>
      </div>

      {/* ── Scroll hint ── */}
      <motion.div
        style={{ zIndex: 10, opacity: animate ? fade : 1 }}
        className={`${styles.hint} relative mt-10 flex flex-col items-center gap-1 text-slate-600`}
      >
        <span className="text-xs tracking-[0.2em] uppercase font-light">Scroll</span>
        <div className={styles.arrow}>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </motion.div>
    </section>
  );
}

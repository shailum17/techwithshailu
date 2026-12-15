'use client';

import { useRef } from 'react';
import { motion, useMotionValue } from 'framer-motion';

interface MagneticButtonProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  href?: string;
  target?: string;
  rel?: string;
  onClick?: () => void;
  motionEnabled?: boolean;
}

/**
 * Button that subtly moves toward the cursor on hover.
 * Renders as <a> if href is provided, otherwise <button>.
 */
export default function MagneticButton({
  children,
  className = '',
  style: styleProp,
  href,
  target,
  rel,
  onClick,
  motionEnabled = true,
}: MagneticButtonProps) {
  const ref = useRef<HTMLElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  const handleMove = (e: React.MouseEvent) => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    x.set((e.clientX - cx) * 0.3);
    y.set((e.clientY - cy) * 0.3);
  };

  const handleLeave = () => {
    x.set(0);
    y.set(0);
  };

  const props = {
    style: { x: motionEnabled ? x : 0, y: motionEnabled ? y : 0, ...styleProp },
    onMouseMove: motionEnabled ? handleMove : undefined,
    onMouseLeave: motionEnabled ? handleLeave : undefined,
    transition: { type: 'spring' as const, stiffness: 200, damping: 15 },
    className,
    onClick,
  };

  if (href) {
    return (
      <motion.a {...props} ref={ref as React.RefObject<HTMLAnchorElement>} href={href} target={target} rel={rel}>
        {children}
      </motion.a>
    );
  }

  return (
    <motion.button {...props} ref={ref as React.RefObject<HTMLButtonElement>}>
      {children}
    </motion.button>
  );
}

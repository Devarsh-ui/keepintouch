import React from "react";
import { motion } from "framer-motion";

/**
 * Ambient obsidian backdrop matching the reference design:
 * subtle concentric radar rings + glossy 3D-inspired sculptural shapes
 * in soft white/blush, warm buttery cream, and icy blue-white.
 */
export function AmbientHero({ variant = "hero", className = "" }) {
  const compact = variant === "auth";
  return (
    <div
      className={`ambient-stage ${compact ? "ambient-auth" : "ambient-hero"} ${className}`}
      aria-hidden="true"
    >
      {/* Subtle concentric orbital rings */}
      <div className="ambient-rings">
        <span className="ambient-ring ring-1" />
        <span className="ambient-ring ring-2" />
        <span className="ambient-ring ring-3" />
        <span className="ambient-ring ring-4" />
      </div>

      {/* Top-right glossy icy blue-white torus (positioned behind mockup) */}
      <motion.div
        className="sculpt sculpt-torus"
        initial={{ opacity: 0, scale: 0.92, rotate: -10 }}
        animate={{
          opacity: compact ? 0.45 : 0.42,
          scale: 1,
          y: [0, -8, 0],
          rotate: [-10, -5, -10],
        }}
        transition={{
          opacity: { duration: 0.7 },
          scale: { duration: 0.7 },
          y: { duration: 7.5, repeat: Infinity, ease: "easeInOut" },
          rotate: { duration: 9, repeat: Infinity, ease: "easeInOut" },
        }}
      />

      {/* Far right warm buttery cream glossy pill blob */}
      <motion.div
        className="sculpt sculpt-cream"
        initial={{ opacity: 0, scale: 0.9, y: 12 }}
        animate={{
          opacity: compact ? 0.42 : 0.36,
          scale: 1,
          y: [0, 10, 0],
          rotate: [-18, -12, -18],
        }}
        transition={{
          opacity: { duration: 0.8, delay: 0.1 },
          scale: { duration: 0.8, delay: 0.1 },
          y: { duration: 8.5, repeat: Infinity, ease: "easeInOut" },
          rotate: { duration: 10, repeat: Infinity, ease: "easeInOut" },
        }}
      />

      {/* Far bottom-left matte-glossy curved loop/ribbon (never overlaps text) */}
      <motion.svg
        className="sculpt sculpt-ribbon"
        viewBox="0 0 260 280"
        fill="none"
        initial={{ opacity: 0, x: -16 }}
        animate={{
          opacity: compact ? 0.28 : 0.24,
          x: 0,
          y: [0, -6, 0],
          rotate: [0, 2.5, 0],
        }}
        transition={{
          opacity: { duration: 0.8, delay: 0.15 },
          x: { duration: 0.8, delay: 0.15 },
          y: { duration: 9, repeat: Infinity, ease: "easeInOut" },
          rotate: { duration: 11, repeat: Infinity, ease: "easeInOut" },
        }}
      >
        <defs>
          <linearGradient id="ribbonMain" x1="20" y1="30" x2="210" y2="240" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="48%" stopColor="#F5ECEA" />
            <stop offset="100%" stopColor="#D7C7C5" />
          </linearGradient>
          <radialGradient id="ribbonCap" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="60%" stopColor="#EFE4E1" />
            <stop offset="100%" stopColor="#C4B0AE" />
          </radialGradient>
        </defs>
        <path
          d="M-24 198C12 224 62 200 66 154C71 102 20 82 40 50C60 18 112 26 144 64C182 108 164 166 126 184C92 200 76 168 92 142"
          stroke="url(#ribbonMain)"
          strokeWidth="44"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="92" cy="142" r="22" fill="url(#ribbonCap)" opacity="0.92" />
      </motion.svg>

      {/* Soft lavender glow dot */}
      <motion.span
        className="sculpt sculpt-glow-dot"
        animate={{ opacity: [0.35, 0.7, 0.35], scale: [1, 1.15, 1] }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
      />
    </div>
  );
}

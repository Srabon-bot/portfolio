"use client";

/*
 * TopBar — sticky navigation bar at the top of every page.
 *
 * Clay playful layout (3-column CSS grid):
 *   [SRABON wordmark]  |  [Chapter links — truly centred]  |  [Resume]
 *
 * Chapters: Projects, Skills, About, Education, Contact
 */

import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/types";
import { ThemeToggle } from "./ThemeToggle";

interface TopBarProps {
  profile: Profile;
}

const navLinks = [
  { label: "Projects",   href: "#projects"   },
  { label: "Skills",     href: "#skills"     },
  { label: "About",      href: "#about"      },
  { label: "Education",  href: "#education"  },
  { label: "Contact",    href: "#contact"    },
];

function HamburgerIcon({ open }: { open: boolean }) {
  return (
    <span className="flex flex-col gap-[5px] w-5" aria-hidden="true">
      <span
        className="block h-px bg-text transition-transform duration-200 origin-center"
        style={{ transform: open ? "translateY(6px) rotate(45deg)" : "none" }}
      />
      <span
        className="block h-px bg-text transition-opacity duration-200"
        style={{ opacity: open ? 0 : 1 }}
      />
      <span
        className="block h-px bg-text transition-transform duration-200 origin-center"
        style={{ transform: open ? "translateY(-6px) rotate(-45deg)" : "none" }}
      />
    </span>
  );
}

export function TopBar({ profile }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  /* Drawer animation is JS-driven — honor the OS reduced-motion setting */
  const reduceMotion = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const drawerRef  = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  /* Warm paper shadow once the page is scrolled */
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen || !drawerRef.current) return;
    const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
      'a[href], button, [tabindex]:not([tabindex="-1"])'
    );
    const first = focusable[0];
    const last  = focusable[focusable.length - 1];
    const trap  = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last.focus(); }
      } else {
        if (document.activeElement === last)  { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", trap);
    first?.focus();
    return () => document.removeEventListener("keydown", trap);
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <header
      className={`top-bar sticky top-0 z-50 w-full transition-shadow duration-300 ${scrolled ? "bar-shadow" : ""}`}
      style={{
        background:   "var(--top-bar-bg, var(--color-bg))",
        borderBottom: "2.5px solid var(--color-ink)",
      }}
    >
      <nav aria-label="Main navigation">
        <div
          className="mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between"
          style={{ maxWidth: "1280px" }}
        >
          {/* Left — SRABON wordmark (anchored to left corner) */}
          <div className="flex-1 flex justify-start">
            <Link
              href="/"
              aria-label="Go to home"
              className="flex items-center whitespace-nowrap shrink-0"
              style={{
                fontFamily:    "var(--font-fredoka), var(--font-nunito), system-ui, sans-serif",
                fontWeight:    600,
                fontSize:      "1.45rem",
                letterSpacing: "0.03em",
                color:         "var(--color-text)",
                transition:    "color 0.2s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = "var(--color-accent-soft)")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "var(--color-text)")}
            >
              SRABON
            </Link>
          </div>

          {/* Centre — the five chapter links, truly centred (xl+ only;
              drawer covers below) */}
          <div className="hidden xl:flex flex-1 justify-center">
            <ul className="flex items-center gap-6 list-none">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="text-sm font-bold text-muted hover:text-text transition-colors whitespace-nowrap px-3 py-1.5 rounded-full hover:bg-lavender/60"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Right — ThemeToggle (md+) + Resume clay pill (md+) + Hamburger */}
          <div className="flex-1 flex items-center justify-end gap-3 sm:gap-4">
            {/* Theme toggle (md and up — phone users flip paper in the drawer) */}
            <div className="hidden md:inline-flex">
              <ThemeToggle />
            </div>

            {/* Resume clay pill button (navigates to /resume page) */}
            <Link
              href="/resume"
              className="hidden md:inline-flex items-center justify-center text-sm font-bold text-on-pastel px-4 py-1 min-h-11 whitespace-nowrap shrink-0 clay-btn"
              style={{ background: "var(--action-pill)", borderRadius: "9999px", borderWidth: "2.5px" }}
            >
              Resume
            </Link>

            {/* Mobile / Tablet Hamburger (< lg) */}
            <button
              ref={triggerRef}
              id="mobile-menu-trigger"
              className="xl:hidden flex items-center justify-center p-2.5 min-w-11 min-h-11 -mr-2 text-text"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu-panel"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <HamburgerIcon open={menuOpen} />
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile / Tablet Drawer (< lg) — clay spring in/out */}
      <AnimatePresence>
      {menuOpen && (
        <motion.div
          id="mobile-menu-panel"
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="xl:hidden flex flex-col px-6 py-5 gap-4 overflow-y-auto"
          style={{
            background:   "var(--color-surface)",
            borderTop:    "1px solid var(--color-border)",
            maxHeight:    "calc(100dvh - 3.5rem)",
          }}
          initial={reduceMotion ? false : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -8, transition: { duration: 0.15 } }}
          transition={{ duration: 0.25, ease: "easeOut" }}
        >
          {/* Numbered contents */}
          {navLinks.map((link, i) => (
            <a
              key={link.href}
              href={link.href}
              className="flex items-baseline gap-3 text-sm font-bold text-muted hover:text-text transition-colors py-1.5"
              onClick={closeMenu}
            >
              <span
                aria-hidden="true"
                className="text-xs font-bold inline-flex items-center justify-center w-8 h-8"
                style={{
                  color: "var(--color-on-pastel)",
                  background: i % 2 === 0 ? "var(--color-peach)" : "var(--color-sky)",
                  border: "2px solid var(--color-ink)",
                  borderRadius: "9999px",
                  alignSelf: "center",
                }}
              >
                {i + 1}
              </span>
              <span>{link.label}</span>
            </a>
          ))}

          <div aria-hidden="true" className="rule-gold" />

          {/* Resume — green clay pill */}
          <Link
            href="/resume"
            className="self-start inline-flex items-center px-5 py-2.5 min-h-11 text-sm font-bold clay-btn"
            style={{ background: "var(--color-accent)", color: "var(--color-on-accent)", borderRadius: "9999px" }}
            onClick={closeMenu}
          >
            Resume
          </Link>

          {/* Email in mobile drawer */}
          <a
            href={`mailto:${profile.email}`}
            className="text-sm text-muted hover:text-accent-soft transition-colors py-1 truncate"
            onClick={closeMenu}
          >
            {profile.email}
          </a>

          {/* Theme toggle in the drawer too, so phone users can flip paper */}
          <div className="flex items-center justify-between pt-1">
            <span className="text-sm font-bold text-muted">Dark clay</span>
            <ThemeToggle />
          </div>

          {/* Social icons row */}
          <div className="flex items-center gap-5 pt-2">
            {profile.linkedin && (
              <a href={profile.linkedin} target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="text-faint hover:text-accent-soft transition-colors">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
              </a>
            )}
            {profile.github && (
              <a href={profile.github} target="_blank" rel="noopener noreferrer" aria-label="GitHub" className="text-faint hover:text-accent-soft transition-colors">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0 1 12 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/></svg>
              </a>
            )}
            <a href={`mailto:${profile.email}`} aria-label="Email" className="text-faint hover:text-accent-soft transition-colors">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
            </a>
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </header>
  );
}

"use client";

/*
 * Dev-only preview switch for the two design directions.
 * Not rendered in production — see layout.tsx.
 */

import { useEffect, useState } from "react";

type Skin = "current" | "aurora" | "neon";

const SKINS: { id: Skin; label: string }[] = [
  { id: "current", label: "Current" },
  { id: "aurora", label: "Aurora" },
  { id: "neon", label: "Neon" },
];

function readSkin(): Skin {
  const skin = document.documentElement.dataset.skin;
  return skin === "aurora" || skin === "neon" ? skin : "current";
}

export function DesignSkinToggle() {
  const [mounted, setMounted] = useState(false);
  const [skin, setSkin] = useState<Skin>("current");

  useEffect(() => {
    setSkin(readSkin());
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const apply = (next: Skin) => {
    const root = document.documentElement;
    /* Suppress transitions for the swap so shadows and colors do not smear. */
    root.classList.add("skin-switching");
    if (next === "current") {
      root.removeAttribute("data-skin");
    } else {
      root.dataset.skin = next;
    }
    try {
      localStorage.setItem("design-skin", next);
    } catch {
      /* storage unavailable — the choice lasts for this session */
    }
    setSkin(next);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => root.classList.remove("skin-switching"))
    );
  };

  return (
    <div className="design-skin-toggle" role="group" aria-label="Design preview">
      <span className="design-skin-toggle__label" aria-hidden="true">
        Design
      </span>
      {SKINS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={skin === id}
          onClick={() => apply(id)}
          className="design-skin-toggle__btn"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

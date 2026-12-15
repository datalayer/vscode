/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The ring of the three products at the top of the Home page's overview:
 * Ready, Studio and Serve around the agent, and back. The drawing is the
 * design system's (`SvgAgentsRing`); this places it, in the editor's
 * colours, beside the one line that reads it. A step is a link to its
 * product: following it asks the host to show the product's view.
 *
 * @module home/ProductsRing
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Heading, Text } from "@primer/react";
import {
  agentsRingInks,
  type AgentsRingStep,
  SvgAgentsRing,
} from "@datalayer/design/lib/svg/agents/SvgAgentsRing";
import {
  Box,
  type ColorPalette,
  getColorPalette,
} from "@datalayer/primer-addons";
import type { ProductKey } from "../../src/products/overview";
import {
  editorPalette,
  productInksOf,
  RING_LINE,
  RING_VERBS_FROM_PX,
  ringModeOf,
  STEP_PRODUCTS,
} from "./ringPalette";

/**
 * The palette the ring is drawn in: the `vscode` palette of the editor's
 * mode, with the editor's own background and foreground. Read again when
 * the editor changes its color theme (it rewrites the page's variables and
 * the body's classes).
 *
 * @param colorMode - The mode the page was given, taken when the body says none.
 *
 * @returns The palette.
 */
export function useRingPalette(colorMode: "light" | "dark"): ColorPalette {
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    if (typeof MutationObserver === "undefined") {
      return undefined;
    }
    const observer = new MutationObserver(() =>
      setChanges((count) => count + 1),
    );
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "class"],
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);
  return useMemo(() => {
    const mode = ringModeOf([...document.body.classList], colorMode);
    const styles = getComputedStyle(document.documentElement);
    return editorPalette(getColorPalette("vscode", mode), (variable) =>
      styles.getPropertyValue(variable),
    );
    // `changes` counts the editor's theme changes: the page is read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorMode, changes]);
}

/**
 * Each product's colour in a palette: its step's ink on the ring.
 *
 * @param palette - The palette the ring is drawn in.
 *
 * @returns The inks, by product.
 */
export function productInks(palette: ColorPalette): Record<ProductKey, string> {
  return productInksOf(agentsRingInks(palette));
}

/** Props of the ring's panel. */
export interface ProductsRingProps {
  palette: ColorPalette;
  /** Shows a product: asked when its step is followed. */
  onSelect: (product: ProductKey) => void;
}

/** The ring, beside its line. */
export function ProductsRing({ palette, onSelect }: ProductsRingProps) {
  const holder = useRef<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const element = holder.current;
    if (!element || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setNarrow(entry.contentRect.width < RING_VERBS_FROM_PX);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <Box
      as="section"
      aria-labelledby="home-ring"
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 4,
        border: "1px solid",
        borderColor: "border.default",
        borderRadius: 2,
        p: 3,
      }}
    >
      <Box
        ref={holder}
        sx={{ flex: "0 1 340px", minWidth: 0, maxWidth: 340, mx: "auto" }}
      >
        <SvgAgentsRing
          animated
          palette={palette}
          title="Agent Ready, Agent Studio and Agent Server: one loop around your agent"
          verbs={narrow ? { ready: "", studio: "", serve: "" } : undefined}
          hrefs={{ ready: "#ready", studio: "#studio", serve: "#serve" }}
          onSelect={(step: AgentsRingStep, event) => {
            // The page has no address to go to: the host shows the view.
            event.preventDefault();
            onSelect(STEP_PRODUCTS[step]);
          }}
        />
      </Box>
      <Box sx={{ flex: "1 1 260px", minWidth: 0 }}>
        <Heading as="h2" id="home-ring" sx={{ fontSize: 3, mb: 2 }}>
          One loop around your agent
        </Heading>
        <Text as="p" sx={{ fontSize: 2, m: 0 }}>
          {RING_LINE}
        </Text>
        <Text as="p" sx={{ color: "fg.muted", mt: 2, mb: 0 }}>
          Pick a step on the ring to open its view in the sidebar.
        </Text>
      </Box>
    </Box>
  );
}

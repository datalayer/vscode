/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Home page's first tab: the three products at a glance. The score
 * today beside the score with an agent server, the steps to get set up,
 * then Agent Ready, Agent Studio and Agent Server each as a card with its
 * figures and its actions. What is shown is built by the extension host
 * (`products/overview`); a button asks the host for a command the overview
 * itself names.
 *
 * @module webview/home/Overview
 */

import React from "react";
import { Button, Heading, Text } from "@primer/react";
import { Box } from "@datalayer/primer-addons";
import {
  ArrowRightIcon,
  CheckCircleFillIcon,
  CircleIcon,
  HubotIcon,
  MeterIcon,
  ServerIcon,
  type Icon,
} from "@primer/octicons-react";
import type {
  HomeOverview,
  OverviewScore,
  ProductCard,
  ProductKey,
  SetupStep,
} from "../../src/products/overview";

const PRODUCT_ICONS: Record<ProductKey, Icon> = {
  ready: MeterIcon,
  studio: HubotIcon,
  server: ServerIcon,
};

const PANEL = {
  border: "1px solid",
  borderColor: "border.default",
  borderRadius: 2,
  bg: "canvas.subtle",
  p: 3,
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  gap: 2,
} as const;

/** A figure: a large value over what it counts. */
function Figure({
  value,
  unit,
  says,
}: {
  value: string;
  unit?: string;
  says: string;
}) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
        <Text sx={{ fontSize: 5, fontWeight: "bold", lineHeight: 1.1 }}>
          {value}
        </Text>
        {unit && <Text sx={{ color: "fg.muted" }}>{unit}</Text>}
      </Box>
      <Text as="p" sx={{ color: "fg.muted", fontSize: 0, m: 0 }}>
        {says}
      </Text>
    </Box>
  );
}

/** The score today, beside the score with an agent server when it is higher. */
function ScorePanel({
  score,
  onAct,
}: {
  score: OverviewScore | null;
  onAct: (command: string) => void;
}) {
  return (
    <Box as="section" aria-labelledby="home-score" sx={PANEL}>
      <Heading as="h2" id="home-score" sx={{ fontSize: 2 }}>
        Your score
      </Heading>
      {score ? (
        <>
          <Text as="p" sx={{ color: "fg.muted", m: 0 }}>
            How well an AI agent can find, read, use and pay {score.domain}.
          </Text>
          <Box sx={{ display: "flex", gap: 5, flexWrap: "wrap", mt: 1 }}>
            <Figure
              value={`${score.score}`}
              unit={`out of ${score.scoreMax}${score.grade ? ` · ${score.grade}` : ""}`}
              says="today"
            />
            {score.withAgentServer !== null && (
              <Figure
                value={`${score.withAgentServer}`}
                unit={`out of ${score.scoreMax}`}
                says={
                  score.closedByAgentServer > 0
                    ? `with Agent Server: it closes ${score.closedByAgentServer} of the fixes to do first`
                    : "with Agent Server in front of your site"
                }
              />
            )}
          </Box>
          {score.verdict && (
            <Text as="p" sx={{ m: 0 }}>
              {score.verdict}
            </Text>
          )}
        </>
      ) : (
        <>
          <Text as="p" sx={{ color: "fg.muted", m: 0 }}>
            No website was audited yet. Agent Ready scores how well an AI agent
            can find, read, use and pay your website, out of 100, and says what
            to fix first. The audit runs on this machine.
          </Text>
          <Box>
            <Button
              variant="primary"
              onClick={() => onAct("datalayer.agentReady.audit")}
            >
              Audit a Website
            </Button>
          </Box>
        </>
      )}
    </Box>
  );
}

/** The steps to get set up: done or to do, the next one with the primary button. */
function SetupPanel({
  steps,
  says,
  onAct,
}: {
  steps: SetupStep[];
  says: string;
  onAct: (command: string) => void;
}) {
  const next = steps.find((step) => step.state === "todo");
  return (
    <Box as="section" aria-labelledby="home-setup" sx={PANEL}>
      <Box sx={{ display: "flex", alignItems: "baseline", gap: 2 }}>
        <Heading as="h2" id="home-setup" sx={{ fontSize: 2, flex: 1 }}>
          Get set up
        </Heading>
        <Text sx={{ color: "fg.muted", fontSize: 0 }}>{says}</Text>
      </Box>
      <Box
        as="ol"
        aria-label="Get set up"
        sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 2 }}
      >
        {steps.map((step) => (
          <Box
            as="li"
            key={step.key}
            data-step={step.key}
            data-state={step.state}
            sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}
          >
            <Box
              sx={{
                pt: "2px",
                color: step.state === "done" ? "success.fg" : "fg.muted",
              }}
            >
              {step.state === "done" ? (
                <CheckCircleFillIcon aria-label="Done" />
              ) : (
                <CircleIcon
                  aria-label={step.state === "todo" ? "To do" : "Not checked"}
                />
              )}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Text sx={{ fontWeight: "bold" }}>{step.name}</Text>
              <Text as="p" sx={{ color: "fg.muted", fontSize: 0, m: 0 }}>
                {step.says}
              </Text>
            </Box>
            {step.state === "todo" && (
              <Button
                size="small"
                variant={step === next ? "primary" : "default"}
                onClick={() => onAct(step.command)}
              >
                {step.act}
              </Button>
            )}
          </Box>
        ))}
      </Box>
    </Box>
  );
}

/** One product: what it is for, its figures, its actions, and the way to its view. */
function ProductPanel({
  product,
  ink,
  onAct,
  onOpen,
}: {
  product: ProductCard;
  /** The colour of the product's step on the ring, when the ring is shown. */
  ink?: string;
  onAct: (command: string) => void;
  onOpen: (view: string) => void;
}) {
  const ProductIcon = PRODUCT_ICONS[product.key];
  const id = `home-product-${product.key}`;
  return (
    <Box
      as="section"
      aria-labelledby={id}
      data-product={product.key}
      sx={PANEL}
      style={ink ? { borderTop: `3px solid ${ink}` } : undefined}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
        <Box as="span" style={ink ? { color: ink } : undefined}>
          <ProductIcon />
        </Box>
        <Heading as="h3" id={id} sx={{ fontSize: 2, flex: 1 }}>
          {product.name}
        </Heading>
      </Box>
      <Text as="p" sx={{ color: "fg.muted", m: 0 }}>
        {product.says}
      </Text>
      {product.figures.length > 0 && (
        <Box sx={{ display: "flex", gap: 4, flexWrap: "wrap", my: 1 }}>
          {product.figures.map((figure) => (
            <Figure key={figure.says} value={figure.value} says={figure.says} />
          ))}
        </Box>
      )}
      <Box
        sx={{
          display: "flex",
          gap: 2,
          flexWrap: "wrap",
          mt: "auto",
          pt: 1,
          alignItems: "center",
        }}
      >
        {product.actions.map((action, index) => (
          <Button
            key={action.command}
            size="small"
            variant={index === 0 ? "primary" : "default"}
            onClick={() => onAct(action.command)}
          >
            {action.label}
          </Button>
        ))}
        <Button
          size="small"
          variant="invisible"
          trailingVisual={ArrowRightIcon}
          onClick={() => onOpen(product.view)}
        >
          Open {product.name}
        </Button>
      </Box>
    </Box>
  );
}

/** Props of the overview. */
export interface OverviewProps {
  overview: HomeOverview;
  /** Runs a command the overview names, on the host. */
  onAct: (command: string) => void;
  /** Shows a product's view: its tab of the page. */
  onOpen: (view: string) => void;
  /**
   * The drawing of the three products around the agent, shown first. It is
   * the design system's own: the page passes it once it exists, and nothing
   * is drawn in its place meanwhile.
   */
  ring?: React.ReactNode;
  /** Each product's colour on the ring: its card wears it. */
  inks?: Partial<Record<ProductKey, string>>;
}

/** The three products at a glance. */
export function Overview({
  overview,
  onAct,
  onOpen,
  ring,
  inks,
}: OverviewProps) {
  return (
    <Box sx={{ display: "grid", gap: 3 }}>
      {ring && <Box data-slot="products-ring">{ring}</Box>}
      <Box
        sx={{
          display: "grid",
          gap: 3,
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
        }}
      >
        <ScorePanel score={overview.score} onAct={onAct} />
        <SetupPanel
          steps={overview.steps}
          says={overview.setupSays}
          onAct={onAct}
        />
      </Box>
      <Box
        aria-label="The three products"
        sx={{
          display: "grid",
          gap: 3,
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
        }}
      >
        {overview.products.map((product) => (
          <ProductPanel
            key={product.key}
            product={product}
            ink={inks?.[product.key]}
            onAct={onAct}
            onOpen={onOpen}
          />
        ))}
      </Box>
    </Box>
  );
}

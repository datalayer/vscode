/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Theme provider for VS Code that provides theme to @datalayer/docs components.
 * Re-exports ThemeContext from @datalayer/docs and provides a VS Code-specific provider.
 *
 * @module contexts/ThemeContext
 */

import React, { type ReactNode } from "react";
import { ThemeContext, type ThemeType } from "@datalayer/docs";

export type { ThemeType };

/** Props for the ThemeProvider component. */
export interface ThemeProviderProps {
  theme: ThemeType;
  children: ReactNode;
}

/**
 * Theme provider component that makes the VS Code theme available to all child components.
 * Provides the @datalayer/docs ThemeContext so components in that package can consume it.
 *
 * @example
 * ```tsx
 * <ThemeProvider theme={theme}>
 *   <LexicalEditor {...props} />
 * </ThemeProvider>
 * ```
 */
export function ThemeProvider({ theme, children }: ThemeProviderProps) {
  return (
    <ThemeContext.Provider value={{ theme }}>{children}</ThemeContext.Provider>
  );
}

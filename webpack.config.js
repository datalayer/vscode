/*
 * Copyright (c) 2021-2023 Datalayer, Inc.
 *
 * MIT License
 */

// @ts-nocheck - webpack config uses Node.js require.resolve which TS doesn't recognize

"use strict";

const path = require("path");
const webpack = require("webpack");
const miniSVGDataURI = require("mini-svg-data-uri");
const CopyPlugin = require("copy-webpack-plugin");
const TerserPlugin = require("terser-webpack-plugin");
const { BundleAnalyzerPlugin } = require("webpack-bundle-analyzer");

// Helper to resolve package paths in monorepo (hoisted node_modules)
/**
 * @param {string} packageName
 * @returns {string}
 */
const resolvePackage = (packageName) => {
  try {
    // First try to resolve package.json directly (works for most packages)
    return path.dirname(require.resolve(`${packageName}/package.json`));
  } catch {
    // Fallback: resolve any subpath and extract package directory
    // For packages with exports but no main/package.json export
    try {
      const resolved = require.resolve(packageName);
      const parts = resolved.split(path.sep);
      const nmIndex = parts.lastIndexOf("node_modules");
      if (nmIndex === -1) return path.dirname(resolved);
      // Handle scoped packages (@scope/pkg)
      if (packageName.startsWith("@")) {
        return parts.slice(0, nmIndex + 3).join(path.sep);
      }
      return parts.slice(0, nmIndex + 2).join(path.sep);
    } catch {
      // Last resort: walk up the directory tree to find the nearest
      // ancestor node_modules (supports both simple repos and monorepos)
      let dir = __dirname;
      while (true) {
        const candidate = path.join(dir, "node_modules", packageName);
        if (require("fs").existsSync(candidate)) {
          return candidate;
        }
        const parent = path.dirname(dir);
        if (parent === dir) break; // reached filesystem root
        dir = parent;
      }
      // Final fallback: assume local node_modules
      return path.join(__dirname, "node_modules", packageName);
    }
  }
};

/** @typedef {import('webpack').Configuration} WebpackConfig **/

/** @type WebpackConfig */
const extensionConfig = {
  name: "extension",
  target: "node", // VS Code extensions run in a Node.js-context -> https://webpack.js.org/configuration/node/
  mode: "none", // this leaves the source code as close as possible to the original (when packaging we set this to 'production')
  entry: "./src/preload.ts", // CHANGED: Use preload.ts to force os module loading BEFORE any other code, -> https://webpack.js.org/configuration/entry-context/
  // Disable webpack's default polyfilling of __filename / __dirname.
  // For target: "node", webpack's default replaces both with fake `/index.js`
  // and `/` paths. That breaks @datalayer/core's NodeStorage, which uses
  // `module.createRequire(__filename)` to load `keytar` at runtime — the
  // fake path makes createRequire root the require at the filesystem root,
  // where there is no `node_modules/keytar`. Setting these to `false`
  // tells webpack to leave them alone, so Node fills in the real bundle
  // path at runtime and createRequire resolves real node_modules. See: https://webpack.js.org/configuration/node/
  node: {
    __filename: false,
    __dirname: false,
  },
  output: {
    // the bundle is stored in the 'dist' folder (check package.json), -> https://webpack.js.org/configuration/output/
    path: path.resolve(__dirname, "dist"),
    filename: "extension.js",
    libraryTarget: "commonjs2",
    // The extension host's Node runs import(): the tools entries (ES modules)
    // are loaded with it, as `import` externals.
    environment: {
      dynamicImport: true,
    },
  },
  externals: {
    vscode: "commonjs vscode", // the vscode-module is created on-the-fly and must be excluded. Add other modules that cannot be webpack'ed, -> https://webpack.js.org/configuration/externals/
    os: "commonjs os", // Node.js built-in - must be external to ensure require cache works correctly
    zeromq: "commonjs zeromq", // zeromq has native bindings that must be excluded from webpack
    "cmake-ts": "commonjs cmake-ts", // required by zeromq for loading native modules
    "prebuild-install": "commonjs prebuild-install", // used by native modules, has os.platform() calls
    ws: "commonjs ws", // WebSocket library with optional native bindings (bufferUtil), pulls in prebuild-install
    bufferutil: "commonjs bufferutil", // Optional native module for ws
    "utf-8-validate": "commonjs utf-8-validate", // Optional native module for ws
    pyodide: "commonjs pyodide", // pyodide package is HUGE (~10MB+ WASM), must be external to avoid heap overflow during webpack bundling
    "@github/keytar": "commonjs @github/keytar", // GitHub's keytar fork: ships prebuilt binaries for all platforms in a single multi-platform VSIX (no per-OS rebuild needed). Loaded first by @datalayer/core's NodeStorage.
    // React packages must be EXTERNAL - they should NOT run in Node.js extension context
    // React code with hooks causes "Invalid hook call" warnings when bundled into extension.js
    react: "commonjs react",
    "react-dom": "commonjs react-dom",
    "@primer/react": "commonjs @primer/react", // Has CSS imports that fail in Node.js 22
    // @datalayer packages are BUNDLED (not external) so webpack can handle their React dependencies
    // When webpack encounters React imports in these packages, it externalizes them (because React is external above)
    // This prevents Node.js from trying to load packages with CSS imports at runtime
    // EXCEPTION: /tools exports must be external to avoid bundling dependencies with os.platform() calls
    // ES modules, loaded with a native import() at activation (Node's ESM
    // loader), never through require.
    "@datalayer/jupyter-react/tools": "import @datalayer/jupyter-react/tools",
    "@datalayer/docs/lib/tools/index.js":
      "import @datalayer/docs/lib/tools/index.js",
    "@jupyterlab/application": "commonjs @jupyterlab/application",
    "@jupyterlab/notebook": "commonjs @jupyterlab/notebook",
    "@jupyterlab/cells": "commonjs @jupyterlab/cells",
    "@jupyterlab/completer": "commonjs @jupyterlab/completer",
    "@lexical/react": "commonjs @lexical/react",
    lexical: "commonjs lexical",
    // modules added here also need to be added in the .vscodeignore file
  },
  resolve: {
    // support reading TypeScript and JavaScript files, -> https://github.com/TypeStrong/ts-loader
    extensions: [".ts", ".js"],
  },
  module: {
    rules: [
      {
        test: /\.css$/,
        use: "null-loader", // Ignore CSS imports in extension context (Node.js 22 can't load CSS)
      },
      {
        test: /\.(woff|woff2|eot|ttf|otf|svg|png|jpg|jpeg|gif)$/,
        type: "asset/resource", // Handle font/image assets
      },
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        use: [
          {
            loader: "ts-loader",
            options: {
              // Transpile only - do NOT run ts-loader's full type checker here.
              // Type safety is enforced separately by `npm run type-check`
              // (`tsc --noEmit`, which passes cleanly). Full type-checking in
              // ts-loader builds an in-memory TS program spanning all of
              // node_modules' declaration files, which (a) is the dominant
              // memory consumer that pushed this bundle past the Node heap and
              // (b) surfaced false positives caused by duplicate `zod`/type
              // copies in the monorepo that `tsc` (with the project's module
              // resolution) does not report.
              transpileOnly: true,
            },
          },
        ],
      },
      {
        test: /\.(c|m)?js/,
        resolve: {
          fullySpecified: false,
        },
      },
      // Ignore CSS files in extension bundle since they're not needed in Node.js context
      {
        test: /\.css$/,
        use: "null-loader",
      },
      // Handle other assets that might be imported
      {
        test: /\.(png|jpg|jpeg|gif|svg|woff|woff2|eot|ttf|otf)$/,
        use: "null-loader",
      },
      // Ignore Python wheel files (not needed in Node.js extension context)
      {
        test: /\.whl$/,
        use: "null-loader",
      },
      // Ignore WASM files (not needed in Node.js extension context)
      {
        test: /\.wasm$/,
        use: "null-loader",
      },
      // Python file loader (for Pyodide kernel in native notebooks)
      {
        test: /pyodide_kernel\.py$/,
        type: "asset/source",
      },
    ],
  },
  devtool: "nosources-source-map",
  infrastructureLogging: {
    level: "log", // enables logging required for problem matchers
  },
};

// Webpack's `performance` hints assume a network round-trip and warn for
// any asset over 244 KiB. VS Code webviews instead load bundles from local
// disk via `vscode-webview-resource://`, so the network heuristic doesn't
// apply: a 5 MiB lazy chunk costs the same as a 200 KiB one. Disabling
// these hints removes noise from `npm run compile` without hiding real
// regressions — bundle-size tracking already happens through
// `npm run analyze` (treemap reports), which is the right tool for it.
const WEBVIEW_PERFORMANCE_HINTS = { hints: false };

const webviewConfig = {
  name: "webview",
  target: "web",
  // Use development mode when WEBVIEW_DEBUG=1 to preserve console.log and avoid minification
  mode: process.env.WEBVIEW_DEBUG ? "development" : "production",
  // Source map strategy:
  // - Development (WEBVIEW_DEBUG=1): inline-source-map for easy debugging
  // - Production (default): hidden-source-map generates .map files without bundle bloat
  // Reference: https://github.com/microsoft/vscode/issues/145292#issuecomment-1072879043
  devtool: process.env.WEBVIEW_DEBUG
    ? "inline-source-map"
    : "hidden-source-map",
  entry: "./webview/notebook/main.ts",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "webview.js",
  },
  performance: WEBVIEW_PERFORMANCE_HINTS,
  optimization: {
    // Disable code splitting to avoid RuntimeIdRuntimeModule conflicts with WASM
    splitChunks: false,
    runtimeChunk: false,
  },
  // Suppress warnings from external dependencies
  ignoreWarnings: [
    {
      module: /node_modules\/@jupyterlite\/pyodide-kernel/,
      message:
        /Critical dependency: the request of a dependency is an expression/,
    },
  ],
  resolve: {
    extensions: [".ts", ".tsx", ".js", ".jsx", ".json", ".svg"],
    symlinks: true,
    // Include root node_modules for hoisted packages in monorepo
    // Walk up from project dir to find the nearest ancestor node_modules
    // (works for both standalone repos and monorepos with arbitrary nesting)
    modules: (() => {
      const dirs = ["node_modules"];
      let dir = __dirname;
      while (true) {
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
        const candidate = path.join(dir, "node_modules");
        if (require("fs").existsSync(candidate)) {
          dirs.push(candidate);
          break;
        }
      }
      return dirs;
    })(),
    fallback: {
      process: require.resolve("process/browser"),
      stream: false,
      buffer: require.resolve("buffer/"),
      assert: false,
    },
    // Deduplicate CodeMirror modules to prevent multiple instances
    alias: {
      // Force all imports to use the same instance
      // Use resolvePackage helper to find packages in hoisted node_modules (monorepo)
      react: resolvePackage("react"),
      "react-dom": resolvePackage("react-dom"),
      // Use bundler build for stable WASM loading in VS Code webviews.
      "loro-crdt": require.resolve("loro-crdt/bundler"),
      "@codemirror/state": resolvePackage("@codemirror/state"),
      "@codemirror/view": resolvePackage("@codemirror/view"),
      "@codemirror/language": resolvePackage("@codemirror/language"),
      "@codemirror/commands": resolvePackage("@codemirror/commands"),
      "@codemirror/search": resolvePackage("@codemirror/search"),
      "@codemirror/autocomplete": resolvePackage("@codemirror/autocomplete"),
      "@codemirror/lint": resolvePackage("@codemirror/lint"),
      // Also deduplicate yjs to prevent synchronization issues
      yjs: resolvePackage("yjs"),
      "y-protocols": resolvePackage("y-protocols"),
      "y-websocket": resolvePackage("y-websocket"),
    },
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: "ts-loader",
          options: {
            configFile: path.join(__dirname, "tsconfig.webview.json"),
            experimentalWatchApi: true,
            // transpileOnly enables hot-module-replacement
            transpileOnly: true,
          },
        },
      },
      { test: /\.raw\.css$/, type: "asset/source" },
      {
        test: /(?<!\.raw)\.css$/,
        use: [require.resolve("style-loader"), require.resolve("css-loader")],
      },
      {
        // Keep font files as emitted assets (no inlining), matching
        // the working UI/jupyter-react behavior for MathJax CHTML fonts.
        test: /\.(eot|ttf|woff2?)(\?v=\d+\.\d+\.\d+)?$/i,
        type: "asset/resource",
      },
      {
        test: /\.(jpe?g|png|gif|ico|map)(\?v=\d+\.\d+\.\d+)?$/i,
        type: "asset/resource",
      },
      {
        // In .css files, svg is loaded as a data URI.
        test: /\.svg(\?v=\d+\.\d+\.\d+)?$/,
        issuer: /\.css$/,
        type: "asset",
        generator: {
          dataUrl: (content) => miniSVGDataURI(content.toString()),
        },
      },
      {
        // In .ts and .tsx files (both of which compile to .js), svg files
        // must be loaded as a raw string instead of data URIs.
        test: /\.svg(\?v=\d+\.\d+\.\d+)?$/,
        issuer: /\.js$/,
        type: "asset/source",
      },
      {
        test: /\.(c|m)?js/,
        resolve: {
          fullySpecified: false,
        },
      },
      // Ship the JupyterLite service worker.
      {
        resourceQuery: /text/,
        type: "asset/resource",
        generator: {
          filename: "[name][ext]",
        },
      },
      // Python file loader (for Pyodide kernel)
      {
        test: /pyodide_kernel\.py$/,
        type: "asset/source",
      },
      // Worker JavaScript loader (for Pyodide worker)
      {
        test: /pyodideWorker\.worker\.js$/,
        type: "asset/source",
      },
      // Rule for pyodide kernel wheel files
      {
        test: /\.whl$/,
        type: "asset/resource",
        generator: {
          filename: "pypi/[name][ext]",
        },
      },
      // Rule for other pyodide kernel resources
      {
        test: /pypi\/.*/,
        type: "asset/resource",
        generator: {
          filename: "pypi/[name][ext][query]",
        },
      },
      {
        test: /pyodide-kernel-extension\/schema\/.*/,
        type: "asset/resource",
        generator: {
          filename: "schema/[name][ext][query]",
        },
      },
    ],
  },
  plugins: [
    new webpack.optimize.LimitChunkCountPlugin({
      maxChunks: 1,
    }),
    new webpack.ProvidePlugin({
      process: "process/browser",
    }),
    new CopyPlugin({
      patterns: [
        {
          from: path.join(
            resolvePackage("@vscode/codicons"),
            "dist/codicon.css",
          ),
          to: "codicon.css",
        },
        {
          from: path.join(
            resolvePackage("@vscode/codicons"),
            "dist/codicon.ttf",
          ),
          to: "codicon.ttf",
        },
        {
          from: "webview/styles/vscode-completion-theme.css",
          to: "vscode-completion-theme.css",
        },
      ],
    }),
  ],
};

// Config for Lexical editor webview
const lexicalWebviewConfig = {
  ...webviewConfig,
  name: "lexical",
  entry: {
    main: "./webview/lexical/main.ts",
  },
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: (pathData) => {
      return pathData.chunk.name === "main"
        ? "lexicalWebview.js"
        : "[name].lexical.js";
    },
    chunkFilename: "[name].lexical.chunk.js",
    // This will be overridden at runtime by __webpack_public_path__
    publicPath: "auto",
    webassemblyModuleFilename: "[hash].module.wasm",
  },
  experiments: {
    asyncWebAssembly: true,
  },
  optimization: {
    // WASM async loading (loro-crdt) requires runtime chunk
    // Creates lexical-runtime.js that must load BEFORE main bundle
    runtimeChunk: {
      name: "lexical-runtime",
    },
    splitChunks: false,
  },
  // Suppress warnings from external dependencies (inherited from webviewConfig)
  ignoreWarnings: [
    {
      module: /node_modules\/@jupyterlite\/pyodide-kernel/,
      message:
        /Critical dependency: the request of a dependency is an expression/,
    },
  ],
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: "ts-loader",
          options: {
            configFile: path.join(__dirname, "tsconfig.webview.json"),
            experimentalWatchApi: true,
            transpileOnly: true,
          },
        },
      },
      { test: /\.raw\.css$/, type: "asset/source" },
      {
        test: /(?<!\.raw)\.css$/,
        use: [require.resolve("style-loader"), require.resolve("css-loader")],
      },
      {
        // Keep font files as emitted assets (no inlining), matching
        // the working UI/jupyter-react behavior for MathJax CHTML fonts.
        test: /\.(eot|ttf|woff2?)(\?v=\d+\.\d+\.\d+)?$/i,
        type: "asset/resource",
      },
      {
        test: /\.(jpe?g|png|gif|ico|map)(\?v=\d+\.\d+\.\d+)?$/i,
        type: "asset/resource",
      },
      {
        test: /\.svg(\?v=\d+\.\d+\.\d+)?$/,
        issuer: /\.css$/,
        type: "asset",
        generator: {
          dataUrl: (content) => miniSVGDataURI(content.toString()),
        },
      },
      {
        test: /\.svg(\?v=\d+\.\d+\.\d+)?$/,
        issuer: /\.js$/,
        type: "asset/source",
      },
      {
        test: /\.(c|m)?js/,
        resolve: {
          fullySpecified: false,
        },
      },
      // onnxruntime-web's WASM is an Emscripten build loaded at runtime, not
      // an ES WebAssembly module (it imports from Emscripten's own "a"); the
      // voice code points onnxruntime-web at the speech models' CDN, so only
      // its URL is kept and the file is not emitted.
      {
        test: /\.wasm$/,
        include: /[\\/]onnxruntime-web[\\/]/,
        type: "asset/resource",
        generator: { emit: false },
      },
      {
        test: /\.wasm$/,
        exclude: /[\\/]onnxruntime-web[\\/]/,
        type: "webassembly/async",
      },
      // Python file loader (for Pyodide kernel)
      {
        test: /pyodide_kernel\.py$/,
        type: "asset/source",
      },
      // Worker JavaScript loader (for Pyodide worker)
      {
        test: /pyodideWorker\.worker\.js$/,
        type: "asset/source",
      },
      // Rule for pyodide kernel wheel files
      {
        test: /\.whl$/,
        type: "asset/resource",
        generator: {
          filename: "pypi/[name][ext]",
        },
      },
      // Rule for other pyodide kernel resources
      {
        test: /pypi\/.*/,
        type: "asset/resource",
        generator: {
          filename: "pypi/[name][ext][query]",
        },
      },
      {
        test: /pyodide-kernel-extension\/schema\/.*/,
        type: "asset/resource",
        generator: {
          filename: "schema/[name][ext][query]",
        },
      },
    ],
  },
  resolve: {
    extensions: [".ts", ".tsx", ".js", ".jsx", ".json", ".svg", ".wasm"],
    symlinks: true,
    fallback: {
      process: require.resolve("process/browser"),
      stream: false,
      buffer: require.resolve("buffer/"),
      assert: false,
    },
    // Deduplicate CodeMirror modules to prevent multiple instances
    alias: {
      // Force all imports to use the same instance
      // Use resolvePackage helper to find packages in hoisted node_modules (monorepo)
      react: resolvePackage("react"),
      "react-dom": resolvePackage("react-dom"),
      // Use bundler build for stable WASM loading in VS Code webviews.
      "loro-crdt": require.resolve("loro-crdt/bundler"),
      "@codemirror/state": resolvePackage("@codemirror/state"),
      "@codemirror/view": resolvePackage("@codemirror/view"),
      "@codemirror/language": resolvePackage("@codemirror/language"),
      "@codemirror/commands": resolvePackage("@codemirror/commands"),
      "@codemirror/search": resolvePackage("@codemirror/search"),
      "@codemirror/autocomplete": resolvePackage("@codemirror/autocomplete"),
      "@codemirror/lint": resolvePackage("@codemirror/lint"),
      // Also deduplicate yjs to prevent synchronization issues
      yjs: resolvePackage("yjs"),
      "y-protocols": resolvePackage("y-protocols"),
      "y-websocket": resolvePackage("y-websocket"),
    },
  },
  plugins: [...webviewConfig.plugins],
};

// Config for Primer Showcase webview
const showcaseWebviewConfig = {
  name: "showcase",
  target: "web",
  mode: "none",
  devtool: "inline-source-map",
  entry: "./webview/showcase/index.tsx",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "showcase.js",
  },
  resolve: {
    extensions: [".ts", ".tsx", ".js", ".jsx", ".json"],
    symlinks: true,
    fallback: {
      process: require.resolve("process/browser"),
      buffer: require.resolve("buffer/"),
    },
    alias: {
      // Use resolvePackage helper to find packages in hoisted node_modules (monorepo)
      react: resolvePackage("react"),
      "react-dom": resolvePackage("react-dom"),
    },
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: "ts-loader",
          options: {
            configFile: path.join(__dirname, "tsconfig.webview.json"),
            experimentalWatchApi: true,
            transpileOnly: true,
          },
        },
      },
      {
        test: /\.css$/,
        use: [require.resolve("style-loader"), require.resolve("css-loader")],
      },
      {
        test: /\.(c|m)?js/,
        resolve: {
          fullySpecified: false,
        },
      },
    ],
  },
  plugins: [
    new webpack.ProvidePlugin({
      process: "process/browser",
    }),
  ],
};

// Config for Datalayer Agent Chat sidebar webview.
// Inherits from webviewConfig for full CSS/asset/polyfill support.
// Code splitting is ENABLED (no LimitChunkCountPlugin) so React.lazy()
// can async-load the heavy Chat component into a separate chunk, keeping
// the entry bundle lightweight enough for the webview to evaluate.
const agentChatWebviewConfig = {
  ...webviewConfig,
  name: "agentChat",
  entry: "./webview/agentChat/index.tsx",
  output: {
    ...webviewConfig.output,
    path: path.resolve(__dirname, "dist"),
    filename: "agentChat.js",
    chunkFilename: "agentChat.[name].chunk.js",
    // "auto" derives the public path from the <script src="..."> URI,
    // which in a VS Code webview is a vscode-webview-resource: URI.
    // Async chunks loaded by webpack will resolve relative to that.
    publicPath: "auto",
    // Needed for loro-crdt WASM when bundled through @datalayer/lexical-loro.
    webassemblyModuleFilename: "[hash].module.wasm",
  },
  experiments: {
    asyncWebAssembly: true,
  },
  module: {
    ...webviewConfig.module,
    rules: [
      ...webviewConfig.module.rules,
      // onnxruntime-web's WASM is an Emscripten build loaded at runtime, not
      // an ES WebAssembly module (it imports from Emscripten's own "a"); the
      // voice code points onnxruntime-web at the speech models' CDN, so only
      // its URL is kept and the file is not emitted.
      {
        test: /\.wasm$/,
        include: /[\\/]onnxruntime-web[\\/]/,
        type: "asset/resource",
        generator: { emit: false },
      },
      {
        test: /\.wasm$/,
        exclude: /[\\/]onnxruntime-web[\\/]/,
        type: "webassembly/async",
      },
    ],
  },
  resolve: {
    ...webviewConfig.resolve,
    extensions: [...(webviewConfig.resolve?.extensions || []), ".wasm"],
  },
  optimization: {
    // Allow code splitting — the Chat component is loaded via React.lazy.
    // Do NOT set `splitChunks: false` here: it causes webpack to stop
    // emitting the main `agentChat.js` entry bundle while still producing
    // all the async chunks, leaving the webview to 404 on load.
    splitChunks: {
      chunks: "async",
    },
    runtimeChunk: false,
  },
  plugins: webviewConfig.plugins.filter((plugin) => {
    // Inherit every webviewConfig plugin so future additions (e.g. extra
    // ProvidePlugin entries) propagate automatically and don't drift, but
    // drop the two that don't belong here:
    //
    // - `LimitChunkCountPlugin` is what disables code splitting; we MUST
    //   keep splitting on so `React.lazy(() => import('Chat'))` works.
    // - `CopyPlugin` emits codicon assets to `dist/`. The main webview
    //   build already does this (same `dist/` target), so re-running it
    //   here would just rewrite the same files twice per build.
    const ctorName = plugin?.constructor?.name;
    return ctorName !== "LimitChunkCountPlugin" && ctorName !== "CopyPlugin";
  }),
  // `performance` is inherited from `webviewConfig` (hints disabled —
  // see comment on `WEBVIEW_PERFORMANCE_HINTS`).
};

// Config for Datasource Dialog webview
const datasourceDialogConfig = {
  name: "datasource",
  target: "web",
  mode: "production", // Enable webpack production optimizations
  devtool: process.env.WEBVIEW_DEBUG
    ? "inline-source-map"
    : "hidden-source-map",
  entry: "./webview/datasource/main.tsx",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "datasourceDialog.js",
  },
  performance: WEBVIEW_PERFORMANCE_HINTS,
  resolve: {
    extensions: [".ts", ".tsx", ".js", ".jsx", ".json", ".svg"],
    symlinks: true,
    fallback: {
      process: require.resolve("process/browser"),
      buffer: require.resolve("buffer/"),
      stream: require.resolve("stream-browserify"),
      // Disable node modules not needed in browser
      fs: false,
      path: false,
      crypto: false,
    },
    alias: {
      // Use resolvePackage helper to find packages in hoisted node_modules (monorepo)
      react: resolvePackage("react"),
      "react-dom": resolvePackage("react-dom"),
      // Stub out react-router-dom since we don't use navigation in webview
      "react-router-dom": false,
    },
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: "ts-loader",
          options: {
            configFile: path.join(__dirname, "tsconfig.webview.json"),
            experimentalWatchApi: true,
            transpileOnly: true,
          },
        },
      },
      {
        test: /\.css$/,
        use: [require.resolve("style-loader"), require.resolve("css-loader")],
      },
      {
        test: /\.svg$/,
        type: "asset/inline",
      },
      {
        test: /\.(c|m)?js/,
        resolve: {
          fullySpecified: false,
        },
      },
    ],
  },
  plugins: [
    new webpack.ProvidePlugin({
      process: "process/browser",
    }),
  ],
};

// Config for the Datalayer home page webview (`datalayer.home`): Primer,
// a few core components, no Chat, no jupyter-react — as small as `datasource`.
const homeWebviewConfig = {
  name: "home",
  target: "web",
  mode: "production", // Enable webpack production optimizations
  devtool: process.env.WEBVIEW_DEBUG
    ? "inline-source-map"
    : "hidden-source-map",
  entry: "./webview/home/main.tsx",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "home.js",
  },
  performance: WEBVIEW_PERFORMANCE_HINTS,
  resolve: {
    extensions: [".ts", ".tsx", ".js", ".jsx", ".json", ".svg"],
    symlinks: true,
    fallback: {
      process: require.resolve("process/browser"),
      buffer: require.resolve("buffer/"),
      stream: require.resolve("stream-browserify"),
      // Disable node modules not needed in browser
      fs: false,
      path: false,
      crypto: false,
    },
    alias: {
      // Use resolvePackage helper to find packages in hoisted node_modules (monorepo)
      react: resolvePackage("react"),
      "react-dom": resolvePackage("react-dom"),
      // Stub out react-router-dom since we don't use navigation in webview
      "react-router-dom": false,
    },
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: "ts-loader",
          options: {
            configFile: path.join(__dirname, "tsconfig.webview.json"),
            experimentalWatchApi: true,
            transpileOnly: true,
          },
        },
      },
      {
        test: /\.css$/,
        use: [require.resolve("style-loader"), require.resolve("css-loader")],
      },
      {
        test: /\.svg$/,
        type: "asset/inline",
      },
      {
        test: /\.(c|m)?js/,
        resolve: {
          fullySpecified: false,
        },
      },
    ],
  },
  plugins: [
    new webpack.ProvidePlugin({
      process: "process/browser",
    }),
  ],
};

// Config for a snapshot's details page (`datalayer.snapshots.viewDetails`):
// the home page's build (Primer, a few core components), its own entry.
const snapshotWebviewConfig = {
  ...homeWebviewConfig,
  name: "snapshot",
  entry: "./webview/snapshot/main.tsx",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "snapshot.js",
  },
  // Its own list: ANALYZE adds a plugin to each config's.
  plugins: [
    new webpack.ProvidePlugin({
      process: "process/browser",
    }),
  ],
};

// Config for the Profile page (`datalayer.profile.open`): the home page's
// build (Primer, core's UserIdentity), its own entry.
const profileWebviewConfig = {
  ...homeWebviewConfig,
  name: "profile",
  entry: "./webview/profile/main.tsx",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "profile.js",
  },
  // Its own list: ANALYZE adds a plugin to each config's.
  plugins: [
    new webpack.ProvidePlugin({
      process: "process/browser",
    }),
  ],
};

// Config shared by the editors of a `.deck` and of a `.cells` file
// (`datalayer.deck-editor`, `datalayer.cells-editor`): the home page's build,
// with the parts the engines load on demand (a deck's Mermaid, its component
// compiler, its video encoder) left as chunks beside the entry, loaded from
// where the entry's own script was (`publicPath: "auto"`).
const fileEditorWebviewConfig = (name) => ({
  ...homeWebviewConfig,
  name: `${name}Editor`,
  entry: `./webview/${name}/main.tsx`,
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: `${name}Editor.js`,
    chunkFilename: `${name}Editor.[name].chunk.js`,
    publicPath: "auto",
  },
  // Its own list: ANALYZE adds a plugin to each config's.
  plugins: [
    new webpack.ProvidePlugin({
      process: "process/browser",
    }),
  ],
});

// Config for the deck editor's page (`webview/deck`).
const deckEditorWebviewConfig = fileEditorWebviewConfig("deck");

// Config for the spreadsheet editor's page (`webview/cells`).
const cellsEditorWebviewConfig = fileEditorWebviewConfig("cells");

// Config for Datasource Edit Dialog webview
const datasourceEditDialogConfig = {
  name: "datasource-edit",
  target: "web",
  mode: "production", // Enable webpack production optimizations
  devtool: process.env.WEBVIEW_DEBUG
    ? "inline-source-map"
    : "hidden-source-map",
  entry: "./webview/datasource/editMain.tsx",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "datasourceEditDialog.js",
  },
  performance: WEBVIEW_PERFORMANCE_HINTS,
  resolve: {
    extensions: [".ts", ".tsx", ".js", ".jsx", ".json", ".svg"],
    symlinks: true,
    fallback: {
      process: require.resolve("process/browser"),
      buffer: require.resolve("buffer/"),
      stream: require.resolve("stream-browserify"),
      // Disable node modules not needed in browser
      fs: false,
      path: false,
      crypto: false,
    },
    alias: {
      // Use resolvePackage helper to find packages in hoisted node_modules (monorepo)
      react: resolvePackage("react"),
      "react-dom": resolvePackage("react-dom"),
      // Stub out react-router-dom since we don't use navigation in webview
      "react-router-dom": false,
    },
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: "ts-loader",
          options: {
            configFile: path.join(__dirname, "tsconfig.webview.json"),
            experimentalWatchApi: true,
            transpileOnly: true,
          },
        },
      },
      {
        test: /\.css$/,
        use: [require.resolve("style-loader"), require.resolve("css-loader")],
      },
      {
        test: /\.svg$/,
        type: "asset/inline",
      },
      {
        test: /\.(c|m)?js/,
        resolve: {
          fullySpecified: false,
        },
      },
    ],
  },
  plugins: [
    new webpack.ProvidePlugin({
      process: "process/browser",
    }),
  ],
};

// When ANALYZE=true, add BundleAnalyzerPlugin to each config.
// Each config gets its own report file to avoid overwriting.
const configs = [
  extensionConfig,
  webviewConfig,
  lexicalWebviewConfig,
  showcaseWebviewConfig,
  homeWebviewConfig,
  snapshotWebviewConfig,
  profileWebviewConfig,
  deckEditorWebviewConfig,
  cellsEditorWebviewConfig,
  datasourceDialogConfig,
  datasourceEditDialogConfig,
  agentChatWebviewConfig,
];

if (process.env.ANALYZE === "true") {
  const configNames = [
    "extension",
    "webview",
    "lexical",
    "showcase",
    "home",
    "snapshot",
    "profile",
    "deckEditor",
    "cellsEditor",
    "datasource",
    "datasource-edit",
    "agentChat",
  ];
  configs.forEach((config, index) => {
    const name = configNames[index] || `config-${index}`;
    config.plugins = config.plugins || [];
    config.plugins.push(
      new BundleAnalyzerPlugin({
        analyzerMode: "static",
        reportFilename: path.resolve(
          __dirname,
          `dist/bundle-report-${name}.html`,
        ),
        openAnalyzer: false,
        generateStatsFile: true,
        statsFilename: path.resolve(
          __dirname,
          `dist/bundle-stats-${name}.json`,
        ),
      }),
    );
  });
}

// Build the configs sequentially instead of all at once. Webpack's
// MultiCompiler otherwise compiles every config in parallel, so all seven
// bundles (extension + six webviews) run their production minification at
// the same time and their combined module graphs blow past the Node heap
// limit (OOM even at --max-old-space-size=8192). Limiting parallelism to 1
// keeps peak memory to a single config at a time. See: https://webpack.js.org/api/node/#multicompiler
configs.parallelism = 1;

// Every bundle is minified by terser, named here: webpack 5.114 replaced its
// default minimizer, whose output did not parse in the notebook webview
// ("Unexpected token '??'") and failed at load in the document webview
// ("v is not defined"). The minimizer is a choice of this build, never the
// default of whichever webpack is installed.
for (const config of configs) {
  config.optimization = {
    ...config.optimization,
    minimizer: [new TerserPlugin({ extractComments: true })],
  };
}

module.exports = configs;

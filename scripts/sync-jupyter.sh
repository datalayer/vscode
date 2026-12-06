#!/bin/bash
# Sync local Datalayer packages (@datalayer/core, @datalayer/docs, jupyter-react,
# agent-runtimes) to vscode node_modules.
#
# This script builds all local packages and copies their lib/ outputs
# into the extension's node_modules for quick testing during development.
#
# Usage:
#   ./sync-jupyter.sh          # Run once and exit
#   ./sync-jupyter.sh --watch  # Watch for changes and auto-sync

set -e

# Colors for output
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Get the script directory and project root
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
VSCODE_ROOT="$( cd "$SCRIPT_DIR/.." && pwd )"
CORE_ROOT="$( cd "$VSCODE_ROOT/../core" && pwd )"
JUPYTER_UI_ROOT="$( cd "$VSCODE_ROOT/../jupyter-ui" && pwd )"
DOCS_ROOT="$( cd "$VSCODE_ROOT/../docs" && pwd )"

# Check if lexical-loro exists (optional)
LEXICAL_LORO_ROOT=""
if [ -d "$VSCODE_ROOT/../lexical-loro" ]; then
  LEXICAL_LORO_ROOT="$( cd "$VSCODE_ROOT/../lexical-loro" && pwd )"
fi

# Check if agent-runtimes exists (optional)
AGENT_RUNTIMES_ROOT=""
if [ -d "$VSCODE_ROOT/../agent-runtimes" ]; then
  AGENT_RUNTIMES_ROOT="$( cd "$VSCODE_ROOT/../agent-runtimes" && pwd )"
fi

# Function to perform the sync
sync_packages() {
  echo -e "${BLUE}🔄 Syncing Datalayer packages to vscode...${NC}"

  # Build @datalayer/core
  echo -e "${BLUE}📦 Building @datalayer/core...${NC}"
  cd "$CORE_ROOT"
  npx gulp resources-to-lib
  npm run build:lib

  # Build @datalayer/docs (with resources)
  echo -e "${BLUE}📦 Building @datalayer/docs...${NC}"
  cd "$DOCS_ROOT"
  npx gulp resources-to-lib
  npm run build:lib

  # Build jupyter-react
  echo -e "${BLUE}📦 Building @datalayer/jupyter-react...${NC}"
  cd "$JUPYTER_UI_ROOT/packages/react"
  npm run build:lib

  # Skip building lexical-loro (has TypeScript compilation issues with Yjs server files)
  # The lib directory already exists with the Loro collaboration files we need
  if [ -n "$LEXICAL_LORO_ROOT" ]; then
    echo -e "${BLUE}📦 Skipping @datalayer/lexical-loro build (using existing lib/)...${NC}"
  else
    echo -e "${YELLOW}⏭️  Skipping @datalayer/lexical-loro (directory not found, using npm version)${NC}"
  fi

  # Build agent-runtimes (if directory exists)
  if [ -n "$AGENT_RUNTIMES_ROOT" ]; then
    echo -e "${BLUE}📦 Building @datalayer/agent-runtimes...${NC}"
    cd "$AGENT_RUNTIMES_ROOT"
    npm run build:lib
  else
    echo -e "${YELLOW}⏭️  Skipping @datalayer/agent-runtimes (directory not found, using npm version)${NC}"
  fi

  # Copy all necessary files to vscode node_modules
  echo -e "${BLUE}📋 Copying files to node_modules...${NC}"
  cd "$VSCODE_ROOT"

  # Create directories
  mkdir -p node_modules/@datalayer/core
  mkdir -p node_modules/@datalayer/docs
  mkdir -p node_modules/@datalayer/jupyter-react

  # Copy core: lib/, style/, package.json (and schema/ if it exists)
  cp -r "$CORE_ROOT/lib" node_modules/@datalayer/core/
  cp -r "$CORE_ROOT/style" node_modules/@datalayer/core/
  if [ -d "$CORE_ROOT/schema" ]; then
    cp -r "$CORE_ROOT/schema" node_modules/@datalayer/core/
  fi
  cp "$CORE_ROOT/package.json" node_modules/@datalayer/core/

  # Copy @datalayer/docs: lib/, style/, package.json
  cp -r "$DOCS_ROOT/lib" node_modules/@datalayer/docs/
  cp -r "$DOCS_ROOT/style" node_modules/@datalayer/docs/
  cp "$DOCS_ROOT/package.json" node_modules/@datalayer/docs/

  # Copy jupyter-react: lib/, style/, schema/, package.json
  cp -r "$JUPYTER_UI_ROOT/packages/react/lib" node_modules/@datalayer/jupyter-react/
  cp -r "$JUPYTER_UI_ROOT/packages/react/style" node_modules/@datalayer/jupyter-react/
  if [ -d "$JUPYTER_UI_ROOT/packages/react/schema" ]; then
    cp -r "$JUPYTER_UI_ROOT/packages/react/schema" node_modules/@datalayer/jupyter-react/
  fi
  cp "$JUPYTER_UI_ROOT/packages/react/package.json" node_modules/@datalayer/jupyter-react/

  # Copy lexical-loro: lib/, package.json (if directory exists)
  if [ -n "$LEXICAL_LORO_ROOT" ]; then
    mkdir -p node_modules/@datalayer/lexical-loro
    cp -r "$LEXICAL_LORO_ROOT/lib" node_modules/@datalayer/lexical-loro/
    cp "$LEXICAL_LORO_ROOT/package.json" node_modules/@datalayer/lexical-loro/
  fi

  # Copy agent-runtimes: lib/, style/, package.json (if directory exists)
  if [ -n "$AGENT_RUNTIMES_ROOT" ]; then
    echo -e "${BLUE}📋 Copying agent-runtimes to node_modules...${NC}"
    mkdir -p node_modules/@datalayer/agent-runtimes
    cp -r "$AGENT_RUNTIMES_ROOT/lib" node_modules/@datalayer/agent-runtimes/
    cp -r "$AGENT_RUNTIMES_ROOT/style" node_modules/@datalayer/agent-runtimes/
    cp "$AGENT_RUNTIMES_ROOT/package.json" node_modules/@datalayer/agent-runtimes/
  fi

  echo -e "${GREEN}✅ Successfully synced at $(date +"%H:%M:%S")${NC}"
}

# Check if watch mode is requested
if [[ "$1" == "--watch" ]]; then
  # Check if fswatch is installed
  if ! command -v fswatch &> /dev/null; then
    echo -e "${YELLOW}⚠️  fswatch not found. Installing via Homebrew...${NC}"
    if command -v brew &> /dev/null; then
      brew install fswatch
    else
      echo -e "${YELLOW}⚠️  Homebrew not found. Please install fswatch manually:${NC}"
      echo -e "${YELLOW}    brew install fswatch${NC}"
      echo -e "${YELLOW}    or visit: https://github.com/emcrisostomo/fswatch${NC}"
      exit 1
    fi
  fi

  echo -e "${BLUE}👁️  Watch mode enabled. Monitoring Datalayer packages for changes...${NC}"
  echo -e "${YELLOW}📁 Watching:${NC}"
  echo -e "${YELLOW}   - $CORE_ROOT/src${NC}"
  echo -e "${YELLOW}   - $DOCS_ROOT/src${NC}"
  echo -e "${YELLOW}   - $JUPYTER_UI_ROOT/packages/react/src${NC}"
  if [ -n "$LEXICAL_LORO_ROOT" ]; then
    echo -e "${YELLOW}   - $LEXICAL_LORO_ROOT/src${NC}"
  fi
  if [ -n "$AGENT_RUNTIMES_ROOT" ]; then
    echo -e "${YELLOW}   - $AGENT_RUNTIMES_ROOT/src${NC}"
  fi
  echo -e "${YELLOW}Press Ctrl+C to stop${NC}"
  echo ""

  # Initial sync
  sync_packages

  # Build watch paths array
  WATCH_PATHS=(
    "$CORE_ROOT/src"
    "$DOCS_ROOT/src"
    "$JUPYTER_UI_ROOT/packages/react/src"
  )
  if [ -n "$LEXICAL_LORO_ROOT" ]; then
    WATCH_PATHS+=("$LEXICAL_LORO_ROOT/src")
  fi
  if [ -n "$AGENT_RUNTIMES_ROOT" ]; then
    WATCH_PATHS+=("$AGENT_RUNTIMES_ROOT/src")
  fi

  # Watch for changes in src directories and trigger sync
  # Using fswatch with:
  # -r: recursive
  # -e: exclude patterns (node_modules, lib, etc.)
  # -l 1: latency 1 second (debounce rapid changes)
  fswatch -r -l 1 \
    -e ".*" -i "\\.tsx?$" -i "\\.jsx?$" -i "\\.css$" \
    "${WATCH_PATHS[@]}" | while read -r file; do
    echo -e "\n${YELLOW}📝 Change detected in: $(basename "$file")${NC}"
    sync_packages
  done
else
  # Single run mode
  sync_packages
fi

#!/usr/bin/env bash
set -euo pipefail

echo "===== ztrading-hub setup ====="

# Resolve repo root
REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null || true)
if [ -z "${REPO_ROOT}" ]; then
  echo "Error: this script must be run inside a Git repository."
  exit 1
fi
echo "Repository root: $REPO_ROOT"

#############################
# Helper: choose Python bin #
#############################
choose_python() {
  if command -v python3 >/dev/null 2>&1; then
    echo "python3"
  elif command -v python >/dev/null 2>&1; then
    echo "python"
  else
    echo "Error: python3 or python not found in PATH." >&2
    exit 1
  fi
}

PYTHON_BIN=$(choose_python)
echo "Using Python interpreter: $PYTHON_BIN"

################################
# Backend (apps/api) setup     #
################################
BACKEND_DIR="$REPO_ROOT/apps/api"

echo "######### Backend Initialization #########"
if [ -d "$BACKEND_DIR" ]; then
  cd "$BACKEND_DIR"
  echo "Backend directory: $BACKEND_DIR"

  if [ ! -d ".venv" ]; then
    echo "Creating virtual environment..."
    "$PYTHON_BIN" -m venv .venv
    echo "Virtual environment created at $BACKEND_DIR/.venv"
  else
    echo "Virtual environment already exists at $BACKEND_DIR/.venv"
  fi

  # Activate venv (handle Windows Git Bash vs Unix)
  if [[ "${OSTYPE:-}" == "msys" || "${OSTYPE:-}" == "cygwin" || "${OSTYPE:-}" == "win32" ]]; then
    # Windows-style path
    # shellcheck disable=SC1091
    source .venv/Scripts/activate
  else
    # shellcheck disable=SC1091
    source .venv/bin/activate
  fi

  echo "Upgrading pip..."
  python -m pip install --upgrade pip

  if [ -f "requirements.txt" ]; then
    echo "Installing backend dependencies from requirements.txt..."
    pip install -r requirements.txt
  else
    echo "No requirements.txt found in $BACKEND_DIR. Skipping backend dependency installation."
  fi

  deactivate
  echo "Backend setup done."
else
  echo "Backend directory $BACKEND_DIR not found. Skipping backend setup."
fi

################################
# Frontend (apps/web) setup    #
################################
FRONTEND_DIR="$REPO_ROOT/apps/web"

echo "######### Frontend Initialization #########"
if [ -d "$FRONTEND_DIR" ]; then
  cd "$FRONTEND_DIR"
  echo "Frontend directory: $FRONTEND_DIR"

  if [ -f "package.json" ]; then
    if command -v pnpm >/dev/null 2>&1; then
      echo "Installing frontend dependencies with pnpm..."
      pnpm install
    elif command -v yarn >/dev/null 2>&1; then
      echo "Installing frontend dependencies with yarn..."
      yarn install
    else
      echo "Installing frontend dependencies with npm..."
      npm install
    fi
  else
    echo "No package.json found in $FRONTEND_DIR. Skipping frontend dependency installation."
  fi
else
  echo "Frontend directory $FRONTEND_DIR not found. Skipping frontend setup."
fi

############################
# Git pre-push hook       #
############################
echo "######### Git Initialization #########"

GIT_DIR="$REPO_ROOT/.git"
if [ ! -d "$GIT_DIR" ]; then
  echo "Warning: .git directory not found in $REPO_ROOT. Skipping git hook installation."
else
  HOOK_DEST="$GIT_DIR/hooks/pre-push"
  echo "Installing pre-push hook at $HOOK_DEST"

  cat > "$HOOK_DEST" << 'EOF'
#!/bin/sh

# Only the owner can push directly to main
owner_email="edo.spinach@ymail.com"
protected_branch="main"

branch_name=$(git rev-parse --abbrev-ref HEAD)
user_email=$(git config --get user.email)

if [ "$branch_name" = "$protected_branch" ]; then
  if [ "$user_email" != "$owner_email" ]; then
    echo "Direct pushes to the '$protected_branch' branch are not allowed for you."
    echo "Please open a pull request or push to a feature branch instead."
    exit 1
  fi
fi

exit 0
EOF

  chmod +x "$HOOK_DEST"
  echo "Pre-push hook installed."
fi

echo "===== Setup completed successfully! ====="

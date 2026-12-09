#!/bin/bash
# Runs Bodylight's compile_docker.sh without Docker: a shim turns
# "docker run ... -w DIR emscripten/emsdk CMD" into "cd DIR && CMD" using the local emsdk.
# /src must point at the compiler checkout (the script's working directory).
set -e
source /home/claude/emsdk/emsdk_env.sh >/dev/null 2>&1
docker() {
  local wd=/src
  shift # "run"
  while [ $# -gt 0 ]; do
    case "$1" in
      -w) wd="$2"; shift 2;;
      emscripten/emsdk) shift; break;;
      *) shift;;
    esac
  done
  (cd "$wd" && "$@")
}
export -f docker
COMPILER=${COMPILER:-/home/claude/src/Bodylight.js-FMU-Compiler}
ln -sfn "$COMPILER" /src
cd /src
bash -c "source /home/claude/emsdk/emsdk_env.sh >/dev/null 2>&1; $(declare -f docker); export -f docker; source /home/claude/tools/compile_patched.sh $*"

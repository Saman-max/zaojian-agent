#!/bin/zsh
cd "$(dirname "$0")" || exit 1
exec ./启动助手.command --stop

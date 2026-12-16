#!/bin/zsh
cd "$(dirname "$0")" || exit 1
py=.local-env/bin/python
[[ -x "$py" ]] || py=/usr/bin/python3
exec "$py" local_service.py "$@"

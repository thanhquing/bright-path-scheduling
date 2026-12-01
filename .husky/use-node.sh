# Sourced by the git hooks: put the Node version pinned in .nvmrc first on PATH when nvm
# has it installed, so hooks work even if the shell's default Node is older.
want=$(tr -d 'v \n' < .nvmrc 2>/dev/null)
for base in "${NVM_DIR:-$HOME/.nvm}" "$HOME/.nvm" /usr/local/opt/nvm /opt/homebrew/opt/nvm; do
  bin=$(ls -d "$base"/versions/node/v"${want:-24}".*/bin 2>/dev/null | sort -V | tail -1)
  if [ -n "$bin" ]; then
    PATH="$bin:$PATH"
    export PATH
    break
  fi
done

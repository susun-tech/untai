#!/bin/bash
# Makes a Linux in WSL like the one of somebody who works in it, for e2e/wsl.spec.ts: run in there as
# root. bd is only on the PATH of a shell they type in, as with nvm, and Windows' npm has left a script
# by the same name further up that mustn't be run.
set -euo pipefail

arch="$(uname -m | sed 's/x86_64/amd64/; s/aarch64/arm64/')"
name="beads_${BD_VERSION}_linux_$arch.tar.gz"
cd "$(mktemp -d)"
curl -fsSL --retry 3 -O "https://github.com/gastownhall/beads/releases/download/v$BD_VERSION/$name"
echo "$BD_LINUX_SHA256 $name" | sha256sum -c -
tar -xzf "$name"

useradd --create-home --shell /bin/bash aisyah
tools=/home/aisyah/.tools/bin
install -D -o aisyah -m 755 "$(find . -type f -name bd | head -1)" "$tools/bd"
npm=/mnt/c/Users/aisyah/AppData/Roaming/npm
mkdir -p "$npm"
printf '#!/bin/sh\necho The bd of Windows\n' > "$npm/bd"
chmod +x "$npm/bd"
cat >> /home/aisyah/.bashrc <<END
case \$- in *i*) ;; *) return ;; esac
echo 'Selamat datang'
export PATH="$npm:$tools:\$PATH"
export BEADS_ACTOR='Aisyah binti Omar'
END
[ -f /home/aisyah/.profile ] || echo '. ~/.bashrc' > /home/aisyah/.profile
chown -R aisyah: /home/aisyah
runuser -u aisyah -- git config --global user.name Aisyah
runuser -u aisyah -- git config --global user.email aisyah@untai.invalid
printf '[user]\ndefault=aisyah\n' > /etc/wsl.conf

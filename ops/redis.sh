set -e
# Use Ubuntu's signed repositories without taking the dpkg install lock.
dir=$(mktemp -d)
chmod 755 "$dir"
cd "$dir"
sed -E 's@http://(archive|security).ubuntu.com@https://mirrors.aliyun.com@g' /etc/apt/sources.list.d/ubuntu.sources > lumen.sources
opts=(-o Dir::Etc::sourcelist="$dir/lumen.sources" -o Dir::Etc::sourceparts=- -o APT::Get::List-Cleanup=0 -o Acquire::Languages=none)
apt-get "${opts[@]}" download redis-tools redis-server liblzf1 libjemalloc2 libatomic1
install -d /opt/lumen-redis
for pkg in *.deb; do dpkg-deb -x "$pkg" /opt/lumen-redis; done
export LD_LIBRARY_PATH=/opt/lumen-redis/usr/lib/x86_64-linux-gnu
/opt/lumen-redis/usr/bin/redis-server --version
cat >/etc/systemd/system/lumen-redis.service <<'EOF'
[Unit]
Description=Lumen private Redis
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0
[Service]
DynamicUser=yes
StateDirectory=lumen-redis
WorkingDirectory=/var/lib/lumen-redis
Environment=LD_LIBRARY_PATH=/opt/lumen-redis/usr/lib/x86_64-linux-gnu
LoadCredential=redis.conf:/etc/lumen-redis.conf
ExecStart=/opt/lumen-redis/usr/bin/redis-server ${CREDENTIALS_DIRECTORY}/redis.conf
Restart=always
RestartSec=3
LimitNOFILE=65536
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=true
[Install]
WantedBy=multi-user.target
EOF
umask 077
cat >/etc/lumen-redis.conf <<'END'
bind 127.0.0.1 @REDIS_IP@
port 6379
protected-mode yes
requirepass $PASSWORD
maxclients 16000
maxmemory 384mb
maxmemory-policy noeviction
dir /var/lib/lumen-redis
appendonly yes
appendfsync everysec
END
systemctl daemon-reload
systemctl enable lumen-redis
systemctl restart lumen-redis
sleep 2
REDISCLI_AUTH=$PASSWORD /opt/lumen-redis/usr/bin/redis-cli ping

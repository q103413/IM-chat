"""Install Lumen on the three existing lab nodes. Run from the project root."""
from lab import each,run,send,host
from pathlib import Path
import secrets,sys,ipaddress

nodes=[str(ipaddress.IPv4Address(host(i))) for i in (1,2,3)]
edge_ip,redis_ip,db_ip=nodes
subnet=ipaddress.IPv4Network(edge_ip+'/24',strict=False)

def keys():
    values=run(1,"""
umask 077
if ! test -f /etc/lumen.keys; then
    { openssl rand -hex 24; openssl rand -hex 24; } > /etc/lumen.keys
fi
cat /etc/lumen.keys
""",True,True).splitlines()
    assert len(values)==2 and all(len(v)==48 and v.isalnum() for v in values)
    return values

def storage(dbpw,rpw):
    run(3,f"""
cd /tmp
if ! runuser -u postgres -- psql -Atc "SELECT 1 FROM pg_roles WHERE rolname='lumen'" |grep -q 1; then
runuser -u postgres -- psql -v ON_ERROR_STOP=1 <<'SQL'
CREATE USER lumen PASSWORD '{dbpw}';
CREATE DATABASE lumen OWNER lumen;
SQL
fi
cd /etc/postgresql/16/main
echo "listen_addresses='localhost,{db_ip}'" > conf.d/lumen.conf
if ! grep -q 'hostssl lumen lumen' pg_hba.conf; then
cat >>pg_hba.conf <<'END'
hostssl lumen lumen {edge_ip}/32 scram-sha-256
hostssl lumen lumen {redis_ip}/32 scram-sha-256
END
fi
systemctl enable postgresql
systemctl restart postgresql@16-main
pg_isready
""",True)

def redis(dbpw,rpw):
    run(2,Path("ops/redis.sh").read_text().replace("$PASSWORD",rpw).replace("@REDIS_IP@",redis_ip),True)

def edge(dbpw,rpw):
    cfg=Path("ops/lumen.conf").read_text().replace("@EDGE@",edge_ip).replace("@SECOND@",redis_ip).replace("@SUBNET@",str(subnet))
    run(1,f"""
cd /etc/nginx
if [ "$(readlink -f sites-enabled/default)" = /etc/nginx/sites-available/default ]; then unlink sites-enabled/default; fi
cat >conf.d/lumen.conf <<'END'
{cfg}
END
sed -i -E 's/worker_connections [0-9]+;/worker_connections 16384;/' nginx.conf
grep -q '^worker_rlimit_nofile' nginx.conf || sed -i '1iworker_rlimit_nofile 65536;' nginx.conf
nginx -t
systemctl enable nginx
systemctl reload nginx
""",True)

def deploy(i):
    unit=Path("ops/lumen.service").read_text()
    tmp="/home/ops/lumen-"+secrets.token_hex(8)
    send(i,"build/lumen",tmp)
    run(i,f"""
install -d /opt/lumen
install -m 755 {tmp} /opt/lumen/new
mv /opt/lumen/new /opt/lumen/lumen
rm {tmp}
cat >/etc/systemd/system/lumen.service <<'END'
{unit}
END
umask 077
cat > /etc/lumen.env <<'END'
LISTEN={host(i)}:9081
NODE=lumen-0{i}
LUMEN_AI_URL={'http://127.0.0.1:18081/v1' if i==1 else ''}
DATABASE_URL=postgres://lumen:{dbpw}@{db_ip}:5432/lumen?sslmode=require
REDIS_ADDR={redis_ip}:6379
REDIS_PASSWORD={rpw}
DEMO=1
END
systemctl daemon-reload
systemctl enable lumen
systemctl restart lumen
sleep 1
curl -fsS --retry 4 --retry-connrefused --retry-delay 2 http://{host(i)}:9081/health || (journalctl -u lumen -n 15 --no-pager; exit 1)
""",True)

if __name__=="__main__":
    dbpw,rpw=keys()
    phases=sys.argv[1:] or ['app']
    for phase in phases:
        if phase=='app':each(deploy,[1,2])
        else: {'db':storage,'redis':redis,'edge':edge}[phase](dbpw,rpw)

"""Copy to ops/lab.py for a new, dedicated three-node lab.
Set LUMEN_HOSTS to three comma-separated IPv4 addresses.
Use preconfigured ops SSH access, verified host keys and passwordless sudo.
"""
import concurrent.futures
import ipaddress
import os
import subprocess

nodes = [str(ipaddress.IPv4Address(v.strip())) for v in os.environ['LUMEN_HOSTS'].split(',')]
assert len(nodes)==3 and len(set(nodes))==3
options=['-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=10']

def host(i):
    return nodes[i-1]

def send(i, src, dest):
    subprocess.run(['scp',*options,src,f'ops@{host(i)}:{dest}'],check=True)

def run(i,script,root=False,capture=False):
    cmd=('sudo -n ' if root else '')+'bash -se'
    result=subprocess.run(['ssh',*options,'ops@'+host(i),cmd],check=True,
                          input=script.replace('\r','').encode()+b'\n',
                          stdout=subprocess.PIPE if capture else None)
    if capture:
        return result.stdout.decode().strip()

def each(fn,nodes=(1,2,3)):
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        list(pool.map(fn,nodes))

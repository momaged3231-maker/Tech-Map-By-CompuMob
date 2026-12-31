# MeshCentral, hosted somewhere other than somebody's PC

This folder holds the server as a container: a Dockerfile, the settings, and the entrypoint that
takes the port the host assigns.

## What it needs from a host

1. **A persistent disk.** MeshCentral makes its own certificate on first start, and every enrolled
   agent trusts that exact certificate. A host with an ephemeral filesystem gives it a new
   certificate on every restart, and every agent silently stops connecting. This is the one
   requirement that rules out free tiers: Render's free web services, Koyeb's free credit and
   Railway's trial either lose the disk or cost money.
2. **A port.** Render and Railway both pass one in `PORT`; the entrypoint writes it into the
   config the first time and keeps the config afterwards.
3. **About 300 MB of RAM** and no database of its own (it uses a file-based store inside the data
   folder).

## Render

`render.yaml` in this folder is a blueprint: New → Blueprint → this repository → Blueprint Path
`infrastructure/meshcentral/render.yaml`. It creates a Starter instance with a 1 GB disk. Expect a
few dollars a month: the instance plus $0.25/GB for the disk.

## Railway

New service → Deploy from GitHub repo → root directory `infrastructure/meshcentral`, then add a
volume mounted at `/data` and generate a domain. Railway's trial credit is what pays for it, so
check the balance first.

## A PC, with the tunnel

`scripts/remote-desktop/install-meshcentral.ps1` is the same server on a Windows machine with a
Cloudflare tunnel. No monthly cost, and it stops working when the machine is off.

## What the settings are, and why

| setting | why |
| --- | --- |
| `allowFraming: true` | TechMap shows this screen inside its own page |
| `allowLoginToken: true` | lets TechMap sign a person in without a second login form |
| `sessionsamesite: "none"` | the session cookie is not sent from inside a cross-site iframe without it |
| `cert: "meshcentral.techmap.local"` | a name with a dot, or MeshCentral calls itself LAN mode and agents refuse to connect |
| no `certurl` | an empty one crashes a fresh server while it generates certificates |
| `selfUpdate: false` | the container is updated by pulling a new image, not from inside |

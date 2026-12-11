---
title: "Turning an Old Laptop into a Home Server"
description: "How I set up Linux, SSH and Docker on a retired laptop, and what I learned about networking along the way."
date: 2026-11-08
draft: false
---

# An old laptop, a new job

My old laptop had a cracked hinge and a battery that lasted twenty minutes. As a laptop, it was done. As a server that sits on a shelf plugged into the wall, it was perfect.

## The plan

1. Install a minimal Linux (no desktop)
2. Log in remotely with **SSH**
3. Run a few services in **Docker**
4. Reach one of them from outside my home network, safely

## Step 1: install and update

I used a server install of Ubuntu, so the machine boots straight to a login prompt. First things first:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y openssh-server ufw
```

## Step 2: SSH with keys, not passwords

Passwords can be guessed. Keys are much harder. On my main laptop:

```bash
ssh-keygen -t ed25519
ssh-copy-id anuj@192.168.1.50
```

Then, on the server, I turned off password logins in `/etc/ssh/sshd_config`:

```
PasswordAuthentication no
PermitRootLogin no
```

## Step 3: a firewall

`ufw` keeps it simple. Deny everything coming in, then open only what's needed:

```bash
sudo ufw default deny incoming
sudo ufw allow OpenSSH
sudo ufw enable
```

## Step 4: Docker

Each service lives in its own container, described in a small `docker-compose.yml`. Here's a tiny web server as an example:

```yaml
services:
  web:
    image: nginx:alpine
    ports:
      - "8080:80"
    restart: unless-stopped
```

`docker compose up -d`, and it's running.

## What actually taught me the most

Not the commands. The *networking*. I finally understood:

- **Private vs public IP addresses**, and why my server's `192.168.x.x` address means nothing outside my flat
- **Port forwarding**, and why it's risky to open ports on your router
- **Tunnels** as a safer alternative, where the server reaches *out* instead of letting the internet reach *in*

## Next steps

- Back-ups (one copy is no copies)
- Simple monitoring, so I know when something falls over
- Maybe hosting the build of this website on it, just to see if I can

# ntopng Network Monitor — Pterodactyl Egg

A custom [Pterodactyl Panel](https://pterodactyl.io/) Egg to run **[ntopng](https://www.ntop.org/products/traffic-analysis/ntop/)** as a manageable server inside Pterodactyl.

This setup lets you start and stop `ntopng` directly from your Pterodactyl Panel while monitoring live host network traffic and application recognition (DPI) across your primary network interface and the Pterodactyl Docker bridge (`pterodactyl0`).

---

## How It Works

Because `ntopng` needs access to the host's network interfaces (`--net=host`, `NET_ADMIN`, `NET_RAW`), the Egg's install script copies the static `docker` CLI binary from `docker:cli` and generates a `start.sh` wrapper inside `/home/container`. At runtime, the server uses Pterodactyl's official `ghcr.io/pterodactyl/yolks:debian` image to launch and manage the `ntopng-host` container via a mounted Docker socket (`/var/run/docker.sock`) using Pterodactyl's `allowed_mounts` feature.

> **Security Note:** Mounting `/var/run/docker.sock` gives the container root-equivalent control over the host's Docker daemon. Only assign this Egg and mount to **admin-owned, trusted servers**—never expose it to untrusted users.

---

## Prerequisites

- A Linux host running Docker and Pterodactyl Wings
- Admin access to your Pterodactyl Panel
- Root or `sudo` access on the Wings host machine

---

## Step 1: Prepare the Wings Host

Run the following commands on your Wings host machine. Running game servers do **not** need to be stopped.

### 1. Create the persistent data directory

```bash
sudo mkdir -p /opt/ntopng/data
```

### 2. Grant the `pterodactyl` user access to the Docker socket

Install `acl` if it is not already installed, and grant read/write permissions on `/var/run/docker.sock`:

```bash
sudo apt-get update && sudo apt-get install -y acl
sudo setfacl -m u:pterodactyl:rw /var/run/docker.sock
```

### 3. Persist the ACL permission across Docker restarts

Create a systemd drop-in override for Docker:

```bash
sudo mkdir -p /etc/systemd/system/docker.service.d
sudo tee /etc/systemd/system/docker.service.d/pterodactyl-acl.conf > /dev/null <<'EOF'
[Service]
ExecStartPost=/usr/bin/setfacl -m u:pterodactyl:rw /var/run/docker.sock
EOF
sudo systemctl daemon-reload
```

### 4. Allow the Docker socket mount in Wings

Back up your Wings configuration first:

```bash
sudo cp /etc/pterodactyl/config.yml /etc/pterodactyl/config.yml.bak
```

Edit `/etc/pterodactyl/config.yml` and add `/var/run/docker.sock` under `allowed_mounts:`:

```yaml
allowed_mounts:
  - /var/run/docker.sock
```

### 5. Restart Wings and verify

```bash
sudo systemctl restart wings
systemctl is-active wings
getfacl /var/run/docker.sock
```

Verify that:
- `systemctl is-active wings` outputs `active`
- `getfacl /var/run/docker.sock` includes `user:pterodactyl:rw-`

---

## Step 2: Configure Pterodactyl Panel

### 1. Import the Egg

1. Download [`egg-ntopng.json`](./egg-ntopng.json) from this repository.
2. In Pterodactyl Panel, go to **Admin** -> **Nests**.
3. Select an existing Nest (or create a new one, e.g., **Monitoring**).
4. Click **Import Egg**, upload `egg-ntopng.json`, choose the target Nest, and click **Import**.

### 2. Create and Attach the Docker Socket Mount

1. Go to **Admin** -> **Mounts** -> **Create New**.
2. Fill in the mount settings:
   - **Name:** `Docker Socket`
   - **Description:** `Allows admin containers to control Docker on the host`
   - **Source:** `/var/run/docker.sock`
   - **Target:** `/var/run/docker.sock`
   - **Read Only:** `False`
   - **User Mountable:** `False`
3. Save the mount, then open it to attach:
   - **Eggs:** Add `ntopng Network Monitor`
   - **Nodes:** Add your target Wings node

### 3. Allocate a Dummy Port in Pterodactyl

> **Important:** Because Wings binds a server's allocated port on the host to the Pterodactyl wrapper container, and `ntopng-host` runs with `--net=host`, the Pterodactyl allocation port **must be different** from `WEB_PORT` (default `3001`).

1. Go to **Admin** -> **Nodes** -> select your node -> **Allocation**.
2. Create an unused dummy allocation port for the wrapper server (for example, `3099`).

### 4. Create the Server & Assign the Mount

1. Go to **Admin** -> **Servers** -> **Create New**.
2. Configure the server:
   - **Owner:** Your admin account
   - **Default Allocation:** Select your dummy port (e.g., `3099`) — **not** `3001`
   - **Nest / Egg:** Select `ntopng Network Monitor`
   - **Docker Image:** `ghcr.io/pterodactyl/yolks:debian`
   - **Variables:**
     - `INTERFACE_1`: Your host's primary network interface (check with `ip -br link`, e.g., `enp2s0` or `eth0`)
     - `INTERFACE_2`: Optional second interface to monitor (default: `pterodactyl0`; leave blank to disable)
     - `WEB_PORT`: Port for the ntopng web UI (default: `3001`; must differ from the Pterodactyl allocation port)
     - `NTOPNG_IMAGE`: `ntop/ntopng:latest`
3. After creating the server, go to **Admin** -> **Servers** -> select your new server -> **Mounts**, and attach the **Docker Socket** mount.

### 5. Start the Server

1. Open the server in the Pterodactyl client view and click **Start**.
2. Wait for `Welcome to ntopng` to appear in the console.
3. Open the web UI in your browser:
   ```text
   http://<server-ip>:<WEB_PORT>
   ```
   *(Default ntopng login on first run is `admin` / `admin`; you will be prompted to set a new password.)*

---

## Step 3: Verify on the Host (Optional)

Once the server is started in Pterodactyl, you can verify it is running properly on your Wings host:

```bash
docker ps --filter name=ntopng-host
ss -tulpn | grep 3001
```

---

## Egg Variables

| Variable | Description | Default | Required |
| --- | --- | --- | --- |
| `INTERFACE_1` | Primary physical network interface on the host | `enp2s0` | Yes |
| `INTERFACE_2` | Optional secondary interface (e.g., `pterodactyl0`). Leave empty to disable. | `pterodactyl0` | No |
| `WEB_PORT` | HTTP port for the ntopng web UI (must differ from Pterodactyl's allocated port) | `3001` | Yes |
| `NTOPNG_IMAGE` | Docker image used to run ntopng | `ntop/ntopng:latest` | Yes |

---

## Troubleshooting

- **Permission denied on `/var/run/docker.sock`**: Re-run `sudo setfacl -m u:pterodactyl:rw /var/run/docker.sock` and confirm `/var/run/docker.sock` is listed under `allowed_mounts` in `/etc/pterodactyl/config.yml`.
- **Wrong network interface name**: Run `ip -br link` on the host to list available interfaces and update `INTERFACE_1` / `INTERFACE_2` in the server's **Startup** tab.
- **Port not reachable**: Check your host firewall (e.g., `ufw`) to make sure your allocated port (e.g., `3001/tcp`) is allowed on your local network or VPN.

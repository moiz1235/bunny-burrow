# Bunny Burrow

A three-level turn-based stealth game. Gather every carrot, then return to
the burrow. Finish each level to unlock the next one. Your best turn count
for each level is saved in your browser.

The real-time 3D board is enabled on devices with WebGL 2. Use the **3D**
button in the board header to switch to the pixel-art view during a run.
Both renderers use the same game rules and save data.

- **Bramble Garden** introduces tall-grass cover and fox patrols.
- **Moonwater Crossing** adds noisy gravel, paired tunnels, and thump refills.
- **Foxglove Orchard** puts two foxes between you and the harvest.

Use arrow keys, WASD, the on-screen arrows, or tap a tile next to the rabbit.
Press **Space** to throw a thump ahead or **Q** to let the patrol take a turn.
Open **Field guide** for the rules on sight, noise, and tunnels.

## Neon Harvest

![Full Neon Harvest playthrough showing both levels in 2D and 3D side by side](docs/media/neon-harvest-full-game.gif)

Neon Harvest starts in the Orbital Greenhouse with three carrots. Complete it
to unlock Hydroponics Lab, a larger board with five carrots. Stay off the fox
drones’ orange squares and return to blue with the harvest. Select **Hint** for
guidance. In solo mode, the hint marks your next safe step with a yellow ring.
The board header switches between 2D and 3D during a run.

Use **Music** to turn on the original soundtrack in either game. In Neon Harvest,
**Player name** sets an optional name for solo play and co-op rooms. Your browser
remembers the name, and a co-op partner can see it while you share a room.

- **Solo:** Control one rabbit. Each move advances the turn. Step on the purple
  switch, then cross before the gate closes.
- **Co-op:** Create a room and share the six-character code. Each player locks
  one move. The turn advances after every surviving rabbit locks in a move.
  One rabbit holds the pressure plate while the other crosses the shortcut.
  A caught rabbit drops its carrots and spectates. The survivor can pick them
  up and finish the level. Both rabbits return for the next level if both
  players are still connected.
- **Lost connection:** Reconnect from the same tab or select **Continue solo**
  to finish locally with your rabbit and harvest from the last confirmed turn.

## Direct two-phone co-op

Run `python3 scripts/phone.py Neon-Harvest-Duo.html` and open the same file on both phones in a JavaScript viewer with WebRTC data channels. On the same trusted Wi-Fi, tap **Co-op room**. Phone A creates an invite. Phone B pastes it, taps **Answer invite** and sends the reply back. Phone A pastes the reply and taps **Connect**. Keep both games open. Only share pairing messages privately with your partner. These include network connection details. No relay or signaling service is used.

Each player swipes or taps and locks one move per turn. If the connection closes, continue solo or pair again for a new game. If your network isolates devices or a viewer restricts WebRTC, use the server instructions below and expand **Use a server room code**.

## Play on iPhone or Android

Open the game server URL in Safari or Chrome. The root opens Bunny Burrow.
Select **Neon Harvest** for the second campaign. Tap a neighboring tile or
use the arrows. Rotate the phone at any time. Scroll to the board to keep
the controls alongside it in landscape.

For a private test, start the server below on a computer on the same trusted
Wi-Fi network. On your phone use the computer’s local address, for example
`http://192.168.1.25:8080/` (replace the example IP). Allow port 8080 on
the local network only. Both players can use that address for co-op.
For quick access, use **Add to Home Screen** in the browser menu or share sheet.
The server needs to stay online.

## Play locally

Open `public/neon.html` for offline solo or `public/index.html` for the
original campaign. Both pages include their 3D library locally, with a 2D
fallback when WebGL 2 is unavailable.

Start the game server for co-op. Run these commands from this directory:

```sh
npm ci
npm test
npm start
```

Open `http://localhost:8080/neon.html` in two separate tabs to try co-op.
On a shared deployment, both players open the same hosted game URL.

For a guided opening, add `?demo=2d` or `?demo=3d` to the Neon Harvest URL and
select **Watch demo**. Take over at any time or let the demo collect the first carrot.

To run the container locally:

```sh
docker build -t bunny-burrow:0.4.0 .
docker run --rm -p 127.0.0.1:8080:8080 bunny-burrow:0.4.0
```

## Publish the container image

The **Publish container image** workflow runs the tests and builds the Docker
image for Linux AMD64 and ARM64. It runs when a commit lands on `main` and can
also be started from the GitHub Actions tab. It publishes to
`ghcr.io/moiz1235/bunny-burrow` using the workflow's built-in `GITHUB_TOKEN`.
The run summary gives the moving `main` tag and a `sha-<commit>` tag for the
exact build.

## Deploy to EKS

Start with an existing EKS cluster, a configured `kubectl` context, and a
successful image build in GitHub Actions. Publishing an image and deploying
it are separate steps.

### Give the cluster access to the image

New GHCR packages are private by default. Create a GitHub classic personal
access token with `read:packages` for an account that can pull the package.
Store the registry credentials as the `ghcr-pull` secret in the same namespace
as the application. The token goes into the terminal prompt below.

```sh
EKS_CONTEXT="<kubectl-context>"
EKS_NAMESPACE="default"
GHCR_USER="moiz1235"

(
  set -eo pipefail
  umask 077
  ghcr_auth_dir="$(mktemp -d)"
  trap 'rm -f "$ghcr_auth_dir/config.json"; rmdir "$ghcr_auth_dir"' EXIT

  printf 'GitHub read:packages token: '
  IFS= read -rs GHCR_PULL_TOKEN
  printf '\n'
  ghcr_auth="$(printf '%s:%s' "$GHCR_USER" "$GHCR_PULL_TOKEN" | base64 | tr -d '\r\n')"
  printf '{"auths":{"ghcr.io":{"auth":"%s"}}}\n' "$ghcr_auth" > "$ghcr_auth_dir/config.json"
  unset GHCR_PULL_TOKEN ghcr_auth

  kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" create secret generic ghcr-pull \
    --type=kubernetes.io/dockerconfigjson \
    --from-file=.dockerconfigjson="$ghcr_auth_dir/config.json" --dry-run=client -o yaml |
    kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" apply -f -
)
```

### Deploy and test

The base under `k8s/` creates a Deployment and Service. It pulls the `main`
tag by default. For a repeatable deployment, set `newTag` in
`k8s/base/kustomization.yaml` to the `sha-<commit>` tag from the workflow run.

```sh
kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" apply -k k8s
kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" rollout status deployment/bunny-burrow --timeout=120s
kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" port-forward service/bunny-burrow 8080:80
```

Open `http://localhost:8080/neon.html` and test co-op in two tabs. For later
updates, apply the new commit-specific tag. If you keep the moving `main` tag,
restart the Deployment to pull the new build.

### Expose through Ingress

For an EKS cluster that uses the AWS Load Balancer Controller and has an
IngressClass named `alb`, apply the included overlay. It provisions an
internal HTTP Application Load Balancer.

```sh
kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" apply -k k8s/overlays/eks-alb
kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" get ingress bunny-burrow
```

Open `http://<ingress-address>/neon.html` from a network that can reach the
load balancer. For public access, configure an internet-facing ALB and HTTPS
for your domain. If your cluster uses EKS Auto Mode, use its IngressClass
and IngressClassParams. Any ingress must serve the game at the root and route
WebSocket upgrades on `/neon/socket` to the same service.

The manifest uses one replica because rooms live in server memory. Rooms expire
after 45 minutes of inactivity, and a restart clears active rooms. Clients that
already received a game state can keep playing in solo after a restart.

- [GitHub Container Registry authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)
- [Pull images from a private registry on Kubernetes](https://kubernetes.io/docs/tasks/configure-pod-container/pull-image-private-registry/)
- [Application Load Balancer ingress on EKS](https://docs.aws.amazon.com/eks/latest/userguide/alb-ingress.html)
- [Ingress on EKS Auto Mode](https://docs.aws.amazon.com/eks/latest/userguide/auto-configure-alb.html)

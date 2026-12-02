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

Neon Harvest is a stealth puzzle in an orbital greenhouse. Grab three carrots,
stay off the two fox drones’ orange squares, and return to blue. Select **Hint** for guidance. In
solo mode, the hint marks your next safe step with a yellow ring. The board
header switches between 2D and 3D during a run.

- **Solo:** Control one rabbit. Each move advances the turn. Step on the purple
  switch, then cross before the gate closes.
- **Co-op:** Create a room and share the six-character code. Each player locks
  one move. The server resolves the turn once both moves are locked. One rabbit
  holds the pressure plate while the other crosses the shortcut.
- **Lost connection:** Reconnect from the same tab or select **Continue solo**
  to finish locally with your rabbit and harvest from the last confirmed turn.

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

To run the container locally:

```sh
docker build -t bunny-burrow:0.4.0 .
docker run --rm -p 127.0.0.1:8080:8080 bunny-burrow:0.4.0
```

## Deploy to EKS

Use an existing EKS cluster and an ECR repository named `bunny-burrow`.
Authenticate your AWS CLI and make sure your cluster can pull from the repository.
Set the account ID, region, and Kubernetes context for your environment:

```sh
ECR_REGISTRY="<account-id>.dkr.ecr.<region>.amazonaws.com"
EKS_CONTEXT="<kubectl-context>"
EKS_NAMESPACE="default"
AWS_REGION="<region>"
IMAGE="$ECR_REGISTRY/bunny-burrow:0.4.0"

aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "$ECR_REGISTRY"
docker buildx build --platform linux/amd64,linux/arm64 --tag "$IMAGE" --push .
```

Replace `newName` in `k8s/kustomization.yaml` with your full ECR repository URI.
Keep `newTag` in sync with the pushed image. Apply the manifests and open a
local preview through the service:

```sh
kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" apply -k k8s
kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" rollout status deployment/bunny-burrow --timeout=120s
kubectl --context "$EKS_CONTEXT" -n "$EKS_NAMESPACE" port-forward service/bunny-burrow 8080:80
```

Open `http://localhost:8080/neon.html`. For remote co-op, route your cluster's
existing HTTPS Ingress to the `bunny-burrow` service on port 80. It must pass
WebSocket upgrades for `/neon/socket` and preserve the public Host header.

The manifest uses one replica because rooms live in server memory. Rooms expire
after 45 minutes of inactivity, and a restart clears active rooms. Clients that
already received a game state can keep playing in solo after a restart.

- [Push an image to Amazon ECR](https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html)
- [Pull ECR images on Amazon EKS](https://docs.aws.amazon.com/AmazonECR/latest/userguide/ECR_on_EKS.html)

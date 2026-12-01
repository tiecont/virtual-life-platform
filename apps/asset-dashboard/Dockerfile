FROM node:26.9.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY apps/asset-dashboard/ apps/asset-dashboard/
COPY scripts/media/assets-s3.mjs scripts/media/assets-manifest.mjs scripts/media/
CMD ["node", "apps/asset-dashboard/server.mjs"]

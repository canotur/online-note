# Technical Notepad Phase 2 - build from local Etherpad v3.3.3 source with local plugins
FROM node:24-bookworm
WORKDIR /opt/etherpad-lite
COPY etherpad/ ./
RUN cp settings.json.docker settings.json
RUN corepack enable && corepack prepare pnpm@11.1.2 --activate
RUN pnpm install --frozen-lockfile
RUN pnpm run build:etherpad
RUN pnpm run plugins i --path /opt/etherpad-lite/local_plugins/ep_technical_notepad
ENV NODE_ENV=production
ENV IP=0.0.0.0
ENV PORT=9001
EXPOSE 9001
CMD ["pnpm", "run", "prod"]

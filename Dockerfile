# Runs the MCP server over stdio. Directories such as Glama build this image
# and list its tools with no YNAB token set; the read-only tools show then.
#   docker build -t ynab-mcp-server .
#   docker run -i --rm -e YNAB_API_TOKEN=... ynab-mcp-server
#   docker run -i --rm ynab-mcp-server --sample   # made-up data, no token

FROM node:lts-alpine AS build
WORKDIR /app
# .npmrc holds legacy-peer-deps=true, which the lockfile was made with.
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:lts-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
USER node

# Settings, passed with -e at run time (see the README):
#   YNAB_API_TOKEN    YNAB personal access token (required unless --sample)
#   YNAB_PLAN_ID      optional default plan
#   YNAB_READ_ONLY    set to "false" to list the write tools too
#   YNAB_SAMPLE_DATA  set to "true" for made-up sample data, like --sample
ENTRYPOINT ["node", "dist/index.js"]

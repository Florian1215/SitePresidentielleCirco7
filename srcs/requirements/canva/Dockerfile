# Créateur de visuels (app « Canva », canva.<domaine>) : application React à part, qui utilise l'API du site.
# ---------- Dépendances ----------
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---------- Développement ----------
# Le code est monté en volume (voir docker-compose.dev.yml) : Vite recharge à chaud.
FROM deps AS dev
ENV VITE_POLL=1
EXPOSE 4300
CMD ["npx", "vite", "--host", "0.0.0.0", "--port", "4300"]

# ---------- Build ----------
FROM deps AS build
# Même bridage mémoire que le frontend (petits serveurs)
ENV NODE_OPTIONS=--max-old-space-size=768 \
    GOMEMLIMIT=384MiB \
    GOMAXPROCS=2
COPY . .
RUN npm run build

# ---------- Production : conteneur nginx propre à l'app ----------
FROM nginx:1.27-alpine AS prod
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80

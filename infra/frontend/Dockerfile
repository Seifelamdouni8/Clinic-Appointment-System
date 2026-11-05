# Multi-stage Dockerfile for Angular Frontend
# Stage 1: Build
FROM node:22-alpine AS builder
WORKDIR /workspace

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build -- --configuration production

# Stage 2: Nginx Web Server
FROM nginx:1.27-alpine
COPY --from=builder /workspace/dist/clinic-frontend/browser /usr/share/nginx/html
COPY infra/frontend/nginx.conf /etc/nginx/conf.d/default.conf

# Harden permissions
RUN chown -R nginx:nginx /usr/share/nginx/html && \
    chmod -R 755 /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -q --spider http://localhost/ || exit 1

CMD ["nginx", "-g", "daemon off;"]

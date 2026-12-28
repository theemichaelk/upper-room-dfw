FROM node:22-alpine
WORKDIR /app
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev
COPY backend ./backend
COPY pwa ./pwa
COPY data/churches.json ./data/churches.json
COPY images/logo-upper-room-dfw.png ./images/logo-upper-room-dfw.png
COPY images/logo-upper-room-dfw.jpg ./images/logo-upper-room-dfw.jpg
WORKDIR /app/backend
ENV NODE_ENV=production
ENV PORT=4100
EXPOSE 4100
CMD ["node", "src/server.js"]

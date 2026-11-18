FROM node:22-slim

WORKDIR /app

# Installation des outils de compilation requis pour better-sqlite3 si nécessaire
RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*

COPY package.json ./
RUN npm install

COPY . .

# Compilation du frontend React/Vite
RUN npm run build

# Dossier persistant pour la base SQLite et les fichiers PDF déposés
RUN mkdir -p /app/data/uploads
ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/app/data

EXPOSE 3000

CMD ["npm", "start"]

# Simple Ollama Chat

Interfaz simple en React para chatear con modelos locales de Ollama.

Esta copia está adaptada para **Ubuntu / MiniOS (Linux)** en VM con IP puente (ej. `172.25.4.228`), usando **Ollama instalado en el host** (no dentro de Docker).

## Modos
- **Web estable (Nginx, build):** `http://IP_DE_LA_VM:8080`
- **Dev (Vite, hot reload):** `http://IP_DE_LA_VM:5173`

Puedes correr uno o ambos a la vez (distintos puertos).

## Requisito previo: Ollama instalado en el host
Si ya tienes Ollama instalado en MiniOS/Ubuntu:

```bash
sudo systemctl start ollama
sudo systemctl status ollama
# opcional para iniciar al boot
sudo systemctl enable ollama
```

Si no usas systemd, también puedes iniciarlo manualmente:
```bash
ollama serve
```

Comprobar:
```bash
curl http://localhost:11434/api/tags
```

## Importante: configurar Ollama para LAN + Docker (evita 403/502)
Si vas a abrir la web desde otra PC (ej. `http://172.25.4.228:8080`) y Ollama corre en el host, configura:

```bash
sudo mkdir -p /etc/systemd/system/ollama.service.d
sudo tee /etc/systemd/system/ollama.service.d/override.conf >/dev/null <<'EOF'
[Service]
Environment="OLLAMA_HOST=0.0.0.0:11434"
Environment="OLLAMA_ORIGINS=http://172.25.4.228:8080,http://172.25.4.228:5173,http://localhost:8080,http://localhost:5173"
EOF
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

- `OLLAMA_ORIGINS`: evita `403 Forbidden` por Origin.
- `OLLAMA_HOST=0.0.0.0:11434`: permite que el contenedor Docker llegue al Ollama del host (evita `502 Bad Gateway`).
- No abras el puerto `11434` en el firewall; usa `8080/5173` con el proxy de la app.

## Correr con Docker (usando Ollama del host)
> Esta configuración **no descarga** la imagen `ollama/ollama`.
> Sí descarga `node` y `nginx` la primera vez (para construir/servir la app).

Desde la carpeta `web/`:

### 1) Levantar modo web (8080)
```bash
docker compose up -d --build web
```
Abrir:
- `http://172.25.4.228:8080`

### 2) Levantar modo dev (5173)
```bash
docker compose up -d --build dev
```
Abrir:
- `http://172.25.4.228:5173`

### 3) Levantar ambos a la vez
```bash
docker compose up -d --build web dev
```

### 4) Parar
```bash
docker compose down
```

## Importante (Linux/MiniOS + Docker)
- El contenedor `web` (Nginx) apunta por defecto a `http://172.17.0.1:11434` (la gateway típica del puente Docker `docker0` en Linux) para alcanzar el Ollama del host. Si tu red Docker usa otra IP de host, sobreescríbela:
  ```bash
  OLLAMA_UPSTREAM=http://<IP_DEL_HOST_EN_RED_DOCKER>:11434 docker compose up -d --build web
  ```
  O edita `docker-compose.yml` (`OLLAMA_UPSTREAM` / `OLLAMA_PROXY_TARGET`).
- No necesitas exponer `11434` a la LAN; la app usa proxy `/api` en Nginx/Vite.
- Si `ufw` está activo, permite puertos:
  ```bash
  sudo ufw allow 8080/tcp
  sudo ufw allow 5173/tcp
  ```
- Verificación rápida (desde la VM):
  ```bash
  curl http://localhost:8080/api/tags
  ```
  Debe devolver la lista de modelos de Ollama. Si falla, revisa la sección de abajo.

## Solución de problemas

### 403 Forbidden al consultar `/api/*`
- Asegura `OLLAMA_ORIGINS` (sección de arriba) y reinicia Ollama.
- Reconstruye la web: `docker compose up -d --build web` (incluye fix de proxy).

### 502 Bad Gateway en `/api/tags`
Significa que Nginx no pudo conectar con Ollama.
1. Verifica Ollama en host: `curl http://localhost:11434/api/tags`
2. Verifica a qué apunta Nginx: `docker exec -it <contenedor_web> grep proxy_pass /etc/nginx/conf.d/default.conf`
3. Si `host.docker.internal` no funciona en tu entorno, cambia en `docker-compose.yml`:
   - `OLLAMA_UPSTREAM=http://172.17.0.1:11434`
   - `OLLAMA_PROXY_TARGET=http://172.17.0.1:11434`
4. Si Ollama solo escucha en `127.0.0.1` y el contenedor no entra, configura:
   ```bash
   sudo mkdir -p /etc/systemd/system/ollama.service.d
   sudo tee /etc/systemd/system/ollama.service.d/override.conf >/dev/null <<'EOF'
[Service]
Environment="OLLAMA_HOST=0.0.0.0:11434"
Environment="OLLAMA_ORIGINS=http://172.25.4.228:8080,http://172.25.4.228:5173,http://localhost:8080,http://localhost:5173"
EOF
   sudo systemctl daemon-reload
   sudo systemctl restart ollama
   ```
   (No abras el puerto 11434 al firewall; usa el proxy web).

### Errores de conexión y mensajes en español
- Errores HTTP de Ollama se traducen: `403` → "Ollama rechazó la solicitud (posible Origin/CORS/OLLAMA_ORIGINS)"; `502/503/504` → "No se pudo conectar con Ollama (proxy o servidor caído)".
- Fallos de red (`Failed to fetch`, etc.) → "No hay conexión con el servidor configurado".
- Debajo del error se muestra una sugerencia accionable (ej.: verifica que Ollama esté en ejecución; comprueba acceso a la URL en LAN).
- La URL del servidor se valida (http/https) antes de usarla; si no es válida se muestra un aviso junto al campo.

## Alternativa: usar Ollama en Docker (descarga imagen grande)
Si prefieres todo en Docker, usa:
```bash
docker compose -f docker-compose.con-ollama.yml up -d --build
```
Ese archivo sí usa `ollama/ollama:latest`.

## Prompt interno por defecto (español)
- Si no hay prompt global ni de chat guardado, la app usa un prompt recomendado en español que pide responder en español y no inventar datos cuando falta contexto.
- También existe el preset base "Español preciso" en Ajustes > Presets, y el botón "Restablecer prompt recomendado" para volver al prompt recomendado.
- Los parámetros por defecto son "precisos": temperatura 0.3, Top P 0.9, penalización de repetición 1.1 (se combinan con lo que configures en Ajustes).

## Publicar en web después
Puedes subir `dist/` como sitio estático, pero el navegador necesitará una API de Ollama accesible por HTTPS/proxy.
